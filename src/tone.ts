import {
  BEAT_MAX_HZ,
  BEAT_MIN_HZ,
  CARRIER_MAX_HZ,
  CARRIER_MIN_HZ,
} from './audio/engine'

export interface TonePoint {
  valence: number
  arousal: number
}

/**
 * Fixed mapping shared by the app controls and the trip scene, so the visual
 * endpoints and the audible tones can never disagree.
 */
export function toneForPoint(point: TonePoint) {
  const valence = Math.min(1, Math.max(-1, point.valence))
  const arousal = Math.min(1, Math.max(-1, point.arousal))

  const carrierHz = Math.round(
    CARRIER_MIN_HZ +
      ((valence + 1) / 2) * (CARRIER_MAX_HZ - CARRIER_MIN_HZ),
  )
  const beatRaw =
    BEAT_MIN_HZ + ((arousal + 1) / 2) * (BEAT_MAX_HZ - BEAT_MIN_HZ)
  const beatHz = Math.round(beatRaw * 2) / 2

  return { carrierHz, beatHz }
}
