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
  spacingFor,
} from './growth'

describe('the growing forest', () => {
  it('age: its own minutes plus half of every later trip', () => {
    expect(forestAges([10, 20, 4])).toEqual([10 + 0.5 * 24, 20 + 0.5 * 4, 4])
    expect(forestAges([])).toEqual([])
    expect(playedMinutes({ minutes: 20, played: 0.5 })).toBe(10)
    expect(playedMinutes({ minutes: 20 })).toBe(20)
  })

  it('a 1-minute plant stays small; size saturates under its cap', () => {
    expect(sizeAt(1)).toBeLessThan(sizeAt(20))
    expect(sizeAt(20)).toBeLessThan(sizeAt(200))
    expect(sizeAt(1e6)).toBeLessThanOrEqual(G.sizeMax)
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

  it('bigger plants stand further apart', () => {
    expect(spacingFor(1.1, [1.4, 1.4])).toBeGreaterThan(spacingFor(1.1, [0.8, 0.9]))
    expect(spacingFor(1.1, [])).toBe(1.1)
  })
})
