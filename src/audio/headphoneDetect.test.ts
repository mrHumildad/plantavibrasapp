import { describe, expect, it } from 'vitest'
import { detectHeadphones, detectionFrom, mustStopBinaural, skipCheck } from './headphoneDetect'

describe('native headphone detection', () => {
  it('reads the native answer, and anything odd as unknown', () => {
    expect(detectionFrom({ connected: true, kind: 'wired' })).toEqual({ status: 'connected', kind: 'wired' })
    expect(detectionFrom({ connected: true, kind: 'bluetooth' })).toEqual({ status: 'connected', kind: 'bluetooth' })
    expect(detectionFrom({ connected: false, kind: 'none' })).toEqual({ status: 'none' })
    expect(detectionFrom({ connected: true, kind: 'hdmi' })).toEqual({ status: 'unknown' })
    expect(detectionFrom(null)).toEqual({ status: 'unknown' })
  })

  it('skips the left/right check only for binaural with headphones detected', () => {
    expect(skipCheck({ status: 'connected', kind: 'usb' }, false)).toBe(true)
    expect(skipCheck({ status: 'connected', kind: 'usb' }, true)).toBe(false)
    expect(skipCheck({ status: 'none' }, false)).toBe(false)
    expect(skipCheck({ status: 'unknown' }, false)).toBe(false)
  })

  it('stops binaural when the headphones go away, and nothing else', () => {
    expect(mustStopBinaural('binaural', { status: 'none' })).toBe(true)
    expect(mustStopBinaural('binaural', { status: 'unknown' })).toBe(false)
    expect(mustStopBinaural('monaural', { status: 'none' })).toBe(false)
    expect(mustStopBinaural(null, { status: 'none' })).toBe(false)
  })

  it('is unknown on the web, so the check runs as before', async () => {
    expect(await detectHeadphones()).toEqual({ status: 'unknown' })
  })
})
