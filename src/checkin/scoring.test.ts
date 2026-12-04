import { describe, expect, it } from 'vitest'
import {
  nearestDestination,
  withRoute,
  SKIP_DEFAULTS,
  fillSkipped,
  arousalFromPulse,
  caffeineBoost,
  controlFromLoops,
  DESTINATIONS,
  quadrantOf,
  scaleAnswer,
  scaleFactors,
  scoreCheckIn,
  startPoint,
  vitalityFromSleep,
  type CheckInAnswers,
} from './scoring'

const base: CheckInAnswers = {
  weather: 'overcast',
  tight: ['jaw', 'shoulders'],
  sleepHours: 6,
  openLoops: 3,
  destination: 'calm',
  landscape: 'forest',
  minutes: 20,
  listening: 'headphones',
  noise: 'silent',
}

describe('scaleAnswer', () => {
  it('maps the ends and middle of a scale to −1, 0, +1', () => {
    expect(scaleAnswer(1, 1, 9)).toBe(-1)
    expect(scaleAnswer(5, 1, 9)).toBe(0)
    expect(scaleAnswer(4, 0, 4)).toBe(1)
  })

  it('clamps out-of-range answers and rejects non-numbers', () => {
    expect(scaleAnswer(12, 1, 9)).toBe(1)
    expect(() => scaleAnswer(Number.NaN, 1, 9)).toThrow()
  })
})

describe('v2 answers → factors', () => {
  it('maps hours slept to vitality 0–4', () => {
    expect([0, 4, 5, 6, 7, 8, 10].map(vitalityFromSleep)).toEqual([0, 0, 1, 2, 3, 4, 4])
  })

  it('maps open loops to control (15+ → 1 … 0 → 5)', () => {
    expect([15, 7, 3, 1, 0].map(controlFromLoops)).toEqual([1, 2, 3, 4, 5])
  })

  it('maps a pulse to energy: 66 bpm → 0, ±24 bpm → ±1, clamped', () => {
    expect(arousalFromPulse(66)).toBe(0)
    expect(arousalFromPulse(90)).toBe(1)
    expect(arousalFromPulse(42)).toBe(-1)
    expect(arousalFromPulse(140)).toBe(1)
  })

  it('adds 0.1 per cup of caffeine, up to 0.3', () => {
    expect([undefined, 0, 1, 2, 3, 4].map(caffeineBoost).map((x) => +x.toFixed(2))).toEqual([0, 0, 0.1, 0.2, 0.3, 0.3])
  })

  it('takes h and energy from the inner weather, tension from the tight spots', () => {
    const f = scaleFactors(base)
    expect(f.h).toBe(-0.1)
    expect(f.aSAM).toBe(-0.3)
    expect(f.ta).toBe(0) // 2 of 4
    expect(f.ea).toBe(0) // 6 h → 2 of 4
    expect(f.d).toBe(0) // 3 loops → 3 of 5
  })

  it('caps tight spots at 4', () => {
    expect(scaleFactors({ ...base, tight: ['jaw', 'shoulders', 'chest', 'belly', 'head'] }).ta).toBe(1)
    expect(scaleFactors({ ...base, tight: [] }).ta).toBe(-1)
  })

  it('lets a heartbeat count replace the weather energy, then adds caffeine', () => {
    // 13 beats in 10 s = 78 bpm → +0.5; 2 cups → +0.7
    expect(scaleFactors({ ...base, heartbeats10s: 13, caffeine: 2 }).aSAM).toBeCloseTo(0.7)
    expect(scaleFactors({ ...base, caffeine: 4 }).aSAM).toBeCloseTo(0)
  })
})

