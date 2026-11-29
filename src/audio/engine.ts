export const DEFAULT_CARRIER_HZ = 200
export const DEFAULT_BEAT_HZ = 10
export const CARRIER_MIN_HZ = 80
export const CARRIER_MAX_HZ = 500
export const BEAT_MIN_HZ = 1
export const BEAT_MAX_HZ = 30

const PROGRAMME_LEVEL = 0.1
// §8.3: binaural sessions default 6 dB below the standard programme level.
const BINAURAL_TRIM = 0.5
const FADE_SECONDS = 0.02
const PARAM_GLIDE_SECONDS = 0.05
const PROCESSOR_NAME = 'binaural-processor'
const CHANNEL_TEST_LEVEL = 0.8
const CHANNEL_TEST_GAP_MS = 350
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

export interface AudioEngine {
  readonly isRunning: boolean
  readonly mode: PlaybackMode | null
  readonly headphonesVerified: boolean
  start(mode: PlaybackMode): Promise<void>
  stop(): Promise<void>
  dispose(): Promise<void>
  setCarrierHz(hz: number): void
  setBeatHz(hz: number): void
  runChannelTest(): Promise<void>
  setHeadphonesVerified(verified: boolean): void
}

/**
 * Minimal Web Audio skeleton for the app. It owns a single AudioContext and
 * runs one stereo binaural AudioWorkletNode at a time. The context and worklet
 * module are set up lazily in start() so audio always begins from a user
 * gesture on mobile.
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
  let worklet: AudioWorkletNode | null = null
  let amp: GainNode | null = null
  let currentMode: PlaybackMode | null = null
  let headphonesVerified = false
  let loadPromise: Promise<void> | null = null
  let starting = false
  let stopTimer: ReturnType<typeof setTimeout> | null = null
  let channelTestRunning = false
  const clipCache = new Map<ConfirmationSide, Promise<AudioBuffer>>()
  const testSources = new Set<AudioBufferSourceNode>()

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
      if (worklet) {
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
    const param = worklet?.parameters.get(name)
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
    carrierHz = hz
    glideParam('carrier', hz)
  }

  function setBeatHz(hz: number): void {
    beatHz = hz
    glideParam('beat', hz)
  }

  async function start(playbackMode: PlaybackMode): Promise<void> {
    if (playbackMode === 'binaural' && !headphonesVerified) {
      throw new Error('Binaural playback requires a passed headphone check.')
    }
    if (worklet || starting) {
      return
    }

    starting = true
    try {
      const ctx = getContext()
      if (ctx.state !== 'running') {
        await ctx.resume()
      }
      await loadWorklet(ctx)

      if (worklet) {
        return
      }

      const node = new AudioWorkletNode(ctx, PROCESSOR_NAME, {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: { mode: playbackMode },
      })
      const gain = ctx.createGain()
      const now = ctx.currentTime
      const level = playbackMode === 'binaural' ? PROGRAMME_LEVEL * BINAURAL_TRIM : PROGRAMME_LEVEL

      node.parameters.get('carrier')?.setValueAtTime(carrierHz, now)
      node.parameters.get('beat')?.setValueAtTime(beatHz, now)

      gain.gain.setValueAtTime(0, now)
      gain.gain.linearRampToValueAtTime(level, now + FADE_SECONDS)

      node.connect(gain)
      gain.connect(ctx.destination)

      node.port.onmessage = (event: MessageEvent) => {
        if (event.data === 'stopped') {
          node.disconnect()
          gain.disconnect()
        }
      }

      worklet = node
      amp = gain
      currentMode = playbackMode
    } finally {
      starting = false
    }
  }

  async function stop(): Promise<void> {
    const node = worklet
    const gain = amp
    if (!context || !node || !gain) {
      return
    }

    worklet = null
    amp = null
    currentMode = null

    const now = context.currentTime
    gain.gain.cancelScheduledValues(now)
    gain.gain.setValueAtTime(gain.gain.value, now)
    gain.gain.linearRampToValueAtTime(0, now + FADE_SECONDS)

    if (stopTimer) {
      clearTimeout(stopTimer)
    }
    stopTimer = setTimeout(() => {
      stopTimer = null
      node.port.postMessage('stop')
    }, FADE_SECONDS * 1000 + 20)
  }

  async function dispose(): Promise<void> {
    if (stopTimer) {
      clearTimeout(stopTimer)
      stopTimer = null
    }

    for (const source of testSources) {
      try {
        source.stop()
      } catch {
        // Already stopped or never started.
      }
    }
    testSources.clear()

    const node = worklet
    const gain = amp
    worklet = null
    amp = null
    currentMode = null
    headphonesVerified = false

    if (node) {
      node.port.postMessage('stop')
      node.disconnect()
    }
    gain?.disconnect()

    const ctx = context
    context = null
    loadPromise = null
    if (ctx) {
      await ctx.close()
    }
  }

  return {
    get isRunning() {
      return worklet !== null
    },
    get mode() {
      return currentMode
    },
    get headphonesVerified() {
      return headphonesVerified
    },
    start,
    stop,
    dispose,
    setCarrierHz,
    setBeatHz,
    runChannelTest,
    setHeadphonesVerified,
  }
}
