import { programmeGainFor } from './dsp/loudness'
import {
  createTelemetryLimiter,
  GAIN_DB_PER_250MS,
  type ToneStep,
} from './dsp/slew'

export const DEFAULT_CARRIER_HZ = 200
export const DEFAULT_BEAT_HZ = 10
export const CARRIER_MIN_HZ = 80
export const CARRIER_MAX_HZ = 500
export const BEAT_MIN_HZ = 1
export const BEAT_MAX_HZ = 30

/** AS-1 target for the rendered programme. */
export const LOUDNESS_TARGET_LUFS = -20
/** Programme gain derived from the loudness target, not tuned by ear. */
export const PROGRAMME_GAIN = programmeGainFor(LOUDNESS_TARGET_LUFS)
/** §8.3: binaural sessions run 6 dB below programme. */
export const BINAURAL_TRIM = 0.5
/** AS-3 band: 20 Hz DC-blocking high-pass and a 16 kHz top edge. */
export const HIGHPASS_HZ = 20
export const LOWPASS_HZ = 16000

export const FADE_IN_SECONDS = 0.02
/** §8.6: oscillator stop uses a 300 ms fade out. */
export const STOP_FADE_SECONDS = 0.3
/** AS-5: mute applies well inside 100 ms. */
export const MUTE_FADE_SECONDS = 0.02
const PARAM_GLIDE_SECONDS = 0.05
const PROCESSOR_NAME = 'binaural-processor'
const CHANNEL_TEST_LEVEL = 0.8
const CHANNEL_TEST_GAP_MS = 350

export const USER_GAIN_MIN_DB = -36
export const USER_GAIN_MAX_DB = 0
export const USER_GAIN_DEFAULT_DB = -12
/** §8.2: a new user is capped 6 dB below maximum until the hearing screen. */
export const UNVERIFIED_GAIN_CAP_DB = -6

// Served from public/ so the module is available verbatim in dev and in the
// Capacitor bundle, where AudioWorklet.addModule() can load it by URL.
const WORKLET_URL = new URL('audio/binaural-processor.js', document.baseURI).href
const CLIP_URLS = {
  left: 'audio/left.wav',
  right: 'audio/right.wav',
} as const

export type PlaybackMode = 'binaural' | 'monaural'
type ConfirmationSide = keyof typeof CLIP_URLS

export interface BinauralConfig {
  carrierHz: number
  beatHz: number
}

export interface StopOptions {
  fadeSeconds?: number
}

export interface AudioEngine {
  readonly isRunning: boolean
  readonly mode: PlaybackMode | null
  readonly headphonesVerified: boolean
  readonly userGainDb: number
  readonly muted: boolean
  /** AudioContext state, so the UI can notice a platform interruption (§8.7). */
  readonly contextState: AudioContextState | null
  start(mode: PlaybackMode): Promise<void>
  stop(options?: StopOptions): Promise<void>
  /** Fade out, then suspend the context; never resumes on its own (§8.7). */
  suspend(fadeSeconds?: number): Promise<void>
  dispose(): Promise<void>
  /** User gesture: deliberate, so only the glide applies. */
  setCarrierHz(hz: number): void
  setBeatHz(hz: number): void
  /** Telemetry / live-coding write: clamped to §8.6 and reported (AS-4). */
  setTelemetryTone(carrierHz: number, beatHz: number, nowMs?: number): ToneStep
  setUserGainDb(db: number): void
  setMuted(muted: boolean): void
  runChannelTest(): Promise<void>
  setHeadphonesVerified(verified: boolean): void
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function dbToLinear(db: number) {
  return 10 ** (db / 20)
}

interface Chain {
  worklet: AudioWorkletNode
  fade: GainNode
  highpass: BiquadFilterNode
  lowpass: BiquadFilterNode
  loudness: GainNode
  limiter: DynamicsCompressorNode
  userGain: GainNode
  mute: GainNode
}

/**
 * Web Audio engine. Signal path, in the order §8 describes it:
 *
 *   worklet → fade envelope → 20 Hz high-pass → 16 kHz low-pass
 *           → programme loudness gain → lookahead-style limiter
 *           → user gain → mute → destination
 *
 * Headphone verification is deliberately in-memory and per engine instance:
 * §8.3 / AS-8 require the channel test in the same session, so it is never
 * persisted and no path other than setHeadphonesVerified() can unlock binaural
 * playback.
 */
export function createAudioEngine(
  config: BinauralConfig = { carrierHz: DEFAULT_CARRIER_HZ, beatHz: DEFAULT_BEAT_HZ },
): AudioEngine {
  let carrierHz = config.carrierHz
  let beatHz = config.beatHz
  let context: AudioContext | null = null
  let chain: Chain | null = null
  let currentMode: PlaybackMode | null = null
  let headphonesVerified = false
  let userGainDb = USER_GAIN_DEFAULT_DB
  let muted = false
  let loadPromise: Promise<void> | null = null
  let starting = false
  let stopTimer: ReturnType<typeof setTimeout> | null = null
  let suspendTimer: ReturnType<typeof setTimeout> | null = null
  let channelTestRunning = false
  let lastClampLog = 0
  const clipCache = new Map<ConfirmationSide, Promise<AudioBuffer>>()
  const testSources = new Set<AudioBufferSourceNode>()
  const telemetry = createTelemetryLimiter({ carrierHz, beatHz })

  function getContext(): AudioContext {
    if (!context) {
      context = new AudioContext({ latencyHint: 'interactive' })
    }
    return context
  }

  function loadWorklet(ctx: AudioContext): Promise<void> {
    if (!ctx.audioWorklet) {
      return Promise.reject(new Error('AudioWorklet is not supported in this WebView.'))
    }
    if (!loadPromise) {
      loadPromise = ctx.audioWorklet.addModule(WORKLET_URL).catch((cause: unknown) => {
        loadPromise = null
        throw cause
      })
    }
    return loadPromise
  }

  function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }

