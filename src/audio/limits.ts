/**
 * Sound-core limits in one place. Every number here is a safety or spec value
 * (§8, AS-n), not a taste parameter.
 */

import { programmeGainFor } from './dsp/loudness'

export const CARRIER_MIN_HZ = 80
export const CARRIER_MAX_HZ = 500
export const BEAT_MIN_HZ = 1
export const BEAT_MAX_HZ = 30
export const DEFAULT_TONE = { carrierHz: 200, beatHz: 10 } as const

/**
 * Phone and laptop speakers roll off steeply below ~300 Hz, so the monaural
 * (speaker) beat plays its carrier one octave up: same note, audible.
 */
export const SPEAKER_CARRIER_FACTOR = 2
export const SPEAKER_CARRIER_MAX_HZ = 1000

/** AS-9: amplitude modulation below 2 Hz is off unless the user opts in. */
export const AM_MIN_RATE_HZ = 2

/** AS-1: programme level from the −20 LUFS target, not tuned by ear. */
export const LOUDNESS_TARGET_LUFS = -20
export const PROGRAMME_GAIN = programmeGainFor(LOUDNESS_TARGET_LUFS)
/** §8.3: binaural runs 6 dB below programme level. */
export const BINAURAL_TRIM = 0.5

/** AS-3 band edges. */
export const HIGHPASS_HZ = 20
export const LOWPASS_HZ = 16000

/** Short anti-click ramp on start. */
export const START_FADE_SECONDS = 0.05
/** AS-7 / §8.6: stop and hide fades are at most 300 ms. */
export const STOP_FADE_SECONDS = 0.3
/** AS-5: mute lands well inside 100 ms. */
export const MUTE_FADE_SECONDS = 0.02
/** Glide time constant for deliberate (user) tone changes. */
export const TONE_GLIDE_SECONDS = 0.05

export const USER_GAIN_MIN_DB = -36
export const USER_GAIN_MAX_DB = 0
export const USER_GAIN_DEFAULT_DB = -6
/** §8.2: capped 6 dB below maximum until the first-listen screen is done. */
export const UNVERIFIED_GAIN_CAP_DB = -6

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

export function dbToLinear(db: number) {
  return 10 ** (db / 20)
}
