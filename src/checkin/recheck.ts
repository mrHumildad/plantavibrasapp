import { en } from '../i18n/en'
/**
 * After-trip re-check: no questions. The person touches the feeling map where
 * they are now; that point is compared with where the trip started and the
 * goal it was steering toward, giving the session's efficiency.
 */

import type { AffectPoint } from '../audio/tone'
import { INNER_WEATHERS, WEATHER_TABLE, type InnerWeather } from './scoring'

export interface TripEfficiency {
  /** 1 = landed on the goal, 0 = no closer than at the start, < 0 = further away. −1…1. */
  efficiency: number
  /** How far along the start → goal line the person moved (1 = all the way, may overshoot). */
  progress: number
  /** Straight-line distance moved on the map. */
  moved: number
  /** Distance still left to the goal. */
  remaining: number
}

/** Below this start → goal distance the trip is "hold steady": measured against this instead. */
const MIN_SPAN = 0.25

const dist = (a: AffectPoint, b: AffectPoint) => Math.hypot(a.valence - b.valence, a.arousal - b.arousal)
const round2 = (x: number) => Math.round(x * 100) / 100

export function clampPoint(p: AffectPoint): AffectPoint {
  const c = (x: number) => Math.max(-1, Math.min(1, x))
  return { valence: round2(c(p.valence)), arousal: round2(c(p.arousal)) }
}

export function tripEfficiency(start: AffectPoint, goal: AffectPoint, after: AffectPoint): TripEfficiency {
  const span = dist(start, goal)
  const remaining = dist(after, goal)
  const efficiency = Math.max(-1, Math.min(1, 1 - remaining / Math.max(span, MIN_SPAN)))
  const gx = goal.valence - start.valence
  const gy = goal.arousal - start.arousal
  const progress =
    span < 1e-6 ? (remaining < MIN_SPAN ? 1 : 0) : ((after.valence - start.valence) * gx + (after.arousal - start.arousal) * gy) / (span * span)
  return {
    efficiency: round2(efficiency),
    progress: round2(progress),
    moved: round2(dist(start, after)),
    remaining: round2(remaining),
  }
}

export type EfficiencyLevel = 'arrived' | 'most' | 'part' | 'steady' | 'elsewhere'

/** Which gentle word the efficiency earns (the words live in src/i18n). */
export function efficiencyLevel(e: number): EfficiencyLevel {
  if (e >= 0.75) return 'arrived'
  if (e >= 0.4) return 'most'
  if (e > 0.1) return 'part'
  if (e > -0.1) return 'steady'
  return 'elsewhere'
}

/** A gentle word for the efficiency, in the given language (English by default). */
export function efficiencyWord(e: number, words: Record<EfficiencyLevel, string> = en.recheck.word): string {
  return words[efficiencyLevel(e)]
}

export function isAffectPoint(p: unknown): p is AffectPoint {
  if (!p || typeof p !== 'object') return false
  const r = p as Record<string, unknown>
  const ok = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x >= -1 && x <= 1
  return ok(r.valence) && ok(r.arousal)
}

/** The inner weather's mood (→) and energy (↑): used to read old weather re-checks. */
export function weatherPoint(weather: InnerWeather): AffectPoint {
  const w = WEATHER_TABLE[weather]
  return { valence: w.h, arousal: w.a }
}

/** Re-checks saved before the map (inner weather + tight spots) become their weather's point. */
export function legacyAfterPoint(a: unknown): AffectPoint | null {
  if (!a || typeof a !== 'object') return null
  const w = (a as Record<string, unknown>).weather
  return (INNER_WEATHERS as readonly unknown[]).includes(w) ? weatherPoint(w as InnerWeather) : null
}
