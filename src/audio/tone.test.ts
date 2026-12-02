import { describe, expect, it } from 'vitest'
import { clampTone, effectiveBeatHz, effectiveCarrierHz, toneForPoint } from './tone'

describe('toneForPoint', () => {
  it('maps the corners to the range ends', () => {
    expect(toneForPoint({ valence: -1, arousal: -1 })).toEqual({ carrierHz: 80, beatHz: 1 })
    expect(toneForPoint({ valence: 1, arousal: 1 })).toEqual({ carrierHz: 500, beatHz: 30 })
  })

  it('maps the centre to the middle', () => {
    expect(toneForPoint({ valence: 0, arousal: 0 })).toEqual({ carrierHz: 290, beatHz: 15.5 })
  })

  it('clamps points outside the map', () => {
    expect(toneForPoint({ valence: 5, arousal: -9 })).toEqual({ carrierHz: 500, beatHz: 1 })
  })
})

describe('clampTone', () => {
  it('keeps the tone inside the engine ranges', () => {
    expect(clampTone({ carrierHz: 10, beatHz: 99 })).toEqual({ carrierHz: 80, beatHz: 30 })
  })
})

describe('effectiveBeatHz (AS-9)', () => {
  it('lifts monaural modulation below 2 Hz to 2 Hz by default', () => {
    expect(effectiveBeatHz('monaural', 1)).toBe(2)
    expect(effectiveBeatHz('monaural', 1.5)).toBe(2)
    expect(effectiveBeatHz('monaural', 6)).toBe(6)
  })

  it('allows slow modulation only with the opt-in', () => {
    expect(effectiveBeatHz('monaural', 1, true)).toBe(1)
  })

  it('leaves binaural beats alone inside the range', () => {
    expect(effectiveBeatHz('binaural', 1)).toBe(1)
    expect(effectiveBeatHz('binaural', 40)).toBe(30)
  })
})

describe('effectiveCarrierHz', () => {
  it('raises the speaker carrier one octave', () => {
    expect(effectiveCarrierHz('monaural', 200)).toBe(400)
    expect(effectiveCarrierHz('monaural', 500)).toBe(1000)
  })

  it('keeps the binaural carrier as mapped', () => {
    expect(effectiveCarrierHz('binaural', 200)).toBe(200)
  })
})
