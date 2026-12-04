/**
 * From a test to a shower code, and from a code back to a sound plan.
 *
 * The shower is a short stay (one minute by default) at the code's point: start and goal are the
 * same point, so the tone holds still while the pad and rain play. Every
 * value comes from the app's own builders (scoring, personalize, trip plan),
 * so the shower sounds like the trip that made it, at its middle.
 */

import { toneForPoint, type AffectPoint } from '../../src/audio/tone'
import type { SoundPlan } from '../../src/audio/useSoundCore'
import { createPacerPlan } from '../../src/breath/pacer'
import { nearestDestination, scoreCheckIn, SKIP_DEFAULTS, withRoute, type CheckInResult } from '../../src/checkin/scoring'
import { buildScapes, DESTINATION_BREATH_BPM, visualOptions, type VisualOptions } from '../../src/scape/personalize'
import { seedFrom } from '../../src/scape/random'
import { createTripPlan } from '../../src/trip/tripPlan'
import { midpoint, type ShowerSeed } from './showerCode'

/** A shower lasts one minute unless the person changes it, 10 seconds at a time. */
export const SHOWER_SECONDS = 60
export const SHOWER_STEP_SECONDS = 10
/** Never shorter than the 20-second end fade plus a little sound; never long. */
export const SHOWER_MIN_SECONDS = 30
export const SHOWER_MAX_SECONDS = 10 * 60

/** A length on the 10-second grid, inside the bounds. */
export function clampShowerSeconds(seconds: number): number {
  const stepped = Math.round(seconds / SHOWER_STEP_SECONDS) * SHOWER_STEP_SECONDS
  return Math.min(SHOWER_MAX_SECONDS, Math.max(SHOWER_MIN_SECONDS, stepped))
}

/** "1:00", "0:50", "2:10". */
export function formatShowerTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * A shower picked straight on the map, without a test: the skip defaults'
 * weather and landscape, and a seed from the point (same tap, same sound).
 */
export function mapSeed(point: AffectPoint): ShowerSeed {
  return {
    point,
    weather: SKIP_DEFAULTS.weather,
    landscape: SKIP_DEFAULTS.landscape,
    seed: seedFrom(`map:${point.valence.toFixed(2)},${point.arousal.toFixed(2)}`) % 1024,
  }
}

/** The shower carried by a finished test: halfway from its start to its goal. */
export function showerSeedOf(result: CheckInResult): ShowerSeed {
  return {
    point: midpoint(result.start, result.destination.point),
    weather: result.answers.weather,
    landscape: result.answers.landscape,
    seed: seedFrom(result.completedAt) % 1024,
  }
}

/**
 * The check-in a shower stands for: the test's weather and landscape, the
 * rest left at the skip defaults, routed from the point to the same point.
 * Speaker only: nothing binaural plays without a headphone check (AS-8).
 */
export function showerCheckIn(s: ShowerSeed): CheckInResult {
  const answers = {
    ...SKIP_DEFAULTS,
    weather: s.weather,
    landscape: s.landscape,
    destination: nearestDestination(s.point),
    minutes: 1,
    listening: 'speaker',
  } as const
  const scored = scoreCheckIn(answers, new Date(0))
  return withRoute({ ...scored, completedAt: `shower:${s.seed}` }, s.point, s.point)
}

export function showerPlan(
  s: ShowerSeed,
  seconds: number = SHOWER_SECONDS,
): { plan: SoundPlan; look: VisualOptions; result: CheckInResult } {
  const result = showerCheckIn(s)
  const minutes = clampShowerSeconds(seconds) / 60
  const route = createTripPlan({ start: s.point, destination: s.point, minutes, control: result.factors.d })
  const { a, b } = buildScapes(result, null)
  return {
    result,
    plan: {
      tone: toneForPoint(s.point),
      minutes,
      speakerOnly: true,
      route,
      scapes: { a, b },
      seed: seedFrom(result.completedAt),
      pacer: createPacerPlan(route, undefined, DESTINATION_BREATH_BPM[result.destination.id]),
      pacerOn: false,
    },
    look: visualOptions(result, null),
  }
}
