import { describe, expect, it } from 'vitest'
import {
  centsBetween,
  createTelemetryLimiter,
  hzAfterCents,
  limitGainDb,
  limitRate,
} from './slew'

describe('carrier slew (§8.6)', () => {
  it('moves at most 4 cents in one second', () => {
    const limiter = createTelemetryLimiter({ carrierHz: 200, beatHz: 10 }, 0)
    const step = limiter.step({ carrierHz: 500, beatHz: 10 }, 1000)
    expect(step.clamped).toBe(true)
    expect(centsBetween(200, step.carrierHz)).toBeCloseTo(4, 6)
  })

  it('needs ~100 s for a 400-cent move instead of jumping', () => {
    const limiter = createTelemetryLimiter({ carrierHz: 200, beatHz: 10 }, 0)
    let now = 0
    let value = 200
    for (let i = 0; i < 100; i++) {
      now += 1000
      value = limiter.step({ carrierHz: 500, beatHz: 10 }, now).carrierHz
    }
    expect(value).toBeCloseTo(hzAfterCents(200, 400), 3)
    expect(value).toBeLessThan(500)
  })

  it('lets a within-limit change through untouched', () => {
    const limiter = createTelemetryLimiter({ carrierHz: 200, beatHz: 10 }, 0)
    const step = limiter.step({ carrierHz: 200.4, beatHz: 10.02 }, 1000)
    expect(step).toEqual({ carrierHz: 200.4, beatHz: 10.02, clamped: false })
  })

  it('does not move when no time has passed', () => {
    const limiter = createTelemetryLimiter({ carrierHz: 200, beatHz: 10 }, 500)
    const step = limiter.step({ carrierHz: 400, beatHz: 20 }, 500)
    expect(step.carrierHz).toBe(200)
    expect(step.beatHz).toBe(10)
  })
})

describe('beat and gain slew', () => {
  it('limits the beat to 0.05 Hz per second', () => {
    const limiter = createTelemetryLimiter({ carrierHz: 200, beatHz: 10 }, 0)
    const step = limiter.step({ carrierHz: 200, beatHz: 30 }, 1000)
    expect(step.beatHz).toBeCloseTo(10.05, 6)
    expect(step.clamped).toBe(true)
  })

  it('limits bus gain to 6 dB per 250 ms', () => {
    expect(limitGainDb(0, 24, 0.25)).toBeCloseTo(6, 6)
    expect(limitGainDb(0, 3, 0.25)).toBe(3)
  })

  it('clamps rate helper symmetrically', () => {
    expect(
      limitRate({ from: 10, to: 0, elapsedSeconds: 0.5, maxRatePerSecond: 2 }),
    ).toBe(9)
  })
})
