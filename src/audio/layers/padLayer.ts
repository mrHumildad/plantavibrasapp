/**
 * Pad layer: lalluvia's "nubes" (clouds) rewritten on our AudioContext.
 *
 * Each voice plays one long note at a time with a slow ADSR, picks its next
 * note by the pattern, and overlaps the next note by its release. Voices are
 * staggered so the cloud breathes instead of pulsing together. Differences
 * from lalluvia: seeded choices (no Math.random), a fixed detune spread (no
 * random detune), no eval, and nothing starts without the engine's gesture.
 *
 *   voice osc → envelope → panner ┐
 *   voice osc → envelope → panner ┼→ low-pass (brightness) → level → output
 *   …                             ┘
 * The output is the engine's layer bus, i.e. before the master high-pass.
 */

import { nextNoteIndex, type VoiceState } from '../../scape/patterns'
import { mulberry32, type Rng } from '../../scape/random'
import { midiToHz, scaleNotes } from '../../scape/scales'
import type { PadParams } from '../../scape/scape'

export interface NoteEvent {
  /** Which pad emitted it ('a' = start scape, 'b' = destination). */
  layer: 'a' | 'b'
  voice: number
  voices: number
  midi: number
  hz: number
  velocity: number
  /** Note length without the release, seconds. */
  seconds: number
  releaseSeconds: number
  pan: number
  /** Lowest and highest MIDI of the current scale range, for visuals. */
  low: number
  high: number
  /** Pad level when the note was scheduled (0…1, after cross-fade). */
  gain: number
}

export interface PadLayer {
  readonly params: PadParams
  setParams(params: PadParams): void
  /** Ramp the layer level (cross-fade) over `seconds`. */
  setLevel(level: number, seconds: number): void
  /** Fade out, then stop scheduling and disconnect. Own timers. */
  stop(fadeSeconds: number): void
  /** Raise every note by this many semitones (speaker mode: +12). */
  setTranspose(semitones: number): void
}

const LOOKAHEAD_S = 0.6
const TICK_MS = 150
const MAX_VOICES = 12

