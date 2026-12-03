/**
 * Breathing pacer (Fusion plan: "Breath as the bridge").
 *
 * Slow breathing near 6 breaths per minute has the strongest evidence of
 * anything in the app, so the pacer rides on the trip: it holds the start
 * rate during the meet, slows along the same eased glide as the route, and
 * holds the target rate on arrival. Exhale is longer than inhale (4 : 6).
 *
 * The breath phase is the integral of the rate, in closed form, so the guide
 * never jumps when the rate changes and the same plan can be tested without
 * a clock. Pure functions only.
 */

import { dbToLinear } from '../audio/limits'
import type { DestinationId, ScaledFactors } from '../checkin/scoring'
import { ease, type TripPlan } from '../trip/tripPlan'

/** No measured rate yet (P3 adds the chest accelerometer): a typical resting rate. */
export const PACER_START_BPM = 12
/** Resonance breathing, ~0.1 Hz. */
export const PACER_TARGET_BPM = 6
/** Slowest goal any destination may ask for (Sleep: 5). */
export const PACER_MIN_GOAL_BPM = 5
/** Inhale share of each breath (4 s in, 6 s out at 6/min). */
export const INHALE_FRACTION = 0.4
/** Never ask for faster slowing than this, on average over the glide. */
export const PACER_MAX_SLOWING_BPM_PER_MIN = 2
/** AS-9: amplitude-modulation depth cap for the pad swell. */
export const BREATH_SWELL_MAX_DB = 1.5
/** §8.6: modulation depth moves at most 0.5 dB per second. */
export const SWELL_DEPTH_DB_PER_SECOND = 0.5
/** Tension answer 3 of 0–4 or higher counts as "tension high". */
export const HIGH_TENSION = 0.5

export interface PacerPlan {
  /** The destination's rate; `targetBpm` is how far this trip can get toward it. */
  goalBpm: number
  startBpm: number
  targetBpm: number
  meetSeconds: number
  glideSeconds: number
  gentle: boolean
}

export type BreathPhase = 'in' | 'out'

export interface BreathState {
  bpm: number
  /** Whole breaths completed so far. */
  count: number
  phase: BreathPhase
  /** 0…1 through the current inhale or exhale. */
  phaseProgress: number
  /** Seconds left in the current inhale or exhale. */
  phaseSecondsLeft: number
  /** Lungs, 0 empty … 1 full, eased (for the guide and the swell). */
  fullness: number
}

/** Fusion plan: the pacer joins when tension is high, or the trip is to Calm or Sleep. */
export function pacerRecommended(factors: ScaledFactors, destination: DestinationId): boolean {
  return factors.ta >= HIGH_TENSION || destination === 'calm' || destination === 'sleep'
}

/**
 * The pacer only ever slows: it starts at the person's rate (or 12) but never
 * below the destination's target, and glides down toward that target.
 */
export function createPacerPlan(
  route: TripPlan,
  startBpm: number = PACER_START_BPM,
  goalBpm: number = PACER_TARGET_BPM,
): PacerPlan {
  const goal = Math.max(PACER_MIN_GOAL_BPM, goalBpm)
  const start = Math.max(goal, startBpm)
  // Short trips slow only as far as a gentle pace allows.
  const reachable = start - (PACER_MAX_SLOWING_BPM_PER_MIN * route.glideSeconds) / 60
  return {
    goalBpm: goal,
    startBpm: start,
    targetBpm: Math.max(goal, reachable),
    meetSeconds: route.meetSeconds,
    glideSeconds: route.glideSeconds,
    gentle: route.gentle,
  }
}

export function rateAt(plan: PacerPlan, seconds: number): number {
  const t = Math.max(0, seconds)
  if (t <= plan.meetSeconds || plan.glideSeconds <= 0) {
    return t <= plan.meetSeconds ? plan.startBpm : plan.targetBpm
  }
  const u = (t - plan.meetSeconds) / plan.glideSeconds
  return plan.startBpm + (plan.targetBpm - plan.startBpm) * ease(u, plan.gentle)
}

/** ∫₀ᵘ ease(x) dx, closed form for both curves (each is ½ at u = 1). */
function easeIntegral(u: number, gentle: boolean): number {
  const x = Math.min(1, Math.max(0, u))
  return gentle ? x ** 6 - 3 * x ** 5 + 2.5 * x ** 4 : x ** 3 - x ** 4 / 2
}

/** Breaths (fractional) from the start of the session to `seconds`. */
export function breathsBy(plan: PacerPlan, seconds: number): number {
  const t = Math.max(0, seconds)
  const r0 = plan.startBpm / 60
  const r1 = plan.targetBpm / 60
  const meet = plan.meetSeconds
  const glide = plan.glideSeconds
  if (t <= meet) return r0 * t
  const g = Math.min(t - meet, glide)
  const glideBreaths = glide > 0 ? r0 * g + (r1 - r0) * glide * easeIntegral(g / glide, plan.gentle) : 0
  const after = Math.max(0, t - meet - glide)
  return r0 * meet + glideBreaths + r1 * after
}

