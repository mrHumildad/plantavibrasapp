/**
 * After-trip re-check: questions 1 and 2 again (mood, energy). Before and
 * after are compared on the same two items, so the comparison is fair even
 * though the full check-in had more questions.
 */

import type { AffectPoint } from '../audio/tone'
import { scaleAnswer, type CheckInAnswers } from './scoring'

export interface RecheckAnswers {
  mood: number
  energy: number
}

export interface RecheckResult {
  before: RecheckAnswers
  after: RecheckAnswers
  /** Mood (→) and energy (↑) only, each −1…+1. */
  beforePoint: AffectPoint
  afterPoint: AffectPoint
  deltaMood: number
  deltaEnergy: number
}

export function twoItemPoint(a: RecheckAnswers): AffectPoint {
  return { valence: scaleAnswer(a.mood, 1, 9), arousal: scaleAnswer(a.energy, 1, 9) }
}

export function compareRecheck(before: CheckInAnswers, after: RecheckAnswers): RecheckResult {
  const b = { mood: before.mood, energy: before.energy }
  return {
    before: b,
    after: { ...after },
    beforePoint: twoItemPoint(b),
    afterPoint: twoItemPoint(after),
    deltaMood: after.mood - b.mood,
    deltaEnergy: after.energy - b.energy,
  }
}
