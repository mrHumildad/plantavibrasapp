/**
 * My forest: every trip the person took, as the plant it grew. One plant per
 * trip; check-ins that were never taken as a trip grow nothing.
 *
 * Pure (tested in Node): which plants, their shape, seed, sound values and
 * colours, and where each stands. forestScene.ts draws them.
 *
 * - New trips store their plant (TripRecord.plant: seed and the sound's garden
 *   values at the end of the trip).
 * - Older trips, and Mock 50, have none: the plant is rebuilt from the
 *   check-in's answers the way the trip built it (visualOptions for the shape
 *   and seed, the destination sound B for the garden values).
 */

import type { AffectPoint } from '../audio/tone'
import { tripEfficiency } from '../checkin/recheck'
import type { Profile } from '../checkin/profile'
import { quadrantOf, withRoute, type CheckInResult, type DestinationId, type Quadrant } from '../checkin/scoring'
import { resultOf, type HistoryEntry, type PlantRecord, type TripRecord } from '../history/history'
import { buildScapes, pacerStartFromAnswers, tripSeed, visualOptions } from '../scape/personalize'
import { seedFrom } from '../scape/random'
import type { GardenForm } from '../trip/garden'
import { visualFromScape } from '../trip/visualMap'
import type { ForestAir } from '../trip/mist'
import { plantForm } from '../trip/plantForm'
import { forestAges, playedMinutes } from './growth'
import { leafiness, plannedShape, playedScale, type TripShape } from '../trip/tripShape'
import type { VisualParams } from '../trip/visualMap'

/** The sound's garden values a grown plant keeps. */
export type PlantLook = Omit<PlantRecord, 'seed'>

export interface ForestPlant {
  /** `${check-in id}#${trip index}`: stable across reloads. */
  id: string
  /** ISO time the trip arrived. */
  at: string
  form: GardenForm
  seed: number
  look: PlantLook
  /** Quadrants of the trip's start and goal: trunk and tip colours. */
  from: Quadrant
  to: Quadrant
  /** The landscape's colour tokens (leaves, petals). */
  palette: [string, string]
  /** A night-sky landscape: the forest shows stars and fireflies, no rain. */
  stars: boolean
  destination: DestinationId
  /** Where the person landed, if they answered the re-check. */
  after?: AffectPoint
  /** −1 … 1, with a re-check. */
  efficiency?: number
  /** The plant was rebuilt from the answers (no stored plant). */
  rebuilt: boolean
  /** What the trip was (stored, or planned again from the check-in for older trips). */
  shape: TripShape
  /** Size × (a trip stopped early stands smaller) and leaves × (busier music). */
  scale: number
  leafiness: number
  /** Minutes of growth: its own trip plus half of every later one (growth.ts). */
  age: number
  /** Its age before the newest trip (the newest plant: 0). */
  prevAge: number
}

/** The garden values of a sound picture, as a plant keeps them. */
export function plantLookFrom(v: Pick<VisualParams, 'gardenBranching' | 'gardenOpen' | 'gardenBloom' | 'gardenLeafSize'>): PlantLook {
  return { branching: v.gardenBranching, open: v.gardenOpen, bloom: v.gardenBloom, leafSize: v.gardenLeafSize }
}

/**
 * The check-in as this trip used it. A Vibrate trip has its own start and goal
 * (picked on the map), and its plant and sound grew for those, not for the
 * check-in's destination.
 */
const resultOfTrip = (entry: HistoryEntry, trip: TripRecord): CheckInResult => {
  const result = resultOf(entry)
  return trip.start && trip.goal ? withRoute(result, trip.start, trip.goal) : result
}

function plantOf(entry: HistoryEntry, result: CheckInResult, trip: TripRecord, index: number, profile: Profile | null): ForestPlant {
  const options = visualOptions(result, profile)
  const start = result.start
  const goal = result.destination.point
  const stored = trip.plant
  const look = stored
    ? { branching: stored.branching, open: stored.open, bloom: stored.bloom, leafSize: stored.leafSize }
    : plantLookFrom(visualFromScape(buildScapes(result, profile).b))
  const plant: ForestPlant = {
    id: `${entry.id}#${index}`,
    at: trip.at,
    form: options.garden,
    seed: stored?.seed ?? tripSeed(options.seed, index),
    look,
    from: quadrantOf(start),
    to: quadrantOf(goal),
    palette: options.palette,
    stars: options.stars,
    destination: result.destination.id,
    rebuilt: !stored,
    shape: stored?.shape ?? plannedShape(start, goal, result.answers.minutes, pacerStartFromAnswers(result.answers)),
    scale: playedScale(stored?.shape),
    leafiness: leafiness(stored?.shape),
    age: 0,
    prevAge: 0,
  }
  if (trip.after) {
    plant.after = trip.after
    plant.efficiency = tripEfficiency(start, goal, trip.after).efficiency
  }
  return plant
}

/** Every trip's plant, oldest first (the oldest stand in the middle of the forest). */
export function forestPlants(entries: HistoryEntry[], profile: Profile | null): ForestPlant[] {
  const out: ForestPlant[] = []
  const results = new Map<string, CheckInResult>()
  for (const e of entries) {
    e.trips.forEach((t, i) => {
      const result = resultOfTrip(e, t)
      const plant = plantOf(e, result, t, i, profile)
      results.set(plant.id, result)
      out.push(plant)
    })
  }
  out.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))
  // Trips saved before 9 Dec 2026 could share a seed (one per person, or per
  // check-in): give a repeat its own, so no two plants grow the same.
  const used = new Set<number>()
  for (const p of out) {
    if (used.has(p.seed)) p.seed = seedFrom(`${p.seed}|${p.id}`)
    used.add(p.seed)
    // Its own shape: the whole check-in, varied by the plant's seed.
    const result = results.get(p.id)
    if (result) p.form = plantForm(result, profile, p.seed, p.shape, p.efficiency)
  }
  // The wood grows with every trip.
  const minutes = out.map((p) => playedMinutes(p.shape))
  const ages = forestAges(minutes)
  const before = forestAges(minutes.slice(0, -1))
  out.forEach((p, i) => {
    p.age = ages[i]
    p.prevAge = before[i] ?? 0
  })
  return out
}

/** The forest's mist: the picture values of the newest trip's destination sound B. */
export function forestAir(entries: HistoryEntry[], profile: Profile | null): ForestAir | null {
  let newest: { entry: HistoryEntry; trip: TripRecord } | null = null
  for (const entry of entries) {
    for (const trip of entry.trips) if (!newest || trip.at > newest.trip.at) newest = { entry, trip }
  }
  if (!newest) return null
  const { forestMist, forestMistDrift, forestMistGlow } = visualFromScape(buildScapes(resultOfTrip(newest.entry, newest.trip), profile).b)
  return { forestMist, forestMistDrift, forestMistGlow }
}

/** Golden angle: neighbours on the spiral never line up in rows. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5))

/**
 * Where the i-th plant stands on the ground (x, z): a sunflower spiral, the
 * first plant in the centre and each new one further out, `spacing` apart on
 * average. Deterministic: the same forest always stands the same way.
 */
export function forestSpot(i: number, spacing: number): { x: number; z: number } {
  const r = spacing * Math.sqrt(i + 0.35)
  const a = i * GOLDEN
  return { x: Math.cos(a) * r, z: Math.sin(a) * r }
}

/** The forest's radius for `count` plants (for the ground and the camera). */
export const forestRadius = (count: number, spacing: number) => spacing * Math.sqrt(Math.max(1, count) + 0.35)
