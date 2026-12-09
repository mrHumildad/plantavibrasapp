import { describe, expect, it } from 'vitest'
import { detectHeadphones, detectionFrom, modeFor } from './headphoneDetect'

describe('native headphone detection', () => {
  it('reads the native answer, and anything odd as unknown', () => {
    expect(detectionFrom({ connected: true, kind: 'wired' })).toEqual({ status: 'connected', kind: 'wired' })
    expect(detectionFrom({ connected: true, kind: 'bluetooth' })).toEqual({ status: 'connected', kind: 'bluetooth' })
    expect(detectionFrom({ connected: false, kind: 'none' })).toEqual({ status: 'none' })
    expect(detectionFrom({ connected: true, kind: 'hdmi' })).toEqual({ status: 'unknown' })
    expect(detectionFrom(null)).toEqual({ status: 'unknown' })
  })

  it('plays binaural only with headphones detected', () => {
    expect(modeFor({ status: 'connected', kind: 'wired' })).toBe('binaural')
    expect(modeFor({ status: 'connected', kind: 'bluetooth' })).toBe('binaural')
    expect(modeFor({ status: 'none' })).toBe('monaural')
    expect(modeFor({ status: 'unknown' })).toBe('monaural')
  })

  it('is unknown on the web, so the web plays monaural', async () => {
    expect(await detectHeadphones()).toEqual({ status: 'unknown' })
  })
})
