/**
 * Which kind of plant a trip grows, and its flowers and colours (owner's
 * request, 9 Dec 2026: "plants seem all the same"). The tables are here so
 * they can be tuned like the rest of the wiring; plantForm.ts applies them.
 *
 * Growth type (src/trip/garden.ts ARCHETYPES):
 * - The landscape keeps its character first: a leafless (desert) plant is
 *   always a cactus; a climbing (city at dawn) plant is always a vine.
 * - Otherwise the destination weighs the types (table below), the trip leans
 *   them (towards calm: willows; towards energy: grass), and the plant's seed
 *   picks one by those weights. Same check-in, trip and seed: same type.
 *
 * Flowers: a shape and petal count per destination; a few tips bear fruit
 * instead (more after a trip that worked). Colours: shifts within the brand
 * tokens the scenes already use (no new colours), set by the seed, the trip
 * and its result.
 */

import type { DestinationId } from '../checkin/scoring'
import type { Archetype, FlowerStyle, PlantTint } from '../trip/garden'

/** Relative weights of each growth type, by destination (cactus and vine come from the landscape only). */
export const ARCHETYPE_WEIGHTS: Record<DestinationId, Partial<Record<Archetype, number>>> = {
  calm: { tree: 3, weeping: 3, rosette: 2, fern: 1, grass: 1 },
  sleep: { weeping: 3, fern: 3, tree: 2, grass: 1 },
  energy: { tree: 3, grass: 3, rosette: 1, fern: 1 },
  focus: { tree: 3, fern: 3, rosette: 1, grass: 1 },
  connect: { rosette: 3, tree: 3, weeping: 1, fern: 1 },
}

/** The trip leans the weights: moving this far down (calm) doubles weeping; up (energy) doubles grass. */
export const TRIP_LEAN = 0.5

export const FLOWERS: Record<DestinationId, Omit<FlowerStyle, 'fruit'>> = {
  calm: { petals: 5, shape: 'open' },
  sleep: { petals: 5, shape: 'bell' },
  energy: { petals: 6, shape: 'spike' },
  focus: { petals: 4, shape: 'open' },
  connect: { petals: 6, shape: 'open' },
}

/** Share of tips with fruit: base, plus this much for a trip that fully worked (efficiency 1). */
export const FRUIT = { base: 0.08, forResult: 0.3, max: 0.5 }

/** Colour ranges (see PlantTint). */
export const TINT = {
  barkReach: [0.35, 1] as const,
  leafHue: 0.05,
  leafLight: 0.08,
  petalLift: [0.15, 0.55] as const,
}

const pickWeighted = <K extends string>(weights: Partial<Record<K, number>>, r: number): K => {
  const entries = Object.entries(weights) as [K, number][]
  const total = entries.reduce((s, [, w]) => s + w, 0)
  let x = r * total
  for (const [k, w] of entries) {
    x -= w
    if (x < 0) return k
  }
  return entries[entries.length - 1][0]
}

export function pickArchetype(
  look: { leaf: string; climb: boolean },
  destination: DestinationId,
  moveA: number | undefined,
  r: number,
): Archetype {
  if (look.leaf === 'none') return 'cactus'
  if (look.climb) return 'vine'
  const w = { ...ARCHETYPE_WEIGHTS[destination] }
  if (moveA !== undefined && moveA <= -TRIP_LEAN && w.weeping) w.weeping *= 2
  if (moveA !== undefined && moveA >= TRIP_LEAN && w.grass) w.grass *= 2
  return pickWeighted(w, r)
}

export function flowerStyle(destination: DestinationId, efficiency: number | undefined, r: number): FlowerStyle {
  const fruit = Math.min(FRUIT.max, FRUIT.base + FRUIT.forResult * Math.max(0, efficiency ?? 0))
  // One plant in five varies the petal count by one, so the same destination still varies.
  const base = FLOWERS[destination]
  const petals = r < 0.2 ? Math.min(6, Math.max(4, base.petals + (r < 0.1 ? -1 : 1))) : base.petals
  return { ...base, petals, fruit }
}

/** `rand` gives four independent 0…1 numbers; moveV leans petals warm (pleasant) or cool. */
export function plantTint(rand: () => number, moveV: number | undefined, efficiency: number | undefined): PlantTint {
  const lerp = (a: readonly [number, number], t: number) => a[0] + (a[1] - a[0]) * t
  const v = Math.max(-1, Math.min(1, (moveV ?? 0) / 1.5))
  return {
    barkReach: lerp(TINT.barkReach, rand()),
    leafHue: (rand() * 2 - 1) * TINT.leafHue,
    leafLight: (rand() * 2 - 1) * TINT.leafLight,
    petalMix: Math.max(0, Math.min(1, rand() * 0.6 + 0.2 + 0.2 * v)),
    // A trip that worked: richer petals (less lifted toward ink).
    petalLift: lerp(TINT.petalLift, Math.max(0, Math.min(1, rand() * 0.7 + 0.3 - 0.3 * Math.max(0, efficiency ?? 0)))),
  }
}
