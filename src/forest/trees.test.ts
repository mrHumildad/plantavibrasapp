import { describe, expect, it } from 'vitest'
import { DESTINATION_IDS } from '../checkin/scoring'
import { LANDSCAPE_PRESETS } from '../scape/personalize'
import { ARCHETYPES, growPlan, MAX_BRANCHES, TREE_TYPES, type Archetype, type GardenForm } from '../trip/garden'
import { TREES } from '../wiring/trees'
import { makeDailyHistory } from '../history/mockHistory'
import { forestPlants } from './forest'
import { bushSizeAt, groundSizeAt, isTreeAt, treeFate, treeForm, treeSizeAt } from './trees'

const bush: GardenForm = { ...LANDSCAPE_PRESETS.forest.garden }

describe('plants that become trees', () => {
  it('the fate is fixed by the plant: same seed, kind and destination, same tree at the same age', () => {
    for (let seed = 1; seed < 200; seed++) {
      expect(treeFate(seed, 'tree', 'calm')).toEqual(treeFate(seed, 'tree', 'calm'))
    }
  })

  it('about a third to a half of the plants become trees; grass never does', () => {
    const share = (kind: Archetype) => {
      let n = 0
      for (let seed = 0; seed < 1000; seed++) if (treeFate(seed * 7919 + 3, kind, 'focus')) n++
      return n / 1000
    }
    expect(share('grass')).toBe(0)
    expect(share('tree')).toBeGreaterThan(0.5)
    const all = ARCHETYPES.reduce((s, k) => s + share(k), 0) / ARCHETYPES.length
    expect(all).toBeGreaterThan(0.3)
    expect(all).toBeLessThan(0.5)
  })

  it('a tree only after its threshold: the bush stops growing, a sapling rises, then it grows uncapped', () => {
    const fate = { type: 'oak' as const, at: 200 }
    expect(isTreeAt(fate, 199)).toBe(false)
    expect(isTreeAt(fate, 200)).toBe(true)
    expect(treeSizeAt(fate, 150)).toBe(0)
    expect(bushSizeAt(fate, 5000)).toBe(bushSizeAt(fate, 200))
    expect(treeSizeAt(fate, 200)).toBeLessThan(treeSizeAt(fate, 200 + TREES.ramp))
    expect(treeSizeAt(fate, 5000)).toBeGreaterThan(treeSizeAt(fate, 1000))
    expect(groundSizeAt(fate, 5000)).toBeGreaterThan(groundSizeAt(fate, 200))
    for (const f of [null, fate]) for (const a of [0, 100, 1000]) expect(bushSizeAt(f, a)).toBeGreaterThan(0)
  })

  it('every tree type grows a valid tree at any seed, with a bounded number of branches', () => {
    for (const type of TREE_TYPES) {
      for (const seed of [1, 42, 9001, 123456]) {
        const plan = growPlan(treeForm(type, bush), seed)
        expect(plan.length).toBeGreaterThan(8)
        expect(plan.length).toBeLessThanOrEqual(Math.min(MAX_BRANCHES, 160))
        for (const b of plan) {
          expect(Number.isFinite(b.length) && b.length > 0).toBe(true)
          expect(Number.isFinite(b.angle) && Number.isFinite(b.azimuth)).toBe(true)
          expect(b.parent).toBeLessThan(b.id)
          expect(b.width).toBeGreaterThan(0)
          expect(b.rank).toBe(0)
        }
        // A tree's form never adds levels with age: its branches stay the same.
        expect(growPlan(treeForm(type, bush), seed).length).toBe(plan.length)
      }
    }
  })

  it('every destination and growth type can lead somewhere; spirit trees only come late', () => {
    const seen = new Set<string>()
    for (const d of DESTINATION_IDS) for (const k of ARCHETYPES) for (let s = 0; s < 300; s++) {
      const f = treeFate(s * 31 + 7, k, d)
      if (!f) continue
      seen.add(f.type)
      if (f.type === 'spirit') expect(f.at).toBeGreaterThanOrEqual(TREES.spiritThreshold[0])
      else expect(f.at).toBeLessThanOrEqual(TREES.threshold[1])
    }
    expect([...seen].sort()).toEqual([...TREE_TYPES].sort())
  })

  it('a year of daily trips grows a canopy: many trees, none in the first week', () => {
    const count = (days: number) => {
      const plants = forestPlants(makeDailyHistory(days), null)
      return plants.filter((p) => isTreeAt(treeFate(p.seed, p.form.kind, p.destination), p.age)).length
    }
    expect(count(7)).toBe(0)
    expect(count(365)).toBeGreaterThan(60)
  })
})
