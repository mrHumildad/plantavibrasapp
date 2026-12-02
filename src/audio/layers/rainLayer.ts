/**
 * Rain layer: lalluvia's p5 brown noise through an 850 Hz band-pass, rebuilt
 * on our AudioContext. The noise is a seeded, looped buffer whose ends are
 * matched, so the loop has no click. "Flow" slowly wanders the resonance like
 * lalluvia's `fluye()`, but seeded and bounded.
 */

import { mulberry32 } from '../../scape/random'
import type { RainParams } from '../../scape/scape'

export interface RainLayer {
  readonly params: RainParams
  setParams(params: RainParams, seconds?: number): void
  stop(fadeSeconds: number): void
}

const BUFFER_SECONDS = 8
const FLOW_TICK_MS = 500

/** Brown noise with matched ends (detrended), normalised to ±1. Pure. */
export function makeBrownNoise(length: number, seed: number): Float32Array<ArrayBuffer> {
  const rng = mulberry32(seed)
  const out = new Float32Array(length)
  let last = 0
  for (let i = 0; i < length; i++) {
    const white = rng() * 2 - 1
    last = (last + 0.02 * white) / 1.02
    out[i] = last
  }
  // Remove the linear drift so the last sample meets the first: no loop click.
  const first = out[0]
  const drift = out[length - 1] - first
  let peak = 1e-9
  for (let i = 0; i < length; i++) {
    out[i] -= first + (drift * i) / Math.max(1, length - 1)
    peak = Math.max(peak, Math.abs(out[i]))
  }
  for (let i = 0; i < length; i++) out[i] /= peak
  return out
}

export function createRainLayer(
  ctx: AudioContext,
  output: AudioNode,
  initial: RainParams,
  options: { seed: number },
): RainLayer {
  let params = { ...initial }
  let stopped = false
  const rng = mulberry32(options.seed ^ 0x9e3779b9)

  const length = Math.floor(ctx.sampleRate * BUFFER_SECONDS)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  // Two different seeds for left and right: a wide, natural rain.
  buffer.copyToChannel(makeBrownNoise(length, options.seed), 0)
  buffer.copyToChannel(makeBrownNoise(length, options.seed + 1), 1)

  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = params.bandHz
  band.Q.value = params.q
  const gain = ctx.createGain()
  gain.gain.value = 0
  source.connect(band)
  band.connect(gain)
  gain.connect(output)
  source.start()
  // Fade in like lalluvia (amp 0 → level over ~2 s).
  gain.gain.setTargetAtTime(params.level, ctx.currentTime, 0.7)

  let wander = 0
  const timer = setInterval(() => {
    if (stopped || ctx.state !== 'running' || params.flow <= 0) return
    // Bounded random walk of the resonance, ±40 % at full flow.
    wander = Math.max(-1, Math.min(1, wander + (rng() - 0.5) * 0.2))
    const q = Math.max(0.5, params.q * (1 + 0.4 * params.flow * wander))
    band.Q.setTargetAtTime(q, ctx.currentTime, 1)
  }, FLOW_TICK_MS)

  return {
    get params() {
      return { ...params }
    },
    setParams(next, seconds = 2) {
      params = { ...next }
      const t = ctx.currentTime
      const tc = Math.max(0.1, seconds / 3)
      band.frequency.setTargetAtTime(params.bandHz, t, tc)
      band.Q.setTargetAtTime(params.q, t, tc)
      gain.gain.setTargetAtTime(params.level, t, tc)
    },
    stop(fadeSeconds) {
      if (stopped) return
      stopped = true
      clearInterval(timer)
      const t = ctx.currentTime
      const fade = Math.max(0.02, fadeSeconds)
      gain.gain.cancelScheduledValues(t)
      gain.gain.setValueAtTime(gain.gain.value, t)
      gain.gain.linearRampToValueAtTime(0, t + fade)
      try {
        source.stop(t + fade + 0.05)
      } catch {
        // already stopped
      }
      source.onended = () => {
        source.disconnect()
        band.disconnect()
        gain.disconnect()
      }
    },
  }
}
