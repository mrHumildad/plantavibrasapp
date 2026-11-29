import type { VoiceAnalysis } from './voiceAnalysis'

function randomCoordinate() {
  return Math.round((Math.random() * 2 - 1) * 100) / 100
}

/**
 * DEV ONLY: pretend a 3-second voice take produced a random affect point.
 * Used by the dev-only "Simulate voice" button so the graph, distance and tone
 * selection can be tested without microphone permission or hardware.
 */
export function randomVoiceAnalysis(): VoiceAnalysis {
  return {
    usable: true,
    confidence: Math.round((0.7 + Math.random() * 0.25) * 100) / 100,
    coordinates: {
      valence: randomCoordinate(),
      arousal: randomCoordinate(),
    },
    features: {
      durationSeconds: 3,
      medianF0Hz: Math.round(140 + Math.random() * 100),
      voicedRatio: 0.85,
      hnrDb: 14,
      pitchVariation: 0.02,
      amplitudeVariation: 0.12,
      levelDb: -20,
    },
  }
}
