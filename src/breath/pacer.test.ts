import { describe, expect, it } from 'vitest'
import { createTripPlan } from '../trip/tripPlan'
import {
  BREATH_SWELL_MAX_DB,
  INHALE_FRACTION,
  PACER_START_BPM,
  PACER_TARGET_BPM,
  breathAt,
  breathsBy,
  createPacerPlan,
  pacerRecommended,
  rateFromTaps,
  recentTaps,
  rateAt,
  stepSwellDepth,
  swellGain,
} from './pacer'

const start = { valence: -0.25, arousal: 0.375 }
const destination = { valence: 0.5, arousal: -0.5 }
const factors = { h: 0, aSAM: 0, ta: 0, ea: 0, d: 0 }

function pacerFor(minutes: number, control = 0) {
  return createPacerPlan(createTripPlan({ start, destination, minutes, control }))
}

/** Numeric ∫ rate, to check the closed form. */
function numericBreaths(plan: ReturnType<typeof pacerFor>, seconds: number) {
  const dt = 0.01
  let sum = 0
  for (let t = 0; t < seconds; t += dt) sum += (rateAt(plan, t + dt / 2) / 60) * dt
  return sum
}

describe('pacerRecommended', () => {
  it('joins Calm and Sleep trips', () => {
    expect(pacerRecommended(factors, 'calm')).toBe(true)
    expect(pacerRecommended(factors, 'sleep')).toBe(true)
    expect(pacerRecommended(factors, 'focus')).toBe(false)
  })

  it('joins any trip when tension is high (3 or 4 of 4)', () => {
    expect(pacerRecommended({ ...factors, ta: 0.5 }, 'energy')).toBe(true)
    expect(pacerRecommended({ ...factors, ta: 0 }, 'energy')).toBe(false)
  })
})

describe('rate', () => {
  it('holds 12/min in the meet, slides to 6/min, holds on arrival', () => {
    const plan = pacerFor(20)
    expect(plan.targetBpm).toBe(PACER_TARGET_BPM)
    expect(rateAt(plan, 0)).toBe(PACER_START_BPM)
    expect(rateAt(plan, plan.meetSeconds)).toBe(PACER_START_BPM)
    expect(rateAt(plan, plan.meetSeconds + plan.glideSeconds / 2)).toBeCloseTo(9)
    expect(rateAt(plan, 1200)).toBeCloseTo(PACER_TARGET_BPM)
  })

  it('never goes faster as the trip goes on', () => {
    const plan = pacerFor(10, -1)
    let last = Infinity
    for (let t = 0; t <= 600; t += 1) {
      const r = rateAt(plan, t)
      expect(r).toBeLessThanOrEqual(last + 1e-9)
      last = r
    }
  })

  it('slows only partway on short trips', () => {
    const plan = pacerFor(1) // 36 s glide
    expect(plan.targetBpm).toBeCloseTo(12 - 2 * 0.6)
    expect(pacerFor(5).targetBpm).toBe(PACER_TARGET_BPM)
  })
})

describe('breath phase', () => {
  it('matches the numeric integral of the rate (both curves)', () => {
    for (const plan of [pacerFor(10, 0), pacerFor(10, -1)]) {
      for (const t of [30, 200, 400, 599]) {
        expect(breathsBy(plan, t)).toBeCloseTo(numericBreaths(plan, t), 2)
      }
    }
  })

  it('breathes in for 40 % and out for 60 % of each breath', () => {
    const plan = pacerFor(20)
    const period = 60 / PACER_START_BPM // 5 s in the meet
    expect(breathAt(plan, 0).phase).toBe('in')
    expect(breathAt(plan, period * INHALE_FRACTION - 0.01).phase).toBe('in')
    expect(breathAt(plan, period * INHALE_FRACTION + 0.01).phase).toBe('out')
    expect(breathAt(plan, period + 0.01).count).toBe(1)
    expect(breathAt(plan, 1).phaseSecondsLeft).toBeCloseTo(1)
  })

  it('has no jumps in fullness, even through the glide', () => {
    const plan = pacerFor(5)
    let last = breathAt(plan, 0).fullness
    for (let t = 0.05; t <= 300; t += 0.05) {
      const f = breathAt(plan, t).fullness
      expect(Math.abs(f - last)).toBeLessThan(0.05)
      last = f
    }
  })

  it('is full at the top of the inhale and empty at the end of the exhale', () => {
    const plan = pacerFor(20)
    expect(breathAt(plan, 0).fullness).toBeCloseTo(0)
    expect(breathAt(plan, 2 - 1e-6).fullness).toBeCloseTo(1)
    expect(breathAt(plan, 5 - 1e-6).fullness).toBeCloseTo(0)
  })
})

describe('swell (AS-9)', () => {
  it('stays within 1.5 dB and never boosts', () => {
    expect(swellGain(1, 1.5)).toBe(1)
    expect(20 * Math.log10(swellGain(0, 1.5))).toBeCloseTo(-1.5)
    expect(20 * Math.log10(swellGain(0, 6))).toBeCloseTo(-BREATH_SWELL_MAX_DB)
  })

  it('moves depth at most 0.5 dB per second', () => {
    expect(stepSwellDepth(0, 1.5, 0.25)).toBeCloseTo(0.125)
    expect(stepSwellDepth(1.5, 0, 1)).toBeCloseTo(1)
    expect(stepSwellDepth(1.4, 10, 1)).toBeCloseTo(BREATH_SWELL_MAX_DB)
  })
})

describe('tap to mark', () => {
  const every = (seconds: number, n: number, from = 0) => Array.from({ length: n }, (_, i) => from + i * seconds * 1000)

  it('needs four taps', () => {
    expect(rateFromTaps(every(4, 3))).toEqual({ status: 'need-more', taps: 3 })
  })

  it('measures steady taps and starts the pacer there', () => {
    const r = rateFromTaps(every(4, 4)) // 15/min
    expect(r.status).toBe('ok')
    if (r.status === 'ok') {
      expect(r.measuredBpm).toBeCloseTo(15)
      expect(r.startBpm).toBeCloseTo(15)
    }
  })

  it('clamps the start to 6…16 per minute', () => {
    const fast = rateFromTaps(every(2.5, 5)) // 24/min
    const slow = rateFromTaps(every(12, 4)) // 5/min
    expect(fast.status === 'ok' && fast.startBpm).toBe(16)
    expect(slow.status === 'ok' && slow.startBpm).toBe(PACER_TARGET_BPM)
  })

  it('catches a missed or doubled tap as unsteady', () => {
    expect(rateFromTaps([0, 4000, 8000, 16000, 20000]).status).toBe('unsteady') // one missed tap
    expect(rateFromTaps([0, 4000, 8000, 9000, 12000]).status).toBe('unsteady') // one extra tap
  })

  it('rejects implausible rates', () => {
    expect(rateFromTaps(every(0.5, 5)).status).toBe('implausible') // 120/min
  })

  it('starts over after a long pause and keeps only recent taps', () => {
    const taps = [...every(4, 3), ...every(5, 4, 60_000)]
    expect(recentTaps(taps)).toEqual(every(5, 4, 60_000))
    expect(recentTaps(every(4, 10))).toHaveLength(6)
    const r = rateFromTaps(taps)
    expect(r.status === 'ok' && r.measuredBpm).toBeCloseTo(12)
  })
})