describe('startPoint', () => {
  it('places a storm with knots and a short night in Tense', () => {
    const p = startPoint(scaleFactors({ ...base, weather: 'storm', tight: ['jaw', 'chest', 'head', 'belly'], sleepHours: 4 }))
    // h −0.7, ta 1, ea −1 → v = −0.7 − 0.5 = −1.2 → −1
    expect(p.valence).toBe(-1)
    expect(p.arousal).toBeCloseTo(0.4)
    expect(quadrantOf(p)).toBe('tense')
  })

  it('places a clear day, no knots and a long night in Excited', () => {
    const p = startPoint(scaleFactors({ ...base, weather: 'clear', tight: [], sleepHours: 9 }))
    expect(quadrantOf(p)).toBe('excited')
  })

  it('places fog and a short night in Fatigued', () => {
    expect(quadrantOf(startPoint(scaleFactors({ ...base, weather: 'fog', tight: [], sleepHours: 3 })))).toBe('fatigued')
  })

  it('places a starry night after good sleep in Calm', () => {
    expect(quadrantOf(startPoint(scaleFactors({ ...base, weather: 'starry', tight: [], sleepHours: 6 })))).toBe('calm')
  })
})

describe('scoreCheckIn', () => {
  it('returns factors, start, quadrant and the destination point (incl. Connect)', () => {
    const result = scoreCheckIn({ ...base, destination: 'connect' }, new Date('2026-12-02T15:00:00Z'))
    expect(result.destination).toEqual({ id: 'connect', point: DESTINATIONS.connect })
    expect(DESTINATIONS.connect).toEqual({ valence: 0.6, arousal: 0.3 })
    expect(result.completedAt).toBe('2026-12-02T15:00:00.000Z')
  })
})

describe('fillSkipped', () => {
  it('uses the defaults for every skipped tuner', () => {
    expect(fillSkipped({})).toEqual(SKIP_DEFAULTS)
  })

  it('keeps given answers and optional counts, drops empty counts', () => {
    const a = fillSkipped({ weather: 'storm', minutes: 1, heartbeats10s: 12, breaths30s: 0, caffeine: 0 })
    expect(a.weather).toBe('storm')
    expect(a.minutes).toBe(1)
    expect(a.noise).toBe(SKIP_DEFAULTS.noise)
    expect(a.heartbeats10s).toBe(12)
    expect(a.breaths30s).toBeUndefined()
    expect(a.caffeine).toBe(0)
  })

  it('keeps a tapped breath rate, leaves it out when skipped', () => {
    expect(fillSkipped({ breathTapBpm: 11.2 }).breathTapBpm).toBe(11.2)
    expect('breathTapBpm' in fillSkipped({})).toBe(false)
  })

  it('never guesses headphones', () => {
    expect(fillSkipped({}).listening).toBe('speaker')
  })
})

describe('withRoute', () => {
  it('names a picked goal after the nearest destination, keeping the exact point', () => {
    expect(nearestDestination({ valence: 0.25, arousal: -0.9 })).toBe('sleep')
    expect(nearestDestination({ valence: 0.7, arousal: 0.7 })).toBe('energy')
    const r = withRoute(scoreCheckIn(SKIP_DEFAULTS), { valence: -0.5, arousal: 0.5 }, { valence: 0.45, arousal: -0.55 })
    expect(r.start).toEqual({ valence: -0.5, arousal: 0.5 })
    expect(r.startQuadrant).toBe('tense')
    expect(r.destination).toEqual({ id: 'calm', point: { valence: 0.45, arousal: -0.55 } })
  })
})

describe('form tuners', () => {
  it('keeps the form answers', () => {
    const a = fillSkipped({ dreamsWeek: 0, covidDoses: 3, orgasmsWeek: 10 })
    expect(a).toMatchObject({ dreamsWeek: 0, covidDoses: 3, orgasmsWeek: 10 })
  })

  it('leaves skipped form answers out', () => {
    const a = fillSkipped({})
    expect(a).not.toHaveProperty('dreamsWeek')
    expect(a).not.toHaveProperty('covidDoses')
    expect(a).not.toHaveProperty('orgasmsWeek')
  })
})
