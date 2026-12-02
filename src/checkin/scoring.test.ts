import { describe, expect, it } from 'vitest'
import {
  DESTINATIONS,
  quadrantOf,
  scaleAnswer,
  scaleFactors,
  scoreCheckIn,
  startPoint,
  type CheckInAnswers,
} from './scoring'

const base: CheckInAnswers = {
  mood: 5,
  energy: 5,
  tension: 2,
  vitality: 2,
  control: 3,
  destination: 'calm',
  minutes: 20,
  headphones: true,
  phoneOnChest: false,
  taste: 'tone',
}

describe('scaleAnswer', () => {
  it('maps the ends and middle of a scale to −1, 0, +1', () => {
    expect(scaleAnswer(1, 1, 9)).toBe(-1)
    expect(scaleAnswer(5, 1, 9)).toBe(0)
    expect(scaleAnswer(9, 1, 9)).toBe(1)
    expect(scaleAnswer(0, 0, 4)).toBe(-1)
    expect(scaleAnswer(4, 0, 4)).toBe(1)
  })

  it('clamps out-of-range answers and rejects non-numbers', () => {
    expect(scaleAnswer(12, 1, 9)).toBe(1)
    expect(() => scaleAnswer(Number.NaN, 1, 9)).toThrow()
  })
})

describe('startPoint', () => {
  it('is the centre for neutral answers', () => {
    expect(startPoint(scaleFactors(base))).toEqual({ valence: 0, arousal: 0 })
  })

  it('places "wired and anxious" in Tense, not Excited', () => {
    // Pleasant-ish mood, high energy, very tense, not lively.
    const f = scaleFactors({ ...base, mood: 6, energy: 8, tension: 4, vitality: 0 })
    const p = startPoint(f)
    // h = 0.25; ta − ea = 2 → valence 0.25 − 0.5 = −0.25
    expect(p.valence).toBeCloseTo(-0.25)
    expect(p.arousal).toBeCloseTo(0.375)
    expect(quadrantOf(p)).toBe('tense')
  })

  it('places happy and lively in Excited', () => {
    const p = startPoint(scaleFactors({ ...base, mood: 9, energy: 9, tension: 0, vitality: 4 }))
    expect(p.valence).toBe(1)
    expect(p.arousal).toBeCloseTo(0.5)
    expect(quadrantOf(p)).toBe('excited')
  })

  it('places sad and drained in Fatigued', () => {
    const p = startPoint(scaleFactors({ ...base, mood: 2, energy: 1, tension: 1, vitality: 0 }))
    expect(quadrantOf(p)).toBe('fatigued')
  })

  it('stays inside the map', () => {
    const p = startPoint({ h: -1, aSAM: 1, ta: 1, ea: -1, d: 0 })
    expect(p.valence).toBe(-1)
    expect(p.arousal).toBeLessThanOrEqual(1)
  })
})

describe('scoreCheckIn', () => {
  it('returns factors, start, quadrant and the destination point', () => {
    const result = scoreCheckIn({ ...base, destination: 'sleep' }, new Date('2026-12-02T15:00:00Z'))
    expect(result.factors.d).toBe(0)
    // The exact centre counts as Excited (v ≥ 0 and a ≥ 0).
    expect(result.startQuadrant).toBe('excited')
    expect(result.destination).toEqual({ id: 'sleep', point: DESTINATIONS.sleep })
    expect(result.completedAt).toBe('2026-12-02T15:00:00.000Z')
  })
})
