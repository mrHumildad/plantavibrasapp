import { describe, expect, it } from 'vitest'
import { makeBrownNoise, rainMakeupGain, RAIN_REFERENCE_DB } from './rainLayer'

describe('rain noise', () => {
  it('loops without a step at the seam', () => {
    const n = makeBrownNoise(48000, 7)
    expect(Math.abs(n[0] - n[n.length - 1])).toBeLessThan(1e-6)
  })

  it('stays within ±1', () => {
    const n = makeBrownNoise(48000 * 8, 3)
    let peak = 0
    for (const v of n) peak = Math.max(peak, Math.abs(v))
    expect(peak).toBeLessThanOrEqual(1)
  })
})

describe('rain makeup gain', () => {
  it('puts lalluvia settings (850 Hz, Q 4, 0.75) at the reference level', () => {
    const db = -30.2 + 20 * Math.log10(0.75) + 20 * Math.log10(rainMakeupGain(850, 4))
    expect(db).toBeCloseTo(RAIN_REFERENCE_DB, 5)
  })

  it('rises with band and Q as √(f·Q)', () => {
    expect(rainMakeupGain(1700, 4) / rainMakeupGain(850, 4)).toBeCloseTo(Math.SQRT2)
    expect(rainMakeupGain(850, 1) / rainMakeupGain(850, 4)).toBeCloseTo(0.5)
  })
})
