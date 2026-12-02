/**
 * Session timing (§8.2, AS-10, AS-11).
 *
 * 20-minute default length, a 20-second fade to silence at the end of the
 * selected duration, a soft prompt at 40 minutes, and a hard fade-out and stop
 * at 60 minutes regardless of the user's setting. Time is injected so the
 * clock can be tested without waiting an hour (AS-10's acceptance is a
 * clock-injected test).
 */

export const DEFAULT_SESSION_SECONDS = 20 * 60
export const SESSION_FADE_SECONDS = 20
export const SOFT_PROMPT_SECONDS = 40 * 60
export const HARD_STOP_SECONDS = 60 * 60
export const SELECTABLE_SESSION_MINUTES = [5, 20, 30, 40, 60] as const

export type SessionState = 'idle' | 'running' | 'fading' | 'ended'

export interface SessionSnapshot {
  state: SessionState
  /** Seconds since the session began, frozen once it has ended. */
  elapsedSeconds: number
  /** Effective end of the session (selected duration, capped at 60 min). */
  endSeconds: number
  remainingSeconds: number
  /** 1 at full level, 0 at silence; only falls during the end fade. */
  fadeGain: number
  softPromptDue: boolean
  hardStopApplied: boolean
}

export interface SessionClock {
  readonly durationSeconds: number
  start(): void
  /** Start a fresh session, optionally with a new selected duration. */
  restart(durationSeconds?: number): void
  /** End now, with the standard 20-second fade. */
  endNow(): void
  setDuration(seconds: number): void
  snapshot(): SessionSnapshot
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

export function createSessionClock(options?: {
  durationSeconds?: number
  now?: () => number
}): SessionClock {
  const now = options?.now ?? (() => Date.now())
  let durationSeconds = clamp(
    options?.durationSeconds ?? DEFAULT_SESSION_SECONDS,
    1,
    HARD_STOP_SECONDS,
  )
  let startedAt: number | null = null
  let frozenElapsed: number | null = null

  function endSecondsFor() {
    return Math.min(durationSeconds, HARD_STOP_SECONDS)
  }

  function elapsedSeconds() {
    if (frozenElapsed !== null) {
      return frozenElapsed
    }
    if (startedAt === null) {
      return 0
    }
    return Math.max(0, (now() - startedAt) / 1000)
  }

  function snapshot(): SessionSnapshot {
    const elapsed = elapsedSeconds()
    const endSeconds = endSecondsFor()
    const fadeStart = Math.max(0, endSeconds - SESSION_FADE_SECONDS)
    const ended = elapsed >= endSeconds
    const fading = !ended && elapsed >= fadeStart

    let state: SessionState = 'idle'
    if (startedAt !== null) {
      state = ended ? 'ended' : fading ? 'fading' : 'running'
    }

    const fadeGain = ended
      ? 0
      : elapsed < fadeStart
        ? 1
        : clamp((endSeconds - elapsed) / SESSION_FADE_SECONDS, 0, 1)

    return {
      state,
      elapsedSeconds: elapsed,
      endSeconds,
      remainingSeconds: Math.max(0, endSeconds - elapsed),
      fadeGain,
      softPromptDue: startedAt !== null && !ended && elapsed >= SOFT_PROMPT_SECONDS,
      hardStopApplied: ended && endSeconds === HARD_STOP_SECONDS,
    }
  }

  return {
    get durationSeconds() {
      return durationSeconds
    },
    start() {
      if (startedAt === null) {
        startedAt = now()
      }
    },
    restart(nextDurationSeconds) {
      if (nextDurationSeconds !== undefined) {
        durationSeconds = clamp(nextDurationSeconds, 1, HARD_STOP_SECONDS)
      }
      startedAt = now()
      frozenElapsed = null
    },
    endNow() {
      if (startedAt === null) {
        return
      }
      // Ending now still fades: move the end to fade-length from the present.
      durationSeconds = clamp(
        elapsedSeconds() + SESSION_FADE_SECONDS,
        1,
        HARD_STOP_SECONDS,
      )
    },
    setDuration(seconds) {
      durationSeconds = clamp(seconds, 1, HARD_STOP_SECONDS)
      if (frozenElapsed !== null) {
        frozenElapsed = Math.min(frozenElapsed, durationSeconds)
      }
    },
    snapshot,
  }
}
