import { describe, expect, it } from 'vitest'
import {
  createSessionClock,
  DEFAULT_SESSION_SECONDS,
  HARD_STOP_SECONDS,
  SESSION_FADE_SECONDS,
  SOFT_PROMPT_SECONDS,
} from './sessionClock'

function harness(durationSeconds?: number) {
  let nowMs = 1_000_000
  const clock = createSessionClock({
    durationSeconds,
    now: () => nowMs,
  })
  return {
    clock,
    advance(seconds: number) {
      nowMs += seconds * 1000
    },
  }
}

describe('session clock (§8.2)', () => {
  it('is idle until started', () => {
    const { clock } = harness()
    expect(clock.snapshot().state).toBe('idle')
    expect(clock.snapshot().elapsedSeconds).toBe(0)
  })

  it('defaults to 20 minutes and fades over the last 20 seconds', () => {
    const { clock, advance } = harness()
    clock.start()
    expect(clock.durationSeconds).toBe(DEFAULT_SESSION_SECONDS)

    advance(DEFAULT_SESSION_SECONDS - SESSION_FADE_SECONDS - 1)
    expect(clock.snapshot().state).toBe('running')
    expect(clock.snapshot().fadeGain).toBe(1)

    advance(1)
    expect(clock.snapshot().state).toBe('fading')
    expect(clock.snapshot().fadeGain).toBeCloseTo(1, 5)

    advance(SESSION_FADE_SECONDS / 2)
    expect(clock.snapshot().fadeGain).toBeCloseTo(0.5, 5)

    advance(SESSION_FADE_SECONDS / 2)
    const ended = clock.snapshot()
    expect(ended.state).toBe('ended')
    expect(ended.fadeGain).toBe(0)
    expect(ended.remainingSeconds).toBe(0)
    expect(ended.hardStopApplied).toBe(false)
  })

  it('shows the soft prompt from 40 minutes in a longer session', () => {
    const { clock, advance } = harness(50 * 60)
    clock.start()
    advance(SOFT_PROMPT_SECONDS - 1)
    expect(clock.snapshot().softPromptDue).toBe(false)
    advance(1)
    expect(clock.snapshot().softPromptDue).toBe(true)
    expect(clock.snapshot().state).toBe('running')
  })

  it('hard-stops at 60 minutes even when a longer duration is requested', () => {
    const { clock, advance } = harness(120 * 60)
    clock.start()
    expect(clock.snapshot().endSeconds).toBe(HARD_STOP_SECONDS)

    advance(HARD_STOP_SECONDS - 1)
    expect(clock.snapshot().state).toBe('fading')
    advance(1)
    const ended = clock.snapshot()
    expect(ended.state).toBe('ended')
    expect(ended.hardStopApplied).toBe(true)
  })

  it('ends now with the standard fade, then stays ended', () => {
    const { clock, advance } = harness()
    clock.start()
    advance(100)
    clock.endNow()
    expect(clock.snapshot().state).toBe('fading')
    advance(SESSION_FADE_SECONDS - 1)
    expect(clock.snapshot().state).toBe('fading')
    advance(1)
    expect(clock.snapshot().state).toBe('ended')
  })

  it('restarts as a fresh session with no auto-resume', () => {
    const { clock, advance } = harness(60)
    clock.start()
    advance(60)
    expect(clock.snapshot().state).toBe('ended')

    clock.restart(120)
    expect(clock.snapshot().state).toBe('running')
    expect(clock.snapshot().elapsedSeconds).toBe(0)
    expect(clock.durationSeconds).toBe(120)
  })
})
