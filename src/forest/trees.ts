/**
 * Plants that become trees: whether, which and when (all fixed by the plant),
 * the tree's form, and its size with age. Pure (tested in Node). Numbers in
 * src/wiring/trees.ts.
 */

import type { DestinationId } from '../checkin/scoring'
import { mulberry32 } from '../scape/random'
import { ARCHETYPES, type Archetype, type GardenForm, type TreeType } from '../trip/garden'
import { TREE_LEAN, TREE_LOOKS, TREE_WEIGHTS, TREES } from '../wiring/trees'
import { sizeAt } from './growth'

export interface TreeFate {
  type: TreeType
  /** Age (minutes) at which the sapling rises. */
  at: number
}

const ease = (t: number) => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

/** Will this plant become a tree, which one, and when? Same plant, same answer; null: it stays a bush. */
export function treeFate(seed: number, kind: GardenForm['kind'], destination: DestinationId): TreeFate | null {
  const archetype: Archetype = kind && (ARCHETYPES as readonly string[]).includes(kind) ? (kind as Archetype) : 'tree'
  const rng = mulberry32((seed ^ 0x51ab7ee) >>> 0)
  if (rng() >= TREES.chance[archetype]) return null
  const weights = { ...TREE_WEIGHTS[archetype] }
  for (const t of TREE_LEAN[destination] ?? []) if (weights[t]) weights[t] *= 2
  const entries = Object.entries(weights) as [TreeType, number][]
  if (entries.length === 0) return null
  let x = rng() * entries.reduce((s, [, w]) => s + w, 0)
  let type = entries[entries.length - 1][0]
  for (const [t, w] of entries) {
    x -= w
    if (x < 0) {
      type = t
      break
    }
  }
  const [lo, hi] = type === 'spirit' ? TREES.spiritThreshold : TREES.threshold
  return { type, at: lo + (hi - lo) * rng() }
}

/** Is it a tree at this age? */
export const isTreeAt = (fate: TreeFate | null, age: number) => Boolean(fate && age >= fate.at)

/** The bush stops growing once its tree rises: it stays as the undergrowth. */
export const bushSizeAt = (fate: TreeFate | null, age: number) => sizeAt(fate ? Math.min(age, fate.at) : age)

/** The tree's size: a sapling at `fate.at`, full (the plant's age size) `ramp` minutes later, and on, uncapped. */
export const treeSizeAt = (fate: TreeFate, age: number) =>
  age < fate.at ? 0 : TREES.scale * sizeAt(age) * (TREES.sapling + (1 - TREES.sapling) * ease((age - fate.at) / TREES.ramp))

/** Ground the plant takes on the forest spiral: its bush, or its tree's crown. */
export const groundSizeAt = (fate: TreeFate | null, age: number) =>
  Math.max(bushSizeAt(fate, age), fate && age >= fate.at ? TREES.ground * treeSizeAt(fate, age) : 0)

/** The tree's form: its silhouette and look, the bush's own colours (tint). */
export function treeForm(type: TreeType, bush: GardenForm): GardenForm {
  const look = TREE_LOOKS[type]
  return {
    ...bush,
    kind: type,
    depth: 3,
    climb: false,
    curve: 0,
    swayScale: 0.5,
    leaf: look.leaf,
    flower: { petals: look.petals, shape: look.shape, fruit: look.fruit },
  }
}

/**
 * A tree keeps the music of the trip that grew its plant: flowers open as far
 * as the bush's (gardenBloom), crowns spread a little with gardenOpen. Every
 * branch shows (a tree is the plant fully grown); leaf size and leaf count
 * follow the plant in forestScene (leafSize, leafiness).
 */
export function treeLookFrom(bush: { open: number; bloom: number }): { branching: number; open: number; bloom: number } {
  return { branching: 1, open: 1 + 0.3 * (bush.open - 1), bloom: bush.bloom }
}