export function createPadLayer(
  ctx: AudioContext,
  output: AudioNode,
  initial: PadParams,
  options: { layer: 'a' | 'b'; seed: number; level?: number; onNote?: (e: NoteEvent) => void },
): PadLayer {
  let params = { ...initial }
  let transpose = 0
  let level = options.level ?? 1
  let stopped = false
  const rng: Rng = mulberry32(options.seed)

  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = 0.5
  filter.frequency.value = params.brightnessHz
  const gain = ctx.createGain()
  gain.gain.value = level
  filter.connect(gain)
  gain.connect(output)

  const voiceState: VoiceState[] = Array.from({ length: MAX_VOICES }, () => ({ index: -1, step: 0 }))
  // Stagger first notes across one note length so voices do not start together.
  const nextTime: number[] = Array.from(
    { length: MAX_VOICES },
    (_, i) => ctx.currentTime + 0.1 + (i / Math.max(1, params.voices)) * params.noteSeconds * 0.8,
  )
  const panners: StereoPannerNode[] = []

  function pannerFor(voice: number): StereoPannerNode {
    let p = panners[voice]
    if (!p) {
      p = ctx.createStereoPanner()
      p.connect(filter)
      panners[voice] = p
    }
    // Spread voices evenly left↔right, deterministic.
    const n = Math.max(1, params.voices)
    const pos = n === 1 ? 0 : (voice / (n - 1)) * 2 - 1
    p.pan.setTargetAtTime(pos * params.spread, ctx.currentTime, 0.5)
    return p
  }

  function scheduleVoice(voice: number, start: number) {
    const notes = scaleNotes(params.scale, params.rootMidi + transpose, params.octaves)
    const state = voiceState[voice]
    const index = nextNoteIndex(params.pattern, notes.length, voice, params.voices, state, rng)
    voiceState[voice] = { index, step: state.step + 1 }
    const midi = notes[index]
    const n = Math.max(1, params.voices)
    // Fixed detune spread: voice 0 at −d/2 … last voice at +d/2 cents.
    const cents = n === 1 ? 0 : (voice / (n - 1) - 0.5) * params.detuneCents
    const hz = midiToHz(midi) * 2 ** (cents / 1200)

    const len = params.noteSeconds
    const a = Math.max(0.02, len * params.attack)
    const d = Math.max(0.02, len * params.decay)
    const r = Math.max(0.05, len * params.release)
    const velocity = 0.7 + 0.3 * rng()
    // lalluvia used vol 0.25/n per cloud; keep the sum bounded the same way.
    const peak = (0.6 * velocity) / Math.sqrt(n)

    const osc = ctx.createOscillator()
    osc.type = params.wave
    osc.frequency.value = hz
    const env = ctx.createGain()
    env.gain.setValueAtTime(0, start)
    env.gain.linearRampToValueAtTime(peak, start + a)
    env.gain.linearRampToValueAtTime(peak * params.sustain, start + Math.min(len, a + d))
    env.gain.setValueAtTime(peak * params.sustain, start + Math.max(len, a + d))
    env.gain.linearRampToValueAtTime(0, start + Math.max(len, a + d) + r)
    osc.connect(env)
    const panner = pannerFor(voice)
    env.connect(panner)
    osc.start(start)
    osc.stop(start + Math.max(len, a + d) + r + 0.05)
    osc.onended = () => {
      osc.disconnect()
      env.disconnect()
    }

    if (options.onNote && level > 0.05) {
      const event: NoteEvent = {
        layer: options.layer,
        voice,
        voices: n,
        midi,
        hz,
        velocity,
        seconds: len,
        releaseSeconds: r,
        pan: panner.pan.value,
        low: notes[0],
        high: notes[notes.length - 1],
        gain: level,
      }
      const delayMs = Math.max(0, (start - ctx.currentTime) * 1000)
      setTimeout(() => {
        if (!stopped) options.onNote?.(event)
      }, delayMs)
    }
    // Next note starts as this one begins its release: overlapping clouds.
    nextTime[voice] = start + len
  }

  const timer = setInterval(() => {
    if (stopped || ctx.state !== 'running') return
    // A silent layer (cross-faded out) does not schedule: saves CPU on phones.
    if (level < 0.001) return
    const horizon = ctx.currentTime + LOOKAHEAD_S
    for (let v = 0; v < Math.min(params.voices, MAX_VOICES); v++) {
      if (nextTime[v] < ctx.currentTime) nextTime[v] = ctx.currentTime + 0.05
      if (nextTime[v] <= horizon) scheduleVoice(v, nextTime[v])
    }
  }, TICK_MS)

  return {
    get params() {
      return { ...params }
    },
    setParams(next) {
      params = { ...next }
      filter.frequency.setTargetAtTime(params.brightnessHz, ctx.currentTime, 1.5)
    },
    setLevel(next, seconds) {
      const t = ctx.currentTime
      const target = Math.max(0, next)
      // Wake a layer that was silent: start its voices from now.
      if (level < 0.001 && target >= 0.001) {
        for (let v = 0; v < MAX_VOICES; v++) nextTime[v] = Math.max(nextTime[v], t + 0.05 + v * 0.4)
      }
      level = target
      gain.gain.cancelScheduledValues(t)
      gain.gain.setValueAtTime(gain.gain.value, t)
      gain.gain.linearRampToValueAtTime(target, t + Math.max(0.05, seconds))
    },
    stop(fadeSeconds) {
      if (stopped) return
      stopped = true
      clearInterval(timer)
      const t = ctx.currentTime
      gain.gain.cancelScheduledValues(t)
      gain.gain.setValueAtTime(gain.gain.value, t)
      gain.gain.linearRampToValueAtTime(0, t + Math.max(0.02, fadeSeconds))
      setTimeout(() => {
        try {
          gain.disconnect()
          filter.disconnect()
          for (const p of panners) p?.disconnect()
        } catch {
          // already gone (context closed)
        }
      }, Math.max(0.02, fadeSeconds) * 1000 + 100)
    },
    setTranspose(semitones) {
      transpose = Math.round(semitones)
    },
  }
}
