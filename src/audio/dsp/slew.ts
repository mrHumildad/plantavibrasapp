/**
 * §8.6 rate limits for control-rate writes.
 *
 * Scope, per §8.6 and §5.1 stage 4: writes from telemetry, the Z-score engine
 * and the live-coding API are rate-limited. User gestures (slider drags, the
 * tone buttons) are deliberate and are bounded by fades instead — applying
 * 4 cents/s to a slider would make one 80→500 Hz drag take about thirteen
 * minutes. Trips are declared trajectories: they are continuous ramps, so they
 * use the engine's glide and are not clamped by the telemetry limiter.
 *
 * A clamped write is applied at the limit and reported (AS-4: "clamped and
 * logged, not applied" — the engine logs the clamp, the value still moves
 * toward the target so the session does not freeze).
 */

export const CARRIER_CENTS_PER_SECOND = 4
export const BEAT_HZ_PER_SECOND = 0.05
export const GAIN_DB_PER_250MS = 6

export function centsBetween(fromHz: number, toHz: number) {
  if (fromHz <= 0 || toHz <= 0) {
    return 0
  }
  return 1200 * Math.log2(toHz / fromHz)
}

export function hzAfterCents(fromHz: number, cents: number) {
  return fromHz * 2 ** (cents / 1200)
}

export interface RateLimitInput {
  from: number
  to: number
  elapsedSeconds: number
  maxRatePerSecond: number
}

/**
 * Move `from` toward `to` by at most `maxRatePerSecond * elapsedSeconds`.
 * Returns the target unchanged when the step is already within the limit.
 */
export function limitRate({
  from,
  to,
  elapsedSeconds,
  maxRatePerSecond,
}: RateLimitInput): number {
  if (!Number.isFinite(to)) {
    return from
  }
  if (elapsedSeconds <= 0) {
    return from
  }
  const maxDelta = Math.abs(maxRatePerSecond) * elapsedSeconds
  const delta = to - from
  if (Math.abs(delta) <= maxDelta) {
    return to
  }
  return from + Math.sign(delta) * maxDelta
}

export interface ToneTarget {
  carrierHz: number
  beatHz: number
}

export interface ToneStep extends ToneTarget {
  /** True when the requested target was beyond the §8.6 limit. */
  clamped: boolean
}

export interface TelemetryLimiter {
  readonly current: ToneTarget
  /** Rate-limited step toward a telemetry target, using milliseconds. */
  step(target: ToneTarget, nowMs: number): ToneStep
  /** Forget history, e.g. after a mode change or a session restart. */
  reset(): void
}

export function createTelemetryLimiter(
  initial: ToneTarget,
  nowMs = 0,
): TelemetryLimiter {
  let current: ToneTarget = { ...initial }
  let lastMs = nowMs

  return {
    get current() {
      return { ...current }
    },
    step(target, now) {
      const elapsedSeconds = Math.max(0, (now - lastMs) / 1000)
      const carrierCents = centsBetween(current.carrierHz, target.carrierHz)
      const carrierLimit = CARRIER_CENTS_PER_SECOND * elapsedSeconds
      const carrierClamped = Math.abs(carrierCents) > carrierLimit
      const nextCarrier = carrierClamped
        ? hzAfterCents(
            current.carrierHz,
            Math.sign(carrierCents) * carrierLimit,
          )
        : target.carrierHz

      const beatClamped =
        Math.abs(target.beatHz - current.beatHz) >
        BEAT_HZ_PER_SECOND * elapsedSeconds
      const nextBeat = beatClamped
        ? limitRate({
            from: current.beatHz,
            to: target.beatHz,
            elapsedSeconds,
            maxRatePerSecond: BEAT_HZ_PER_SECOND,
          })
        : target.beatHz

      current = { carrierHz: nextCarrier, beatHz: nextBeat }
      lastMs = now
      return {
        ...current,
        clamped: carrierClamped || beatClamped,
      }
    },
    reset() {
      lastMs = 0
    },
  }
}

/** Gain slews at 6 dB per 250 ms (§8.6 master/bus gain). */
export function limitGainDb(
  fromDb: number,
  toDb: number,
  elapsedSeconds: number,
) {
  return limitRate({
    from: fromDb,
    to: toDb,
    elapsedSeconds,
    maxRatePerSecond: (GAIN_DB_PER_250MS * 1000) / 250,
  })
}
