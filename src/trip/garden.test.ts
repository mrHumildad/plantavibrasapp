import { describe, expect, it } from 'vitest'
import { LANDSCAPES } from '../checkin/scoring'
import { LANDSCAPE_PRESETS } from '../scape/personalize'
import { allowed, bloomAt, grownAt, GROWN_BY, growPlan, leafBranch, MAX_BRANCHES } from './garden'

describe('growPlan', () => {
  const form = LANDSCAPE_PRESETS.forest.garden

  it('is the same plant for the same seed, and another for another seed', () => {
    expect(growPlan(form, 7)).toEqual(growPlan(form, 7))
    expect(growPlan(form, 7)).not.toEqual(growPlan(form, 8))
  })

  it('grows every landscape fully by GROWN_BY, children after their parent, within the cap', () => {
    for (const landscape of LANDSCAPES) {
      const plan = growPlan(LANDSCAPE_PRESETS[landscape].garden, 3)
      expect(plan.length).toBeLessThanOrEqual(MAX_BRANCHES)
      expect(Math.max(...plan.map((b) => b.born + b.grow))).toBeCloseTo(GROWN_BY)
      for (const b of plan) {
        if (b.parent < 0) continue
        expect(b.born).toBeGreaterThanOrEqual(plan[b.parent].born)
        expect(b.width).toBeLessThan(plan[b.parent].width)
      }
    }
  })
})

describe('growth', () => {
  const [trunk] = growPlan(LANDSCAPE_PRESETS.forest.garden, 1)

  it('rises smoothly from 0 to 1 and never shrinks', () => {
    let last = 0
    for (let p = 0; p <= 1; p += 0.01) {
      const g = grownAt(trunk, p)
      expect(g).toBeGreaterThanOrEqual(last)
      last = g
    }
    expect(grownAt(trunk, 0)).toBe(0)
    expect(grownAt(trunk, 1)).toBe(1)
  })

  it('a branch the sound lets in late starts from nothing, not half grown', () => {
    const b = { ...trunk, born: 0.1, grow: 0.2 }
    expect(grownAt(b, 0.5)).toBe(1)
    expect(grownAt(b, 0.5, 0.5)).toBe(0)
  })

  it('the trunk always grows; side branches follow the sound', () => {
    const plan = growPlan(LANDSCAPE_PRESETS.forest.garden, 2)
    expect(allowed(plan[0], 0)).toBe(true)
    const side = plan.find((b) => !b.lead && b.depth > 0)!
    expect(allowed(side, 0)).toBe(false)
    expect(allowed(side, 1)).toBe(true)
  })

  it('flowers stay shut until the arrival, then open up to the sound’s bloom', () => {
    expect(bloomAt(0.5, 1)).toBe(0)
    expect(bloomAt(GROWN_BY, 1)).toBe(0)
    expect(bloomAt(1, 0.6)).toBeCloseTo(0.6)
  })

  it('puts a leaf on the branch nearest the note’s height', () => {
    expect(leafBranch([{ id: 1, height: 0.1 }, { id: 2, height: 0.6 }], 0.7)).toBe(2)
    expect(leafBranch([], 0.5)).toBeNull()
  })
})
