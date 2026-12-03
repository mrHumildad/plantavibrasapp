/**
 * After-trip re-check (questions v2): inner weather and "where is it tight"
 * again, then before → after ("storm → clear, 3 knots → 1"). Before and after
 * are compared on the same two items, so the comparison is fair even though
 * the full check-in had more questions.
 */

import type { AffectPoint } from '../audio/tone'
import { BODY_SPOTS, INNER_WEATHERS, WEATHER_TABLE, type BodySpot, type CheckInAnswers, type InnerWeather } from './scoring'

export interface RecheckAnswers {
  weather: InnerWeather
  tight: BodySpot[]
}

export interface RecheckResult {
  before: RecheckAnswers
  after: RecheckAnswers
  /** The weather's mood (→) and energy (↑), each −1…+1. */
  beforePoint: AffectPoint
  afterPoint: AffectPoint
  /** After − before mood of the weather (positive = brighter). */
  deltaMood: number
  /** After − before number of tight spots (negative = fewer knots). */
  deltaKnots: number
}

export function weatherPoint(weather: InnerWeather): AffectPoint {
  const w = WEATHER_TABLE[weather]
  return { valence: w.h, arousal: w.a }
}

export function isRecheckAnswers(a: unknown): a is RecheckAnswers {
  if (!a || typeof a !== 'object') return false
  const r = a as Record<string, unknown>
  return (
    (INNER_WEATHERS as readonly unknown[]).includes(r.weather) &&
    Array.isArray(r.tight) &&
    r.tight.every((s) => (BODY_SPOTS as readonly unknown[]).includes(s))
  )
}

export function compareRecheck(before: CheckInAnswers, after: RecheckAnswers): RecheckResult {
  const b: RecheckAnswers = { weather: before.weather, tight: [...before.tight] }
  return {
    before: b,
    after: { weather: after.weather, tight: [...after.tight] },
    beforePoint: weatherPoint(b.weather),
    afterPoint: weatherPoint(after.weather),
    deltaMood: +(WEATHER_TABLE[after.weather].h - WEATHER_TABLE[b.weather].h).toFixed(2),
    deltaKnots: after.tight.length - b.tight.length,
  }
}