function smooth(u: number) {
  return 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, u)))
}

export function breathAt(plan: PacerPlan, seconds: number): BreathState {
  const bpm = rateAt(plan, seconds)
  const breaths = breathsBy(plan, seconds)
  const count = Math.floor(breaths)
  const within = breaths - count
  const period = 60 / bpm
  if (within < INHALE_FRACTION) {
    const p = within / INHALE_FRACTION
    return {
      bpm,
      count,
      phase: 'in',
      phaseProgress: p,
      phaseSecondsLeft: (INHALE_FRACTION - within) * period,
      fullness: smooth(p),
    }
  }
  const p = (within - INHALE_FRACTION) / (1 - INHALE_FRACTION)
  return {
    bpm,
    count,
    phase: 'out',
    phaseProgress: p,
    phaseSecondsLeft: (1 - within) * period,
    fullness: 1 - smooth(p),
  }
}

/**
 * Pad gain for the breath swell: full level at the top of the inhale, down by
 * `depthDb` at empty lungs. Never above unity, so loudness (AS-1) cannot rise;
 * depth is clamped to the AS-9 cap.
 */
export function swellGain(fullness: number, depthDb: number): number {
  const depth = Math.min(BREATH_SWELL_MAX_DB, Math.max(0, depthDb))
  const f = Math.min(1, Math.max(0, fullness))
  return dbToLinear(-depth * (1 - f))
}

/** Move the swell depth toward `target` within the §8.6 depth slew. */
export function stepSwellDepth(current: number, target: number, dtSeconds: number): number {
  const goal = Math.min(BREATH_SWELL_MAX_DB, Math.max(0, target))
  const max = SWELL_DEPTH_DB_PER_SECOND * Math.max(0, dtSeconds)
  return current + Math.max(-max, Math.min(max, goal - current))
}

/* ── Tap to mark: the person taps at the start of each inhale ────────────── */

/** Taps needed: 4 taps give 3 breath intervals. */
export const TAP_MIN = 4
/** Only the most recent taps count, so a slow start does not skew the rate. */
export const TAP_WINDOW = 6
/** A gap this long means the person stopped; earlier taps are dropped. */
export const TAP_RESET_SECONDS = 15
/** An interval further than this from the median makes the taps unsteady. */
export const TAP_MAX_DEVIATION = 0.4
/** Beyond these the taps are unlikely to be breaths (or are a held breath). */
export const TAP_PLAUSIBLE_BPM = { min: 3, max: 40 } as const
/** The pacer starts no faster than this, however fast the taps. */
export const PACER_MAX_START_BPM = 16

export type TapResult =
  | { status: 'need-more'; taps: number }
  | { status: 'unsteady' }
  | { status: 'implausible'; measuredBpm: number }
  | { status: 'ok'; measuredBpm: number; startBpm: number }

/** Keep only the taps after the last long pause, at most `TAP_WINDOW`. */
export function recentTaps(timesMs: readonly number[]): number[] {
  let from = 0
  for (let i = 1; i < timesMs.length; i++) {
    if (timesMs[i] - timesMs[i - 1] > TAP_RESET_SECONDS * 1000) from = i
  }
  return timesMs.slice(from).slice(-TAP_WINDOW)
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/**
 * Breathing rate from inhale taps (timestamps in ms, ascending). Uses the
 * median interval, so one missed or doubled tap is caught as unsteady rather
 * than averaged in. The start rate is clamped to 6…16 per minute.
 */
export function rateFromTaps(timesMs: readonly number[]): TapResult {
  const taps = recentTaps(timesMs)
  if (taps.length < TAP_MIN) return { status: 'need-more', taps: taps.length }
  const intervals = taps.slice(1).map((t, i) => (t - taps[i]) / 1000)
  const m = median(intervals)
  if (!(m > 0)) return { status: 'unsteady' }
  if (intervals.some((x) => Math.abs(x - m) / m > TAP_MAX_DEVIATION)) return { status: 'unsteady' }
  const measuredBpm = 60 / m
  if (measuredBpm < TAP_PLAUSIBLE_BPM.min || measuredBpm > TAP_PLAUSIBLE_BPM.max) {
    return { status: 'implausible', measuredBpm }
  }
  const startBpm = Math.min(PACER_MAX_START_BPM, Math.max(PACER_TARGET_BPM, measuredBpm))
  return { status: 'ok', measuredBpm, startBpm }
}
