import { describe, expect, it } from 'vitest'
import { LANDSCAPES } from '../checkin/scoring'
import { resultOf } from '../history/history'
import { makeMockHistory } from '../history/mockHistory'
import { LANDSCAPE_PRESETS } from '../scape/personalize'
import { landscapeWeights, plantForm } from './plantForm'

const results = makeMockHistory(50).map(resultOf)

describe('plantForm', () => {
  it('is deterministic for a check-in and a seed', () => {
    expect(plantForm(results[0], null, 42)).toEqual(plantForm(results[0], null, 42))
  })

  it('gives every mock plant its own shape, even from one check-in', () => {
    const forms = results.map((r, i) => JSON.stringify(plantForm(r, null, 1000 + i)))
    expect(new Set(forms).size).toBe(forms.length)
    expect(plantForm(results[0], null, 1)).not.toEqual(plantForm(results[0], null, 2))
  })

  it('keeps the landscape’s character: it weighs most, and leaf and climbing are its own', () => {
    for (const r of results) {
      const w = landscapeWeights(r, { screenHours: 10 })
      expect(LANDSCAPES.reduce((s, l) => s + w[l], 0)).toBeCloseTo(1)
      for (const l of LANDSCAPES) if (l !== r.answers.landscape) expect(w[r.answers.landscape]).toBeGreaterThan(w[l])
      const f = plantForm(r, null, 9)
      expect(f.leaf).toBe(LANDSCAPE_PRESETS[r.answers.landscape].garden.leaf)
      expect(f.climb).toBe(LANDSCAPE_PRESETS[r.answers.landscape].garden.climb)
    }
  })

  it('stays inside the ranges growPlan accepts', () => {
    for (const [i, r] of results.entries()) {
      const f = plantForm(r, { screenHours: 6 }, i * 7919)
      expect(f.depth).toBeGreaterThanOrEqual(1)
      expect(f.depth).toBeLessThanOrEqual(6)
      expect(f.children).toBeGreaterThanOrEqual(2)
      expect(f.children).toBeLessThanOrEqual(4)
      expect(f.lengthDecay).toBeGreaterThanOrEqual(0.4)
      expect(f.trunk).toBeLessThanOrEqual(0.7)
    }
  })
})
