/**
 * Affect point → tone, and the per-mode beat rule. Shared by the engine, the
 * trip and the UI so what is heard and what is shown never disagree.
 */

import {
  AM_MIN_RATE_HZ,
  SPEAKER_CARRIER_FACTOR,
  SPEAKER_CARRIER_MAX_HZ,
  BEAT_MAX_HZ,
  BEAT_MIN_HZ,
  CARRIER_MAX_HZ,
  CARRIER_MIN_HZ,
  clamp,
} from './limits'

export type PlaybackMode = 'binaural' | 'monaural'

export interface Tone {
  carrierHz: number
  beatHz: number
}

export interface AffectPoint {
  /** −1 unpleasant … +1 pleasant */
  valence: number
  /** −1 low energy … +1 high energy */
  arousal: number
}

/** Valence → carrier 80–500 Hz; arousal → beat 1–30 Hz (0.5 Hz steps). */
export function toneForPoint(point: AffectPoint): Tone {
  const valence = clamp(point.valence, -1, 1)
  const arousal = clamp(point.arousal, -1, 1)
  const carrierHz = Math.round(
    CARRIER_MIN_HZ + ((valence + 1) / 2) * (CARRIER_MAX_HZ - CARRIER_MIN_HZ),
  )
  const beatRaw = BEAT_MIN_HZ + ((arousal + 1) / 2) * (BEAT_MAX_HZ - BEAT_MIN_HZ)
  return { carrierHz, beatHz: Math.round(beatRaw * 2) / 2 }
}

/** Clamp a requested tone to the engine's ranges. */
export function clampTone(tone: Tone): Tone {
  return {
    carrierHz: clamp(tone.carrierHz, CARRIER_MIN_HZ, CARRIER_MAX_HZ),
    beatHz: clamp(tone.beatHz, BEAT_MIN_HZ, BEAT_MAX_HZ),
  }
}

/**
 * The beat rate that is actually played. In monaural mode the beat is an
 * amplitude modulation, so AS-9 applies: nothing below 2 Hz without opt-in.
 */
export function effectiveBeatHz(
  mode: PlaybackMode,
  beatHz: number,
  lowRateOptIn = false,
): number {
  const beat = clamp(beatHz, BEAT_MIN_HZ, BEAT_MAX_HZ)
  if (mode === 'monaural' && !lowRateOptIn) {
    return Math.max(AM_MIN_RATE_HZ, beat)
  }
  return beat
}

/**
 * The carrier that is actually played. Binaural keeps the mapped carrier; the
 * speaker (monaural) beat goes up one octave so small speakers can play it.
 */
export function effectiveCarrierHz(mode: PlaybackMode, carrierHz: number): number {
  const carrier = clamp(carrierHz, CARRIER_MIN_HZ, CARRIER_MAX_HZ)
  return mode === 'monaural'
    ? Math.min(SPEAKER_CARRIER_MAX_HZ, carrier * SPEAKER_CARRIER_FACTOR)
    : carrier
}
