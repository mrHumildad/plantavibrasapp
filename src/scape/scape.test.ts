import { describe, expect, it } from 'vitest'
import { nextNoteIndex } from './patterns'
import { mulberry32, seedFrom } from './random'
import { midiName, midiToHz, scaleNotes } from './scales'
import {
  blendScape,
  crossfade,
  mockFeeds,
  PAD_SPECS,
  RAIN_SPECS,
  scaleFor,
  scapeFromPoint,
  validateScape,
  type Feeds,
} from './scape'

const feeds: Feeds = { tension: 0, rain: 0.3, wind: 0.3, daylight: 0.5 }
const tense = { valence: -0.25, arousal: 0.375 }
const calm = { valence: 0.5, arousal: -0.5 }

describe('scales', () => {
  it('builds ascending notes across octaves without duplicates', () => {
    expect(scaleNotes('pentatonicmajor', 48, 2)).toEqual([48, 50, 52, 55, 57, 60, 62, 64, 67, 69])
  })
  it('converts MIDI to Hz and names', () => {
    expect(midiToHz(69)).toBe(440)
    expect(midiName(48)).toBe('C3')
  })
})

describe('random', () => {
  it('is reproducible from a seed', () => {
    const a = mulberry32(seedFrom('trip'))
    const b = mulberry32(seedFrom('trip'))
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })
})

describe('patterns', () => {
  const rng = mulberry32(1)
  it('walk stays inside the scale', () => {
    let state = { index: -1, step: 0 }
    for (let i = 0; i < 200; i++) {
      const index = nextNoteIndex('walk', 7, 1, 4, state, rng)
      expect(index).toBeGreaterThanOrEqual(0)
      expect(index).toBeLessThan(7)
      if (state.index >= 0) expect(Math.abs(index - state.index)).toBeLessThanOrEqual(2)
      state = { index, step: state.step + 1 }
    }
  })
  it('arp goes up then down', () => {
    const seq = [0, 1, 2, 3, 4, 5].map((step) => nextNoteIndex('arp', 4, 0, 1, { index: 0, step }, rng))
    expect(seq).toEqual([0, 1, 2, 3, 2, 1])
  })
  it('drone gives each voice a fixed note', () => {
    const first = nextNoteIndex('drone', 10, 2, 5, { index: -1, step: 0 }, rng)
    const later = nextNoteIndex('drone', 10, 2, 5, { index: first, step: 9 }, rng)
    expect(later).toBe(first)
  })
})

describe('scapeFromPoint', () => {
  it('follows the Fusion plan scale rule', () => {
    expect(scaleFor({ valence: -0.6, arousal: 0.4 })).toBe('flamenco')
    expect(scaleFor({ valence: 0, arousal: 0.1 })).toBe('sus2')
    expect(scaleFor({ valence: 0.6, arousal: 0.4 })).toBe('pentatonicmajor')
  })

  it('makes high arousal busier and faster than low arousal', () => {
    const hi = scapeFromPoint({ valence: 0, arousal: 0.9 }, feeds)
    const lo = scapeFromPoint({ valence: 0, arousal: -0.9 }, feeds)
    expect(hi.pad.voices).toBeGreaterThan(lo.pad.voices)
    expect(hi.pad.noteSeconds).toBeLessThan(lo.pad.noteSeconds)
  })

  it('gives tension more rain in a lower band', () => {
    const t = scapeFromPoint(tense, { ...feeds, tension: 1 })
    const r = scapeFromPoint(tense, { ...feeds, tension: -1 })
    expect(t.rain.level).toBeGreaterThan(r.rain.level)
    expect(t.rain.bandHz).toBeLessThan(r.rain.bandHz)
  })

  it('always returns values inside the specs', () => {
    for (const p of [tense, calm, { valence: 1, arousal: 1 }, { valence: -1, arousal: -1 }]) {
      for (const f of [feeds, { tension: 1, rain: 1, wind: 1, daylight: 1 }, { tension: -1, rain: 0, wind: 0, daylight: 0 }]) {
        const s = scapeFromPoint(p, f)
        for (const spec of PAD_SPECS) {
          const value = s.pad[spec.key] as number
          expect(value).toBeGreaterThanOrEqual(spec.min)
          expect(value).toBeLessThanOrEqual(spec.max)
        }
        for (const spec of RAIN_SPECS) {
          expect(s.rain[spec.key]).toBeGreaterThanOrEqual(spec.min)
          expect(s.rain[spec.key]).toBeLessThanOrEqual(spec.max)
        }
      }
    }
  })
})

describe('validateScape', () => {
  it('clamps and repairs bad values', () => {
    const s = scapeFromPoint(calm, feeds)
    const bad = validateScape({
      pad: { ...s.pad, voices: 99, noteSeconds: Number.NaN, scale: 'nope' as never },
      rain: { ...s.rain, q: -5 },
    })
    expect(bad.pad.voices).toBe(12)
    expect(bad.pad.noteSeconds).toBe(1)
    expect(bad.pad.scale).toBe('pentatonicmajor')
    expect(bad.rain.q).toBe(0.5)
  })
})

describe('blend and cross-fade', () => {
  const a = scapeFromPoint(tense, { ...feeds, tension: 1 })
  const b = scapeFromPoint(calm, { ...feeds, tension: -1 })

  it('is A at 0 and B at 1', () => {
    expect(blendScape(a, b, 0)).toEqual(a)
    expect(blendScape(a, b, 1)).toEqual(b)
  })

  it('keeps equal power across the cross-fade', () => {
    for (const k of [0, 0.25, 0.5, 0.75, 1]) {
      const g = crossfade(k)
      expect(g.a * g.a + g.b * g.b).toBeCloseTo(1)
    }
  })
})

describe('mockFeeds', () => {
  it('is dark at midnight and bright at noon', () => {
    expect(mockFeeds(0, new Date(2026, 11, 2, 0, 0)).daylight).toBe(0)
    expect(mockFeeds(0, new Date(2026, 11, 2, 12, 0)).daylight).toBeCloseTo(1)
  })
})
