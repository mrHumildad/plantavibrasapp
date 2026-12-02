import { describe, expect, it } from 'vitest'
import {
  designHighpass,
  filterSamples,
  integratedLoudnessLufs,
  programmeGainFor,
  samplePeakDb,
  truePeakDb,
} from './loudness'
import { rms, sine } from '../testing/signals'

describe('programme level', () => {
  it('measures a stereo sine at the programme gain as -20 LUFS (AS-1)', () => {
    const rate = 48000
    const gain = programmeGainFor(-20)
    const left = sine(rate, 1000, 4, gain)
    const right = sine(rate, 1000, 4, gain)
    expect(integratedLoudnessLufs([left, right], rate)).toBeCloseTo(-20, 0)
  })

  it('reports -Infinity for silence rather than a number', () => {
    expect(integratedLoudnessLufs([new Float32Array(48000)], 48000)).toBe(
      -Infinity,
    )
  })

  it('rejects content well below the 20 Hz band edge (AS-3)', () => {
    const rate = 48000
    const low = integratedLoudnessLufs(
      [sine(rate, 10, 4, 0.5), sine(rate, 10, 4, 0.5)],
      rate,
    )
    const mid = integratedLoudnessLufs(
      [sine(rate, 1000, 4, 0.5), sine(rate, 1000, 4, 0.5)],
      rate,
    )
    expect(mid - low).toBeGreaterThan(15)
  })
})

describe('true peak', () => {
  it('detects an inter-sample peak that a sample meter misses (AS-2)', () => {
    const rate = 48000
    // fs/4 sine at 45°: every sample sits at ±0.7071 while the waveform peaks at 1.
    const samples = sine(rate, rate / 4, 0.5, 1, Math.PI / 4)
    expect(samplePeakDb(samples)).toBeCloseTo(-3.01, 1)
    expect(truePeakDb(samples)).toBeGreaterThan(-0.6)
    expect(truePeakDb(samples)).toBeLessThan(0.5)
  })

  it('agrees with the sample peak on a full-scale sine', () => {
    const samples = sine(48000, 1000, 0.25, 0.25)
    expect(truePeakDb(samples)).toBeCloseTo(-12.04, 1)
  })
})

describe('band limiting', () => {
  it('attenuates 10 Hz through the 20 Hz high-pass design', () => {
    const rate = 48000
    const input = sine(rate, 10, 2, 1)
    const output = filterSamples(input, designHighpass(rate, 20))
    const tail = Math.round(rate * 0.5)
    expect(rms(output, tail)).toBeLessThan(0.35 * rms(input, tail))
  })

  it('leaves 1 kHz essentially untouched', () => {
    const rate = 48000
    const input = sine(rate, 1000, 1, 1)
    const output = filterSamples(input, designHighpass(rate, 20))
    expect(rms(output, 4800) / rms(input, 4800)).toBeCloseTo(1, 1)
  })
})
