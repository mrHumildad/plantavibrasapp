/**
 * Plantavibras sound engine (P1 rewrite).
 *
 * Signal path, per §8 and the safety invariants:
 *
 *   ┌ per chain ─────────────┐   ┌ master bus (one per AudioContext) ──────────────────────────┐
 *   worklet → fade (× trim) ──┼─→ input → 20 Hz HP → 16 kHz LP → programme gain (−20 LUFS)
 *   test tone → panner ───────┤          → limiter → user gain → mute → destination
 *   pad / rain → layer bus ───┘
 *
 * New layers (pad, rain, …) join the master input, i.e. before the high-pass.
 * The master bus is persistent, so mute and user gain hold across stop/start
 * and apply to everything, the headphone test tones included.
 *
 * Lessons applied: each chain is retired with its own timer (chainRegistry);
 * no AudioContext exists until a user gesture calls start or playTestTone
 * (AS-11); hiding the app fades within 300 ms and suspends, never resuming on
 * its own (AS-7); binaural refuses to start without a same-session headphone
 * pass (AS-8); automatic tone writes go through the slew limiter (AS-4).
 */

import { createChainRegistry, type Scheduler } from './chainRegistry'
import { createTelemetryLimiter, GAIN_DB_PER_250MS, type ToneStep } from './dsp/slew'
import type { Ear } from './headphoneTest'
import {
  BINAURAL_TRIM,
  clamp,
  dbToLinear,
  DEFAULT_TONE,
  HIGHPASS_HZ,
  LOWPASS_HZ,
  MUTE_FADE_SECONDS,
  PROGRAMME_GAIN,
  START_FADE_SECONDS,
  STOP_FADE_SECONDS,
  TONE_GLIDE_SECONDS,
  USER_GAIN_DEFAULT_DB,
  USER_GAIN_MAX_DB,
  USER_GAIN_MIN_DB,
} from './limits'
import { clampTone, effectiveBeatHz, effectiveCarrierHz, type PlaybackMode, type Tone } from './tone'

const PROCESSOR_NAME = 'binaural-processor'
const WORKLET_PATH = 'audio/binaural-processor.js'

/** Headphone test tone: clearly audible, short, soft edges. */
const TEST_TONE_HZ = 660
const TEST_TONE_SECONDS = 0.6
const TEST_TONE_RAMP_SECONDS = 0.04
/** Pre-programme level; the master programme gain and user gain still apply. */
const TEST_TONE_LEVEL = 1

interface Chain {
  worklet: AudioWorkletNode
  fade: GainNode
}

interface MasterBus {
  input: GainNode
  /** Texture layers (pad, rain) join here; faded with play / pause. */
  layers: GainNode
  highpass: BiquadFilterNode
  lowpass: BiquadFilterNode
  programme: GainNode
  limiter: DynamicsCompressorNode
  userGain: GainNode
  mute: GainNode
}

export interface SoundEngine {
  readonly playing: boolean
  readonly mode: PlaybackMode | null
  readonly headphonesVerified: boolean
  readonly muted: boolean
  readonly userGainDb: number
  readonly tone: Tone
  readonly contextState: AudioContextState | null
  /** Must be called from a user gesture (AS-11). */
  start(mode: PlaybackMode, tone?: Tone): Promise<void>
  /** Fade out (default 300 ms) and release the chain. */
  stop(fadeSeconds?: number): void
  /** Fade ≤ 300 ms, then suspend the context. Never resumes by itself (AS-7). */
  suspend(): void
  /** Deliberate change (user): short glide. */
  setTone(tone: Tone): void
  /** Automatic change (trip, telemetry): slew-limited and reported (AS-4). */
  setAutoTone(tone: Tone, nowMs?: number): ToneStep
  setUserGainDb(db: number): void
  setMuted(muted: boolean): void
  /** One headphone-test tone in one ear; resolves when it has finished. */
  playTestTone(ear: Ear): Promise<void>
  /** Where texture layers connect (before the master high-pass). Null before the first gesture. */
  layerOutput(): { context: AudioContext; node: AudioNode } | null
  /** Only the headphone test may call this. In memory only (AS-8). */
  setHeadphonesVerified(verified: boolean): void
  dispose(): Promise<void>
}

export interface EngineOptions {
  createContext?: () => AudioContext
  scheduler?: Scheduler
  now?: () => number
}

