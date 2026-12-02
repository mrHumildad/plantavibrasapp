import { describe, expect, it } from 'vitest'
import {
  aggregateTrials,
  analyzeVoice,
  mapFeaturesToCoordinates,
  type VoiceAnalysis,
  type VoiceFeatures,
} from './voiceAnalysis'
import { sine } from './testing/signals'

const features: VoiceFeatures = {
  durationSeconds: 4,
  medianF0Hz: 200,
  voicedRatio: 0.9,
  hnrDb: 15,
  pitchVariation: 0.02,
  amplitudeVariation: 0.1,
  levelDb: -20,
}

function analysis(overrides: Partial<VoiceFeatures>, usable = true): VoiceAnalysis {
  const merged = { ...features, ...overrides }
  return {
    usable,
    confidence: 0.8,
    coordinates: mapFeaturesToCoordinates(merged),
    features: merged,
  }
}

describe('YIN pitch detection', () => {
  it('finds 180 Hz at 44.1 kHz', () => {
    const samples = sine(44100, 180, 3, 0.3)
    const result = analyzeVoice(samples, 44100)
    expect(result.usable).toBe(true)
    expect(result.features.medianF0Hz).toBeGreaterThan(177)
    expect(result.features.medianF0Hz).toBeLessThan(183)
  })

  it('finds 220 Hz at 48 kHz', () => {
    const samples = sine(48000, 220, 3, 0.3)
    const result = analyzeVoice(samples, 48000)
    expect(result.usable).toBe(true)
    expect(result.features.medianF0Hz).toBeGreaterThan(217)
    expect(result.features.medianF0Hz).toBeLessThan(223)
  })

  it('rejects silence', () => {
    const result = analyzeVoice(new Float32Array(48000 * 3), 48000)
    expect(result.usable).toBe(false)
    expect(result.confidence).toBe(0)
  })
})

describe('three-trial aggregation (§2.2)', () => {
  it('takes the median pitch across trials', () => {
    const result = aggregateTrials([
      analysis({ medianF0Hz: 180 }),
      analysis({ medianF0Hz: 200 }),
      analysis({ medianF0Hz: 260 }),
    ])
    expect(result).not.toBeNull()
    expect(result?.features.medianF0Hz).toBe(200)
  })

  it('ignores an unusable trial when a median is available', () => {
    const result = aggregateTrials([
      analysis({ medianF0Hz: 180 }),
      analysis({ medianF0Hz: 200 }),
      analysis({ medianF0Hz: 0 }, false),
    ])
    expect(result?.features.medianF0Hz).toBe(190)
  })

  it('refuses to produce a median from one usable trial', () => {
    expect(
      aggregateTrials([
        analysis({ medianF0Hz: 180 }),
        analysis({ medianF0Hz: 0 }, false),
        analysis({ medianF0Hz: 0 }, false),
      ]),
    ).toBeNull()
  })

  it('recomputes coordinates from the aggregated features', () => {
    const result = aggregateTrials([
      analysis({ medianF0Hz: 180, hnrDb: 15 }),
      analysis({ medianF0Hz: 200, hnrDb: 15 }),
      analysis({ medianF0Hz: 260, hnrDb: 15 }),
    ])
    expect(result?.coordinates).toEqual(mapFeaturesToCoordinates(result!.features))
  })
})

describe('fixed-range fallback mapping', () => {
  it('clamps a shout to the top of the plane', () => {
    const coordinates = mapFeaturesToCoordinates({
      ...features,
      medianF0Hz: 400,
      levelDb: 0,
      pitchVariation: 0.5,
      amplitudeVariation: 1,
    })
    expect(coordinates.arousal).toBe(1)
  })

  it('maps a quiet, clean voice below centre', () => {
    const coordinates = mapFeaturesToCoordinates({
      ...features,
      medianF0Hz: 110,
      levelDb: -35,
      hnrDb: 20,
      pitchVariation: 0,
      amplitudeVariation: 0,
    })
    expect(coordinates.arousal).toBeLessThan(0)
    expect(coordinates.valence).toBeGreaterThan(0.5)
  })
})