  function loadClip(ctx: AudioContext, side: ConfirmationSide): Promise<AudioBuffer> {
    let pending = clipCache.get(side)
    if (!pending) {
      const url = new URL(CLIP_URLS[side], document.baseURI)
      pending = fetch(url)
        .then((response) => {
          if (!response.ok) {
            throw new Error(`Could not load the ${side} confirmation clip (${response.status}).`)
          }
          return response.arrayBuffer()
        })
        .then((data) => ctx.decodeAudioData(data))
        .catch((cause: unknown) => {
          clipCache.delete(side)
          throw cause
        })
      clipCache.set(side, pending)
    }
    return pending
  }

  function playClip(
    ctx: AudioContext,
    buffer: AudioBuffer,
    side: ConfirmationSide,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const source = ctx.createBufferSource()
      const panner = ctx.createStereoPanner()
      const gain = ctx.createGain()

      source.buffer = buffer
      panner.pan.value = side === 'left' ? -1 : 1
      gain.gain.value = CHANNEL_TEST_LEVEL

      source.connect(panner)
      panner.connect(gain)
      gain.connect(ctx.destination)

      function cleanup() {
        testSources.delete(source)
        source.disconnect()
        panner.disconnect()
        gain.disconnect()
      }

      source.onended = () => {
        cleanup()
        resolve()
      }
      testSources.add(source)

      try {
        source.start()
      } catch (cause) {
        cleanup()
        reject(cause)
      }
    })
  }

  /**
   * Plays the spoken "left" / "right" confirmation, one ear at a time. The
   * caller is responsible for asking the user what they heard and reporting the
   * answer through setHeadphonesVerified().
   */
  async function runChannelTest(): Promise<void> {
    if (channelTestRunning) {
      return
    }

    channelTestRunning = true
    try {
      if (chain) {
        await stop()
      }

      const ctx = getContext()
      if (ctx.state !== 'running') {
        await ctx.resume()
      }

      const [leftClip, rightClip] = await Promise.all([
        loadClip(ctx, 'left'),
        loadClip(ctx, 'right'),
      ])

      await playClip(ctx, leftClip, 'left')
      await delay(CHANNEL_TEST_GAP_MS)
      await playClip(ctx, rightClip, 'right')
    } finally {
      channelTestRunning = false
    }
  }

  function setHeadphonesVerified(verified: boolean): void {
    headphonesVerified = verified
  }

  function glideParam(name: 'carrier' | 'beat', value: number): void {
    const param = chain?.worklet.parameters.get(name)
    if (!param || !context) {
      return
    }
    // Read before cancelling: .value is the computed value at currentTime, so
    // a manual write starts from where the tone currently is.
    const current = param.value
    const now = context.currentTime
    param.cancelScheduledValues(now)
    param.setValueAtTime(current, now)
    param.setTargetAtTime(value, now, PARAM_GLIDE_SECONDS)
  }

  function setCarrierHz(hz: number): void {
    carrierHz = clamp(hz, CARRIER_MIN_HZ, CARRIER_MAX_HZ)
    glideParam('carrier', carrierHz)
  }

  function setBeatHz(hz: number): void {
    beatHz = clamp(hz, BEAT_MIN_HZ, BEAT_MAX_HZ)
    glideParam('beat', beatHz)
  }

  function setTelemetryTone(
    nextCarrierHz: number,
    nextBeatHz: number,
    nowMs = typeof performance === 'undefined' ? Date.now() : performance.now(),
  ): ToneStep {
    const step = telemetry.step(
      {
        carrierHz: clamp(nextCarrierHz, CARRIER_MIN_HZ, CARRIER_MAX_HZ),
        beatHz: clamp(nextBeatHz, BEAT_MIN_HZ, BEAT_MAX_HZ),
      },
      nowMs,
    )
    setCarrierHz(step.carrierHz)
    setBeatHz(step.beatHz)
    if (step.clamped && nowMs - lastClampLog > 1000) {
      lastClampLog = nowMs
      // AS-4: a write beyond the §8.6 limit is clamped and logged, not applied
      // as requested. It still moves toward the target so the session continues.
      console.info('[slew] telemetry write clamped to the §8.6 rate limit')
    }
    return step
  }

  function applyUserGain() {
    if (!chain || !context) {
      return
    }
    const target = dbToLinear(userGainDb)
    const now = context.currentTime
    const param = chain.userGain.gain
    // §8.6 bus gain slews at 6 dB per 250 ms, so a jump from −36 dB to 0 dB is
    // a 1.5 s ramp instead of a step.
    const currentDb = 20 * Math.log10(Math.max(param.value, 1e-6))
    const targetDb = 20 * Math.log10(Math.max(target, 1e-6))
    const seconds = Math.max(
      0.02,
      Math.abs(targetDb - currentDb) / ((GAIN_DB_PER_250MS * 1000) / 250),
    )
    param.cancelScheduledValues(now)
    param.setValueAtTime(param.value, now)
    param.linearRampToValueAtTime(target, now + seconds)
  }

  function applyMute() {
    if (!chain || !context) {
      return
    }
    const now = context.currentTime
    chain.mute.gain.cancelScheduledValues(now)
    chain.mute.gain.setValueAtTime(chain.mute.gain.value, now)
    chain.mute.gain.linearRampToValueAtTime(
      muted ? 0 : 1,
      now + MUTE_FADE_SECONDS,
    )
  }

  function setUserGainDb(db: number): void {
    userGainDb = clamp(db, USER_GAIN_MIN_DB, USER_GAIN_MAX_DB)
    applyUserGain()
  }

  function setMuted(next: boolean): void {
    muted = next
    applyMute()
  }

  function disconnectChain(target: Chain) {
    target.worklet.disconnect()
    target.fade.disconnect()
    target.highpass.disconnect()
    target.lowpass.disconnect()
    target.loudness.disconnect()
    target.limiter.disconnect()
    target.userGain.disconnect()
    target.mute.disconnect()
  }

  async function start(playbackMode: PlaybackMode): Promise<void> {
    if (playbackMode === 'binaural' && !headphonesVerified) {
      throw new Error('Binaural playback requires a passed headphone check.')
    }
    if (chain || starting) {
      return
    }

    starting = true
    try {
      if (suspendTimer) {
        clearTimeout(suspendTimer)
        suspendTimer = null
      }

      const ctx = getContext()
      if (ctx.state !== 'running') {
        await ctx.resume()
      }
      await loadWorklet(ctx)

      if (chain) {
        return
      }

      const node = new AudioWorkletNode(ctx, PROCESSOR_NAME, {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: { mode: playbackMode },
      })

      const fade = ctx.createGain()
      const highpass = ctx.createBiquadFilter()
      highpass.type = 'highpass'
      highpass.frequency.value = HIGHPASS_HZ
      highpass.Q.value = Math.SQRT1_2

      const lowpass = ctx.createBiquadFilter()
      lowpass.type = 'lowpass'
      lowpass.frequency.value = LOWPASS_HZ
      lowpass.Q.value = Math.SQRT1_2

      const loudness = ctx.createGain()
      loudness.gain.value = PROGRAMME_GAIN

      // Web Audio has no true lookahead limiter; a compressor with a near-zero
      // knee and fast attack is the closest node available. It is a safety
      // backstop, not the −1 dBTP measurement itself (see loudness.ts).
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -1
      limiter.knee.value = 0
      limiter.ratio.value = 20
      limiter.attack.value = 0.005
      limiter.release.value = 0.1

      const userGain = ctx.createGain()
      userGain.gain.value = dbToLinear(userGainDb)
      const mute = ctx.createGain()
      mute.gain.value = muted ? 0 : 1

      const now = ctx.currentTime
      const trim = playbackMode === 'binaural' ? BINAURAL_TRIM : 1

      node.parameters.get('carrier')?.setValueAtTime(carrierHz, now)
      node.parameters.get('beat')?.setValueAtTime(beatHz, now)

      fade.gain.setValueAtTime(0, now)
      fade.gain.linearRampToValueAtTime(trim, now + FADE_IN_SECONDS)

      node.connect(fade)
      fade.connect(highpass)
      highpass.connect(lowpass)
      lowpass.connect(loudness)
      loudness.connect(limiter)
      limiter.connect(userGain)
      userGain.connect(mute)
      mute.connect(ctx.destination)

      const newChain: Chain = {
        worklet: node,
        fade,
        highpass,
        lowpass,
        loudness,
        limiter,
        userGain,
        mute,
      }

      node.port.onmessage = (event: MessageEvent) => {
        if (event.data === 'stopped') {
          disconnectChain(newChain)
        }
      }

      chain = newChain
      currentMode = playbackMode
      telemetry.reset()
    } finally {
      starting = false
    }
  }

  async function stop(options?: StopOptions): Promise<void> {
    const current = chain
    if (!context || !current) {
      return
    }

    chain = null
    currentMode = null

    const fadeSeconds = options?.fadeSeconds ?? STOP_FADE_SECONDS
    const now = context.currentTime

    current.fade.gain.cancelScheduledValues(now)
    current.fade.gain.setValueAtTime(current.fade.gain.value, now)
    current.fade.gain.linearRampToValueAtTime(0, now + fadeSeconds)

    if (stopTimer) {
      clearTimeout(stopTimer)
    }
    stopTimer = setTimeout(() => {
      stopTimer = null
      current.worklet.port.postMessage('stop')
    }, fadeSeconds * 1000 + 20)
  }

  async function suspend(fadeSeconds = STOP_FADE_SECONDS): Promise<void> {
    const ctx = context
    await stop({ fadeSeconds })
    if (!ctx) {
      return
    }
    if (suspendTimer) {
      clearTimeout(suspendTimer)
    }
    suspendTimer = setTimeout(() => {
      suspendTimer = null
      if (ctx.state === 'running') {
        void ctx.suspend()
      }
    }, fadeSeconds * 1000 + 80)
  }

  async function dispose(): Promise<void> {
    if (stopTimer) {
      clearTimeout(stopTimer)
      stopTimer = null
    }
    if (suspendTimer) {
      clearTimeout(suspendTimer)
      suspendTimer = null
    }

    for (const source of testSources) {
      try {
        source.stop()
      } catch {
        // Already stopped or never started.
      }
    }
    testSources.clear()

    const current = chain
    chain = null
    currentMode = null
    headphonesVerified = false

    if (current) {
      current.worklet.port.postMessage('stop')
      disconnectChain(current)
    }

    const ctx = context
    context = null
    loadPromise = null
    if (ctx) {
      await ctx.close()
    }
  }

  return {
    get isRunning() {
      return chain !== null
    },
    get mode() {
      return currentMode
    },
    get headphonesVerified() {
      return headphonesVerified
    },
    get userGainDb() {
      return userGainDb
    },
    get muted() {
      return muted
    },
    get contextState() {
      return context?.state ?? null
    },
    start,
    stop,
    suspend,
    dispose,
    setCarrierHz,
    setBeatHz,
    setTelemetryTone,
    setUserGainDb,
    setMuted,
    runChannelTest,
    setHeadphonesVerified,
  }
}
