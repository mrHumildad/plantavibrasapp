import { describe, expect, it } from 'vitest'
import { clampPoint, efficiencyWord, isAffectPoint, legacyAfterPoint, tripEfficiency, weatherPoint } from './recheck'

const start = { valence: -0.6, arousal: 0.6 }
const goal = { valence: 0.6, arousal: -0.4 }

describe('re-check efficiency', () => {
  it('is 1 on the goal and 0 when nothing moved', () => {
    expect(tripEfficiency(start, goal, goal)).toMatchObject({ efficiency: 1, progress: 1, remaining: 0 })
    expect(tripEfficiency(start, goal, start)).toMatchObject({ efficiency: 0, progress: 0, moved: 0 })
  })

  it('is about half way at the midpoint', () => {
    const mid = { valence: 0, arousal: 0.1 }
    const e = tripEfficiency(start, goal, mid)
    expect(e.efficiency).toBeCloseTo(0.5)
    expect(e.progress).toBeCloseTo(0.5)
  })

  it('goes negative when moving away, never below −1', () => {
    expect(tripEfficiency(start, goal, { valence: -1, arousal: 1 }).efficiency).toBeLessThan(0)
    expect(tripEfficiency({ valence: 0.5, arousal: 0 }, { valence: 0.6, arousal: 0 }, { valence: -1, arousal: -1 }).efficiency).toBe(-1)
  })

  it('handles a start already at the goal', () => {
    const p = { valence: 0.4, arousal: -0.2 }
    expect(tripEfficiency(p, p, p)).toMatchObject({ efficiency: 1, progress: 1 })
    expect(tripEfficiency(p, p, { valence: 0.4, arousal: 0.3 }).efficiency).toBe(-1)
  })

  it('has gentle words', () => {
    expect(efficiencyWord(0.9)).toBe('Arrived')
    expect(efficiencyWord(0)).toBe('Held steady')
    expect(efficiencyWord(-0.5)).toBe('Drifted elsewhere')
  })

  it('validates and clamps points', () => {
    expect(isAffectPoint({ valence: 0.2, arousal: -1 })).toBe(true)
    expect(isAffectPoint({ valence: 2, arousal: 0 })).toBe(false)
    expect(isAffectPoint({ weather: 'fog' })).toBe(false)
    expect(clampPoint({ valence: 1.4, arousal: -0.333 })).toEqual({ valence: 1, arousal: -0.33 })
  })

  it('reads old weather re-checks as their weather point', () => {
    expect(weatherPoint('storm')).toEqual({ valence: -0.7, arousal: 0.8 })
    expect(legacyAfterPoint({ weather: 'storm', tight: [] })).toEqual({ valence: -0.7, arousal: 0.8 })
    expect(legacyAfterPoint({ weather: 'hail' })).toBeNull()
  })
})