export function createSoundEngine(options: EngineOptions = {}): SoundEngine {
  const createContext =
    options.createContext ?? (() => new AudioContext({ latencyHint: 'interactive' }))
  const now = options.now ?? (() => performance.now())

  let context: AudioContext | null = null
  let master: MasterBus | null = null
  let workletReady: Promise<void> | null = null
  let mode: PlaybackMode | null = null
  let headphonesVerified = false
  let muted = false
  let userGainDb = USER_GAIN_DEFAULT_DB
  let tone: Tone = { ...DEFAULT_TONE }
  let limiter = createTelemetryLimiter(tone, now())
  let lastClampLog = -Infinity
  let starting: Promise<void> | null = null
  let suspendTimer: ReturnType<typeof setTimeout> | null = null
  let disposed = false
  const testSources = new Set<OscillatorNode>()

  const chains = createChainRegistry<Chain>({
    scheduler: options.scheduler,
    release(chain) {
      chain.worklet.port.postMessage('stop')
      chain.worklet.port.onmessage = null
      chain.worklet.disconnect()
      chain.fade.disconnect()
    },
  })

  function ensureContext(): AudioContext {
    if (disposed) throw new Error('The sound engine has been disposed.')
    if (!context) {
      context = createContext()
      master = buildMaster(context)
    }
    return context
  }

  function buildMaster(ctx: AudioContext): MasterBus {
    const input = ctx.createGain()
    const layers = ctx.createGain()
    layers.gain.value = 0
    layers.connect(input)

    const highpass = ctx.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.value = HIGHPASS_HZ
    highpass.Q.value = Math.SQRT1_2

    const lowpass = ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.value = LOWPASS_HZ
    lowpass.Q.value = Math.SQRT1_2

    const programme = ctx.createGain()
    programme.gain.value = PROGRAMME_GAIN

    // Web Audio has no true look-ahead limiter. A hard-knee, fast compressor
    // is the backstop; AS-2 (−1 dBTP) is proven offline with loudness.ts.
    const limiterNode = ctx.createDynamicsCompressor()
    limiterNode.threshold.value = -1
    limiterNode.knee.value = 0
    limiterNode.ratio.value = 20
    limiterNode.attack.value = 0.003
    limiterNode.release.value = 0.1

    const userGain = ctx.createGain()
    userGain.gain.value = dbToLinear(userGainDb)

    const mute = ctx.createGain()
    mute.gain.value = muted ? 0 : 1

    input.connect(highpass)
    highpass.connect(lowpass)
    lowpass.connect(programme)
    programme.connect(limiterNode)
    limiterNode.connect(userGain)
    userGain.connect(mute)
    mute.connect(ctx.destination)

    return { input, layers, highpass, lowpass, programme, limiter: limiterNode, userGain, mute }
  }

  function loadWorklet(ctx: AudioContext): Promise<void> {
    if (!ctx.audioWorklet) {
      return Promise.reject(new Error('This browser cannot run the sound engine (no AudioWorklet).'))
    }
    if (!workletReady) {
      const url = new URL(WORKLET_PATH, document.baseURI).href
      workletReady = ctx.audioWorklet.addModule(url).catch((cause: unknown) => {
        workletReady = null
        throw cause
      })
    }
    return workletReady
  }

  async function resume(ctx: AudioContext) {
    if (suspendTimer) {
      clearTimeout(suspendTimer)
      suspendTimer = null
    }
    if (ctx.state !== 'running') await ctx.resume()
  }

  function glide(chain: Chain, name: 'carrier' | 'beat', value: number, seconds: number) {
    const param = chain.worklet.parameters.get(name)
    if (!param || !context) return
    const t = context.currentTime
    const current = param.value
    param.cancelScheduledValues(t)
    param.setValueAtTime(current, t)
    param.setTargetAtTime(value, t, seconds)
  }

  function applyTone(seconds = TONE_GLIDE_SECONDS) {
    const chain = chains.active
    if (!chain || !mode) return
    glide(chain, 'carrier', effectiveCarrierHz(mode, tone.carrierHz), seconds)
    glide(chain, 'beat', effectiveBeatHz(mode, tone.beatHz), seconds)
  }

  async function doStart(nextMode: PlaybackMode, nextTone: Tone) {
    const ctx = ensureContext()
    await resume(ctx)
    await loadWorklet(ctx)
    if (disposed || !master) return

    // Starting again replaces the live chain; the old one fades on its own timer.
    if (chains.active) stop()

    tone = clampTone(nextTone)
    mode = nextMode
    limiter = createTelemetryLimiter(tone, now())

    const worklet = new AudioWorkletNode(ctx, PROCESSOR_NAME, {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      processorOptions: { mode: nextMode },
    })
    const fade = ctx.createGain()
    const t = ctx.currentTime
    worklet.parameters.get('carrier')?.setValueAtTime(effectiveCarrierHz(nextMode, tone.carrierHz), t)
    worklet.parameters.get('beat')?.setValueAtTime(effectiveBeatHz(nextMode, tone.beatHz), t)
    const trim = nextMode === 'binaural' ? BINAURAL_TRIM : 1
    fade.gain.setValueAtTime(0, t)
    fade.gain.linearRampToValueAtTime(trim, t + START_FADE_SECONDS)

    worklet.connect(fade)
    fade.connect(master.input)
    chains.activate({ worklet, fade })
    rampLayers(1, 0.5)
  }

  async function start(nextMode: PlaybackMode, nextTone: Tone = tone) {
    if (nextMode === 'binaural' && !headphonesVerified) {
      throw new Error('Binaural playback needs a passed headphone check in this session.')
    }
    if (starting) return starting
    starting = doStart(nextMode, nextTone).finally(() => {
      starting = null
    })
    return starting
  }

  function rampLayers(target: number, seconds: number) {
    if (!master || !context) return
    const param = master.layers.gain
    const t = context.currentTime
    param.cancelScheduledValues(t)
    param.setValueAtTime(param.value, t)
    param.linearRampToValueAtTime(target, t + Math.max(0.01, seconds))
  }

  function stop(fadeSeconds = STOP_FADE_SECONDS) {
    const chain = chains.active
    if (!chain || !context) return
    const seconds = Math.max(0.01, fadeSeconds)
    rampLayers(0, seconds)
    const t = context.currentTime
    const gain = chain.fade.gain
    gain.cancelScheduledValues(t)
    gain.setValueAtTime(gain.value, t)
    gain.linearRampToValueAtTime(0, t + seconds)
    chains.retire(seconds * 1000)
    mode = null
  }

  function suspend() {
    const ctx = context
    if (!ctx) return
    const fade = STOP_FADE_SECONDS
    stop(fade)
    for (const source of testSources) {
      try {
        source.stop()
      } catch {
        // already stopped
      }
    }
    if (suspendTimer) clearTimeout(suspendTimer)
    suspendTimer = setTimeout(() => {
      suspendTimer = null
      if (ctx.state === 'running') void ctx.suspend()
    }, fade * 1000 + 50)
  }

  function setTone(next: Tone) {
    tone = clampTone(next)
    limiter = createTelemetryLimiter(tone, now())
    applyTone()
  }

  function setAutoTone(target: Tone, nowMs = now()): ToneStep {
    const step = limiter.step(clampTone(target), nowMs)
    tone = { carrierHz: step.carrierHz, beatHz: step.beatHz }
    applyTone()
    if (step.clamped && nowMs - lastClampLog > 1000) {
      lastClampLog = nowMs
      console.info('[slew] automatic tone write clamped to the §8.6 rate limit')
    }
    return step
  }

  function setUserGainDb(db: number) {
    userGainDb = clamp(db, USER_GAIN_MIN_DB, USER_GAIN_MAX_DB)
    if (!master || !context) return
    const param = master.userGain.gain
    const t = context.currentTime
    const fromDb = 20 * Math.log10(Math.max(param.value, 1e-6))
    // §8.6: bus gain moves at most 6 dB per 250 ms.
    const seconds = Math.max(0.02, Math.abs(userGainDb - fromDb) / (GAIN_DB_PER_250MS * 4))
    param.cancelScheduledValues(t)
    param.setValueAtTime(param.value, t)
    param.linearRampToValueAtTime(dbToLinear(userGainDb), t + seconds)
  }

  function setMuted(next: boolean) {
    muted = next
    if (!master || !context) return
    const param = master.mute.gain
    const t = context.currentTime
    param.cancelScheduledValues(t)
    param.setValueAtTime(param.value, t)
    param.linearRampToValueAtTime(muted ? 0 : 1, t + MUTE_FADE_SECONDS)
  }

  async function playTestTone(ear: Ear): Promise<void> {
    const ctx = ensureContext()
    await resume(ctx)
    if (!master) return
    if (chains.active) stop()

    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    const pan = ctx.createStereoPanner()
    osc.frequency.value = TEST_TONE_HZ
    pan.pan.value = ear === 'left' ? -1 : 1

    const t = ctx.currentTime + 0.05
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(TEST_TONE_LEVEL, t + TEST_TONE_RAMP_SECONDS)
    env.gain.setValueAtTime(TEST_TONE_LEVEL, t + TEST_TONE_SECONDS - TEST_TONE_RAMP_SECONDS)
    env.gain.linearRampToValueAtTime(0, t + TEST_TONE_SECONDS)

    osc.connect(env)
    env.connect(pan)
    pan.connect(master.input)
    testSources.add(osc)

    await new Promise<void>((resolve) => {
      osc.onended = () => {
        testSources.delete(osc)
        osc.disconnect()
        env.disconnect()
        pan.disconnect()
        resolve()
      }
      osc.start(t)
      osc.stop(t + TEST_TONE_SECONDS + 0.02)
    })
  }

  async function dispose() {
    disposed = true
    if (suspendTimer) clearTimeout(suspendTimer)
    suspendTimer = null
    for (const source of testSources) {
      try {
        source.stop()
      } catch {
        // already stopped
      }
    }
    testSources.clear()
    chains.releaseAll()
    mode = null
    headphonesVerified = false
    const ctx = context
    context = null
    master = null
    workletReady = null
    if (ctx && ctx.state !== 'closed') await ctx.close()
  }

  return {
    get playing() {
      return chains.active !== null
    },
    get mode() {
      return mode
    },
    get headphonesVerified() {
      return headphonesVerified
    },
    get muted() {
      return muted
    },
    get userGainDb() {
      return userGainDb
    },
    get tone() {
      return { ...tone }
    },
    get contextState() {
      return context?.state ?? null
    },
    start,
    stop,
    suspend,
    setTone,
    setAutoTone,
    setUserGainDb,
    setMuted,
    playTestTone,
    layerOutput() {
      return context && master ? { context, node: master.layers } : null
    },
    setHeadphonesVerified(verified: boolean) {
      headphonesVerified = verified
    },
    dispose,
  }
}
