import { describe, expect, it } from 'vitest'
import { compareRecheck, twoItemPoint } from './recheck'
import type { CheckInAnswers } from './scoring'

const before: CheckInAnswers = {
  mood: 4,
  energy: 8,
  tension: 4,
  vitality: 0,
  control: 2,
  destination: 'calm',
  minutes: 1,
  headphones: false,
  phoneOnChest: false,
  taste: 'tone',
}

describe('re-check', () => {
  it('maps mood and energy to a two-item point', () => {
    expect(twoItemPoint({ mood: 5, energy: 9 })).toEqual({ valence: 0, arousal: 1 })
  })

  it('reports the change in mood and energy', () => {
    const r = compareRecheck(before, { mood: 6, energy: 5 })
    expect(r.deltaMood).toBe(2)
    expect(r.deltaEnergy).toBe(-3)
    expect(r.beforePoint).toEqual({ valence: -0.25, arousal: 0.75 })
    expect(r.afterPoint).toEqual({ valence: 0.25, arousal: 0 })
  })
})
