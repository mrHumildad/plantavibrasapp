import { describe, expect, it } from 'vitest'
import {
  addBaselineSession,
  baselineStats,
  BASELINE_REQUIRED_SESSIONS,
  BASELINE_WINDOW_SESSIONS,
  createBaseline,
  forFingerprint,
  zCoordinates,
  type BaselineFeatures,
} from './baseline'

const feature: BaselineFeatures = {
  medianF0Hz: 200,
  levelDb: -20,
  hnrDb: 12,
  pitchVariation: 0.02,
  amplitudeVariation: 0.1,
}

function withSessions(count: number, features: BaselineFeatures = feature) {
  let record = createBaseline('mic|a')
  for (let i = 0; i < count; i++) {
    record = addBaselineSession(record, features)
  }
  return record
}

describe('baseline state (§3.2)', () => {
  it('produces no number below five sessions', () => {
    const record = withSessions(BASELINE_REQUIRED_SESSIONS - 1)
    expect(baselineStats(record).ready).toBe(false)
    const result = zCoordinates(feature, record)
    expect(result).toEqual({
      status: 'insufficient',
      count: 4,
      required: BASELINE_REQUIRED_SESSIONS,
    })
  })

  it('becomes ready at five sessions and centres an average session at zero', () => {
    const record = withSessions(BASELINE_REQUIRED_SESSIONS)
    expect(baselineStats(record).ready).toBe(true)
    const result = zCoordinates(feature, record)
    expect(result.status).toBe('ok')
    if (result.status === 'ok') {
      expect(result.coordinates).toEqual({ valence: 0, arousal: 0 })
      expect(result.channels.arousal).toContain('pitch')
    }
  })

  it('floors sigma so a stable metric cannot divide by zero', () => {
    const record = withSessions(BASELINE_REQUIRED_SESSIONS)
    const stats = baselineStats(record)
    // 5% of 200 Hz is 10 Hz, which beats the absolute 0.05 floor.
    expect(stats.sigma.medianF0Hz).toBeCloseTo(10, 6)

    const result = zCoordinates({ ...feature, medianF0Hz: 205 }, record)
    expect(result.status).toBe('ok')
    if (result.status === 'ok') {
      // 5 Hz over a 10 Hz sigma is half of full scale on the only arousal channel.
      expect(result.coordinates.arousal).toBeCloseTo(0.5, 2)
    }
  })

  it('treats more jitter as lower valence', () => {
    const record = withSessions(BASELINE_REQUIRED_SESSIONS)
    const result = zCoordinates({ ...feature, pitchVariation: 0.07 }, record)
    expect(result.status).toBe('ok')
    if (result.status === 'ok') {
      expect(result.coordinates.valence).toBeCloseTo(-0.5, 2)
    }
  })

  it('lets the touch coordinate enter unnormalised and renormalise weights', () => {
    const record = withSessions(BASELINE_REQUIRED_SESSIONS)
    const result = zCoordinates(feature, record, { valence: 1, arousal: 1 })
    expect(result.status).toBe('ok')
    if (result.status === 'ok') {
      // Arousal: touch 0.40 at +1, pitch 0.20 at 0 -> 0.4 / 0.6.
      expect(result.coordinates.arousal).toBeCloseTo(0.67, 2)
      expect(result.channels.valence).toContain('touch valence')
    }
  })

  it('starts a fresh baseline when the fingerprint changes (§7.7)', () => {
    const record = withSessions(BASELINE_REQUIRED_SESSIONS)
    const switched = forFingerprint(record, 'mic|b')
    expect(switched.fingerprint).toBe('mic|b')
    expect(switched.sessions).toHaveLength(0)
    expect(forFingerprint(record, 'mic|a')).toBe(record)
  })

  it('keeps a rolling window of the last ten sessions', () => {
    const record = withSessions(BASELINE_WINDOW_SESSIONS + 2)
    expect(baselineStats(record).count).toBe(BASELINE_WINDOW_SESSIONS)
  })

  it('is deterministic for the same stored input', () => {
    const record = withSessions(BASELINE_REQUIRED_SESSIONS)
    const a = zCoordinates({ ...feature, medianF0Hz: 210 }, record)
    const b = zCoordinates({ ...feature, medianF0Hz: 210 }, record)
    expect(a).toEqual(b)
  })
})
