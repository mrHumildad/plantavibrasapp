import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { resultOf } from '../history/history'
import { makeMockHistory } from '../history/mockHistory'
import { forestPlants } from '../forest/forest'
import { LANDSCAPE_PRESETS } from '../scape/personalize'
import { pickArchetype, ARCHETYPE_WEIGHTS } from '../wiring/plants'
import { ARCHETYPES, GROWN_BY, growPlan, MAX_BRANCHES, type GardenForm } from './garden'
import { along, newFrame, placeBranch } from './gardenParts'
import { plantForm } from './plantForm'

const base = LANDSCAPE_PRESETS.forest.garden

describe('growth types', () => {
  it('every type builds a valid, finite plant that grows in order and on time', () => {
    for (const kind of ARCHETYPES) {
      for (const seed of [1, 99, 12345]) {
        for (const depth of [2, 4, 6]) {
          const form: GardenForm = { ...base, depth, kind }
          const plan = growPlan(form, seed)
          expect(plan.length).toBeGreaterThan(1)
          expect(plan.length).toBeLessThanOrEqual(MAX_BRANCHES)
          expect(Math.max(...plan.map((b) => b.born + b.grow))).toBeCloseTo(GROWN_BY)
          const frames = plan.map(newFrame)
          const p = new THREE.Vector3()
          const d = new THREE.Vector3()
          for (const b of plan) {
            expect(b.id).toBe(plan.indexOf(b))
            if (b.parent >= 0) {
              expect(b.parent).toBeLessThan(b.id)
              expect(b.born).toBeGreaterThanOrEqual(plan[b.parent].born)
            }
            expect(b.length).toBeGreaterThan(0)
            placeBranch(b, frames, form, 1, 0.05)
            along(frames[b.id], 1, p, d)
            expect(Number.isFinite(p.x + p.y + p.z + d.x + d.y + d.z)).toBe(true)
          }
        }
      }
    }
  })

  it('is deterministic for a form and seed', () => {
    for (const kind of ARCHETYPES) expect(growPlan({ ...base, kind }, 7)).toEqual(growPlan({ ...base, kind }, 7))
  })

  it('keeps the landscape: leafless is a cactus, a climber a vine; otherwise the destination’s types', () => {
    expect(pickArchetype({ leaf: 'none', climb: false }, 'calm', 0, 0.5)).toBe('cactus')
    expect(pickArchetype({ leaf: 'round', climb: true }, 'calm', 0, 0.5)).toBe('vine')
    for (let r = 0; r < 1; r += 0.05) {
      const k = pickArchetype({ leaf: 'round', climb: false }, 'energy', 0, r)
      expect(Object.keys(ARCHETYPE_WEIGHTS.energy)).toContain(k)
    }
  })

  it('a trip towards calm leans to willows', () => {
    const count = (moveA: number) => Array.from({ length: 200 }, (_, i) => pickArchetype({ leaf: 'round', climb: false }, 'calm', moveA, i / 200)).filter((k) => k === 'weeping').length
    expect(count(-1)).toBeGreaterThan(count(0))
  })

  it('the mock forest grows several types, and plantForm is deterministic', () => {
    const plants = forestPlants(makeMockHistory(50), null)
    expect(new Set(plants.map((p) => p.form.kind)).size).toBeGreaterThanOrEqual(5)
    const r = resultOf(makeMockHistory(1)[0])
    expect(plantForm(r, null, 3)).toEqual(plantForm(r, null, 3))
  })

  it('vines and cactus arms keep growing upward (no vine falls over)', () => {
    for (const kind of ['vine', 'cactus'] as const) {
      for (let seed = 1; seed < 60; seed++) {
        const form: GardenForm = { ...LANDSCAPE_PRESETS.citydawn.garden, kind, climb: kind === 'vine' }
        const plan = growPlan(form, seed)
        const frames = plan.map(newFrame)
        const p = new THREE.Vector3()
        const d = new THREE.Vector3()
        for (const b of plan) {
          placeBranch(b, frames, form, 1, 0)
          along(frames[b.id], 1, p, d)
          if (b.lead || kind === 'cactus') expect(d.y).toBeGreaterThan(0.2)
        }
      }
    }
  })
})
