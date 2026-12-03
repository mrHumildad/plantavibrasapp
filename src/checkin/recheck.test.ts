import { describe, expect, it } from 'vitest'
import { compareRecheck, isRecheckAnswers, weatherPoint } from './recheck'
import type { CheckInAnswers } from './scoring'

const before: CheckInAnswers = {
  weather: 'storm',
  tight: ['jaw', 'shoulders', 'chest'],
  sleepHours: 6,
  openLoops: 7,
  destination: 'calm',
  landscape: 'forest',
  minutes: 1,
  listening: 'speaker',
  noise: 'silent',
}

describe('re-check', () => {
  it("maps the inner weather to the weather's own point", () => {
    expect(weatherPoint('storm')).toEqual({ valence: -0.7, arousal: 0.8 })
  })

  it('reports storm → clear, 3 knots → 1', () => {
    const r = compareRecheck(before, { weather: 'clear', tight: ['jaw'] })
    expect(r.before).toEqual({ weather: 'storm', tight: ['jaw', 'shoulders', 'chest'] })
    expect(r.deltaKnots).toBe(-2)
    expect(r.deltaMood).toBeCloseTo(1.5)
    expect(r.afterPoint).toEqual({ valence: 0.8, arousal: 0.2 })
  })

  it('validates stored answers', () => {
    expect(isRecheckAnswers({ weather: 'fog', tight: [] })).toBe(true)
    expect(isRecheckAnswers({ weather: 'hail', tight: [] })).toBe(false)
    expect(isRecheckAnswers({ weather: 'fog', tight: ['knee'] })).toBe(false)
    expect(isRecheckAnswers({ mood: 5, energy: 5 })).toBe(false)
  })
})
