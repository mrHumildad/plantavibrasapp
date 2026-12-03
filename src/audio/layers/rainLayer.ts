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

/** p5.sound scales its brown noise by 3.5; same level as lalluvia. */
export const P5_BROWN_GAIN = 3.5

/**
 * Band-passing brown noise keeps very little of it: at lalluvia's 850 Hz, Q 4
 * the rain sits ~30 dB below full scale, about 25 dB under our beat tone,
 * which masks it completely. lalluvia had no tone underneath, so it did not
 * matter there. The makeup gain lifts the rain so that level 0.75 at
 * 850 Hz / Q 4 lands at RAIN_REFERENCE_DB, and compensates the band and Q:
 * brown noise power through a band-pass ∝ bandwidth × 1/f² = 1/(f·Q), so the
 * gain ∝ √(f·Q) keeps `level` meaning the same loudness at any setting.
 * Q wander (flow) is not compensated: that breathing in level is the effect.
 */
export const RAIN_REFERENCE_DB = -9
const LALLUVIA_BANDPASSED_DB = -30.2
const REF_BAND_HZ = 850
const REF_Q = 4
const REF_LEVEL = 0.75

export function rainMakeupGain(bandHz: number, q: number): number {
  const base = 10 ** ((RAIN_REFERENCE_DB - LALLUVIA_BANDPASSED_DB - 20 * Math.log10(REF_LEVEL)) / 20)
  return base * Math.sqrt((Math.max(1, bandHz) * Math.max(0.1, q)) / (REF_BAND_HZ * REF_Q))
}

/** Brown noise with matched ends (detrended), at p5.sound's level. Pure. */
export function makeBrownNoise(length: number, seed: number): Float32Array<ArrayBuffer> {
  const rng = mulberry32(seed)
  const out = new Float32Array(length)
  let last = 0
  for (let i = 0; i < length; i++) {
    const white = rng() * 2 - 1
    last = (last + 0.02 * white) / 1.02
    out[i] = last
  }
  // Remove the linear drift so the last sample meets the first: no loop click
  // (lalluvia's 2 s p5 loop steps at its seam). Then p5's fixed gain, not a
  // per-buffer peak normalisation, so the level matches lalluvia's.
  const first = out[0]
  const drift = out[length - 1] - first
  for (let i = 0; i < length; i++) {
    const v = (out[i] - first - (drift * i) / Math.max(1, length - 1)) * P5_BROWN_GAIN
    out[i] = Math.max(-1, Math.min(1, v))
  }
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
  const makeup = ctx.createGain()
  makeup.gain.value = rainMakeupGain(params.bandHz, params.q)
  const gain = ctx.createGain()
  gain.gain.value = 0
  source.connect(band)
  band.connect(makeup)
  makeup.connect(gain)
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
      makeup.gain.setTargetAtTime(rainMakeupGain(params.bandHz, params.q), t, tc)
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
        makeup.disconnect()
        gain.disconnect()
      }
    },
  }
}
