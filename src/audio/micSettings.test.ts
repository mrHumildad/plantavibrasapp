import { describe, expect, it } from 'vitest'
import { describeProcessing, fingerprintFor } from './micSettings'

describe('microphone settings', () => {
  it('is quiet when the browser honoured the request', () => {
    expect(
      describeProcessing({
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      }),
    ).toEqual({ active: false, details: [] })
  })

  it('names the processing the browser applied anyway', () => {
    const result = describeProcessing({
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
    })
    expect(result.active).toBe(true)
    expect(result.details).toEqual([
      'echo cancellation',
      'noise suppression',
    ])
  })

  it('buckets the sample rate so a small drift does not fork the baseline', () => {
    expect(fingerprintFor({ sampleRate: 44100, channelCount: 1 })).toBe(
      'web|44000|1|000',
    )
    expect(fingerprintFor({ sampleRate: 44137, channelCount: 1 })).toBe(
      'web|44000|1|000',
    )
  })

  it('changes when the browser applies processing', () => {
    const clean = fingerprintFor({ sampleRate: 48000, autoGainControl: false })
    const processed = fingerprintFor({ sampleRate: 48000, autoGainControl: true })
    expect(clean).not.toBe(processed)
  })
})
