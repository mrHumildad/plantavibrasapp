/**
 * Check-in scoring (Fusion plan, "Check-in questionnaire and trip config").
 *
 * Every raw answer is scaled to −1…+1, then:
 *   v = h − 0.25 · max(0, ta − ea)
 *   a = 0.5 · aSAM + 0.25 · ta + 0.25 · ea
 * Tension above vitality pulls valence down, so "wired and anxious" lands in
 * Tense rather than Excited. Weights are first guesses, to tune in a pilot.
 */

import type { AffectPoint } from '../audio/tone'

export type DestinationId = 'calm' | 'focus' | 'energy' | 'sleep'
export type SoundTaste = 'tone' | 'music' | 'rain'
export type Quadrant = 'calm' | 'excited' | 'tense' | 'fatigued'

/** Raw answers, exactly as the person gave them. */
export interface CheckInAnswers {
  /** 1 (very unpleasant) … 9 (very pleasant) */
  mood: number
  /** 1 (very low energy) … 9 (very high energy) */
  energy: number
  /** 0 (not at all) … 4 (very) tense or restless */
  tension: number
  /** 0 (not at all) … 4 (very) awake and lively */
  vitality: number
  /** 1 (things control me) … 5 (I am in control) */
  control: number
  destination: DestinationId
  minutes: SessionMinutes
  headphones: boolean
  phoneOnChest: boolean
  taste: SoundTaste
}

/** 1 minute is a short try-out; the safety slew means it only moves partway. */
export const SESSION_MINUTE_CHOICES = [1, 5, 10, 20, 40] as const
export type SessionMinutes = (typeof SESSION_MINUTE_CHOICES)[number]

/** Scaled factors, each −1…+1. */
export interface ScaledFactors {
  h: number
  aSAM: number
  ta: number
  ea: number
  d: number
}

export interface CheckInResult {
  answers: CheckInAnswers
  factors: ScaledFactors
  start: AffectPoint
  startQuadrant: Quadrant
  destination: { id: DestinationId; point: AffectPoint }
  /** ISO time the check-in was completed. */
  completedAt: string
}

/** Destination points on the valence/arousal map (to tune). */
export const DESTINATIONS: Record<DestinationId, AffectPoint> = {
  calm: { valence: 0.5, arousal: -0.5 },
  focus: { valence: 0.3, arousal: 0.2 },
  energy: { valence: 0.6, arousal: 0.6 },
  sleep: { valence: 0.2, arousal: -0.85 },
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

/** Map an integer answer on [min, max] to −1…+1. */
export function scaleAnswer(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) throw new Error('Answer must be a number.')
  const v = clamp(value, min, max)
  return ((v - min) / (max - min)) * 2 - 1
}

export function scaleFactors(answers: CheckInAnswers): ScaledFactors {
  return {
    h: scaleAnswer(answers.mood, 1, 9),
    aSAM: scaleAnswer(answers.energy, 1, 9),
    ta: scaleAnswer(answers.tension, 0, 4),
    ea: scaleAnswer(answers.vitality, 0, 4),
    d: scaleAnswer(answers.control, 1, 5),
  }
}

export function startPoint(f: ScaledFactors): AffectPoint {
  const valence = f.h - 0.25 * Math.max(0, f.ta - f.ea)
  const arousal = 0.5 * f.aSAM + 0.25 * f.ta + 0.25 * f.ea
  return { valence: clamp(valence, -1, 1), arousal: clamp(arousal, -1, 1) }
}

export function quadrantOf(point: AffectPoint): Quadrant {
  if (point.valence >= 0) return point.arousal >= 0 ? 'excited' : 'calm'
  return point.arousal >= 0 ? 'tense' : 'fatigued'
}

export function scoreCheckIn(answers: CheckInAnswers, now: Date = new Date()): CheckInResult {
  const factors = scaleFactors(answers)
  const start = startPoint(factors)
  return {
    answers,
    factors,
    start,
    startQuadrant: quadrantOf(start),
    destination: { id: answers.destination, point: DESTINATIONS[answers.destination] },
    completedAt: now.toISOString(),
  }
}
