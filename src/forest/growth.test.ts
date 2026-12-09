import { describe, expect, it } from 'vitest'
import { LANDSCAPE_PRESETS } from '../scape/personalize'
import { allowed, growPlan, type GardenForm } from '../trip/garden'
import { FOREST_GROWTH as G } from '../wiring/forestGrowth'
import { makeMockHistory } from '../history/mockHistory'
import { forestPlants } from './forest'
import {
  extraLevels,
  forestAges,
  formAtAge,
  leafSlots,
  leafSwap,
  markSeen,
  playedMinutes,
  readSeen,
  sameBranch,
  shouldAnimate,
  showsIn,
  sizeAt,
  forestLayout,
} from './growth'

describe('the growing forest', () => {
  it('age: its own minutes plus half of every later trip', () => {
    expect(forestAges([10, 20, 4])).toEqual([10 + 0.5 * 24, 20 + 0.5 * 4, 4])
    expect(forestAges([])).toEqual([])
    expect(playedMinutes({ minutes: 20, played: 0.5 })).toBe(10)
    expect(playedMinutes({ minutes: 20 })).toBe(20)
  })

  it('a 1-minute plant stays small; size keeps growing with no ceiling, slower and slower', () => {
    expect(sizeAt(1)).toBeLessThan(sizeAt(20))
    expect(sizeAt(20)).toBeLessThan(sizeAt(200))
    // A year of daily trips (~2700 min of age for the oldest): enormous.
    expect(sizeAt(2700)).toBeGreaterThan(5)
    expect(sizeAt(1e5)).toBeGreaterThan(sizeAt(1e4))
    expect(sizeAt(400) - sizeAt(300)).toBeLessThan(sizeAt(200) - sizeAt(100))
    expect(sizeAt(0)).toBe(G.sizeMin)
    expect(extraLevels(0)).toBe(0)
    expect(extraLevels(1e6)).toBe(Math.floor(G.extraLevelsMax))
    expect(extraLevels(1e6, 'fern')).toBe(0)
  })

  it('every plant is older after a new trip (previous age < age), the newest starts at 0', () => {
    const plants = forestPlants(makeMockHistory(20), null)
    for (const p of plants.slice(0, -1)) expect(p.prevAge).toBeLessThan(p.age)
    expect(plants[plants.length - 1].prevAge).toBe(0)
  })

  it('growing levels only adds branches: the old ones stay where they were', () => {
    for (const kind of G.levelKinds) {
      const form: GardenForm = { ...LANDSCAPE_PRESETS.forest.garden, depth: 3, kind: kind as GardenForm['kind'] }
      const before = growPlan(form, 11)
      const after = growPlan(formAtAge(form, 1e6), 11)
      expect(after.length).toBeGreaterThan(before.length)
      for (const b of before) expect(sameBranch(before[b.id], after[b.id])).toBe(true)
    }
  })

  it('the leaf budget: at the cap, as many fall as sprout', () => {
    const form: GardenForm = { ...LANDSCAPE_PRESETS.forest.garden, depth: 3 }
    const before = growPlan(form, 5)
    const after = growPlan(formAtAge(form, 1e6), 5)
    const old = leafSlots(before, showsIn(before, 1, allowed), 30, 5)
    const now = leafSlots(after, showsIn(after, 1, allowed), 30, 5)
    expect(old.length).toBe(30)
    expect(now.length).toBe(30)
    const swap = leafSwap(old, now)
    expect(swap.fall.length).toBe(swap.sprout.length)
    expect(swap.fall.length).toBeGreaterThan(0)
    expect(swap.stay.length + swap.sprout.length).toBe(30)
    expect(swap.stay.length + swap.fall.length).toBe(30)
  })

  it('the entrance plays once per new trip', () => {
    const store = new Map<string, string>()
    const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }
    expect(shouldAnimate('a#0', readSeen(s), 3)).toBe(true)
    markSeen('a#0', s)
    expect(shouldAnimate('a#0', readSeen(s), 3)).toBe(false)
    expect(shouldAnimate('b#0', readSeen(s), 4)).toBe(true)
    expect(shouldAnimate(undefined, null, 0)).toBe(false)
  })

  it('bigger plants stand further apart; the forest grows with them', () => {
    const near = (sizes: number[]) => {
      const { spots } = forestLayout(sizes, 1.1)
      return Math.hypot(spots[1].x - spots[0].x, spots[1].z - spots[0].z)
    }
    expect(near([4, 4, 4])).toBeGreaterThan(near([1, 1, 1]))
    expect(forestLayout([6, 6, 6], 1.1).radius).toBeGreaterThan(forestLayout([1, 1, 1], 1.1).radius)
    const { spots, radius } = forestLayout(Array.from({ length: 300 }, (_, i) => 6 - i / 60), 1.1)
    for (const s of spots) expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(radius)
    expect(forestLayout([], 1.1).radius).toBe(1.1)
  })

  it('instances stay bounded however old: levels stop at their limit, leaves keep their budget', () => {
    expect(extraLevels(1e9)).toBe(G.extraLevelsMax)
    for (const kind of G.levelKinds) {
      const form: GardenForm = { ...LANDSCAPE_PRESETS.forest.garden, depth: 4, kind: kind as GardenForm['kind'] }
      expect(growPlan(formAtAge(form, 1e9), 3).length).toBe(growPlan(formAtAge(form, 1e5), 3).length)
    }
  })
})
