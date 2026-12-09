/**
 * Each plant's own shape (owner's request, 9 Dec 2026: "plants seem all the
 * same"). The landscape used to fix the shape outright: six shapes in all, and
 * one person nearly always got the same one. Now:
 *
 * 1. Blend: every numeric value of the form is mixed across the six landscape
 *    shapes, weighted by the whole check-in. The check-in's own landscape
 *    weighs most, so a plant keeps its landscape's character (and its leaf
 *    and climbing habit); the other answers pull it toward their landscapes.
 * 2. Jitter: the plant's seed varies each value a little, so no two trips
 *    grow the same shape.
 *
 * Pure and deterministic: the same check-in, profile and seed give the same form.
 */

import type { Profile } from '../checkin/profile'
import { LANDSCAPES, type CheckInResult, type Landscape } from '../checkin/scoring'
import { LANDSCAPE_PRESETS } from '../scape/personalize'
import { mulberry32 } from '../scape/random'
import type { GardenForm } from './garden'
import { shapeForm, type TripShape } from './tripShape'
import { flowerStyle, pickArchetype, plantTint } from '../wiring/plants'

/** The check-in's own landscape weighs this much; the answers add up to about as much again. */
export const HOME_WEIGHT = 2

const unit = (v: number | undefined, max: number) => Math.min(1, Math.max(0, (v ?? 0) / max))

/** How much each landscape pulls on this plant (sums to 1). */
export function landscapeWeights(result: CheckInResult, profile: Profile | null): Record<Landscape, number> {
  const a = result.answers
  const dest = result.destination.id
  const w: Record<Landscape, number> = {
    // Rested → a full forest tree; many open loops → a dry, thick desert plant.
    forest: unit(a.sleepHours, 10) + (dest === 'calm' ? 0.4 : 0),
    sea: unit(a.dreamsWeek, 7) * 0.7 + (dest === 'connect' ? 0.4 : 0),
    mountain: unit(a.caffeine, 4) * 0.8 + (dest === 'energy' || dest === 'focus' ? 0.4 : 0),
    desert: unit(a.openLoops, 15),
    nightsky: unit(a.dreamsWeek, 7) * 0.3 + (dest === 'sleep' ? 0.5 : 0) + unit(a.orgasmsWeek, 10) * 0.3,
    citydawn: unit(profile?.screenHours, 10),
  }
  w[a.landscape] += HOME_WEIGHT
  const sum = LANDSCAPES.reduce((s, l) => s + w[l], 0)
  for (const l of LANDSCAPES) w[l] /= sum
  return w
}

const NUMERIC = ['depth', 'children', 'angle', 'lengthDecay', 'trunk', 'thickness', 'curve', 'swayScale'] as const

/** The blended, seed-varied form for one plant. */
export function plantForm(
  result: CheckInResult,
  profile: Profile | null,
  seed: number,
  trip?: TripShape,
  /** −1 … 1 after a re-check (My forest): more fruit, richer petals. */
  efficiency?: number,
): GardenForm {
  const w = landscapeWeights(result, profile)
  const home = LANDSCAPE_PRESETS[result.answers.landscape].garden
  const form: GardenForm = { ...home }
  for (const key of NUMERIC) form[key] = LANDSCAPES.reduce((s, l) => s + w[l] * LANDSCAPE_PRESETS[l].garden[key], 0)

  const rng = mulberry32((seed ^ 0x51ed270b) >>> 0)
  const spread = (lo: number, hi: number) => lo + (hi - lo) * rng()
  form.depth = Math.min(6, Math.max(1, form.depth + spread(-0.7, 0.7)))
  form.children = Math.min(4, Math.max(2, form.children + spread(-0.6, 0.6)))
  form.angle *= spread(0.7, 1.35)
  form.lengthDecay = Math.min(0.92, Math.max(0.4, form.lengthDecay + spread(-0.08, 0.08)))
  form.trunk = Math.min(0.7, Math.max(0.15, form.trunk * spread(0.8, 1.25)))
  form.thickness *= spread(0.8, 1.25)
  form.curve += spread(-0.15, 0.15)
  form.swayScale *= spread(0.8, 1.2)
  // 3. The trip itself (tripShape.ts): where it went, how long, the breath.
  const shaped = trip ? shapeForm(form, trip) : form
  // 4. Its kind of plant, flowers and colours (src/wiring/plants.ts). Own
  //    random stream, so these never shift the shape above.
  const pick = mulberry32((seed ^ 0x2c1b3c6d) >>> 0)
  const dest = result.destination.id
  shaped.kind = pickArchetype(shaped, dest, trip?.moveA, pick())
  shaped.flower = flowerStyle(dest, efficiency, pick())
  shaped.tint = plantTint(pick, trip?.moveV, efficiency)
  return shaped
}
