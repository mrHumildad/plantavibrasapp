import { describe, expect, it } from 'vitest'
import { INNER_WEATHERS, LANDSCAPES, scoreCheckIn, SKIP_DEFAULTS } from '../../src/checkin/scoring'
import { CODE_LENGTH, decodeShowerCode, encodeShowerCode, formatCode, midpoint, normalizeCode } from './showerCode'
import { clampShowerSeconds, formatShowerTime, mapSeed, SHOWER_MAX_SECONDS, SHOWER_MIN_SECONDS, SHOWER_SECONDS, showerPlan, showerSeedOf } from './showerTrip'

describe('shower code', () => {
  it('round-trips every point, weather, landscape and seed', () => {
    for (let v = -10; v <= 10; v++) {
      for (let a = -10; a <= 10; a += 5) {
        const s = {
          point: { valence: v / 10, arousal: a / 10 },
          weather: INNER_WEATHERS[(v + 10) % INNER_WEATHERS.length],
          landscape: LANDSCAPES[(a + 10) % LANDSCAPES.length],
          seed: ((v + 10) * 97 + a * 13 + 500) % 1024,
        }
        const code = encodeShowerCode(s)
        expect(code).toHaveLength(CODE_LENGTH)
        expect(decodeShowerCode(code)).toEqual(s)
      }
    }
  })

  it('snaps the point to the 0.1 grid and clamps it to the map', () => {
    const d = decodeShowerCode(encodeShowerCode({ point: { valence: 0.34, arousal: -1.7 }, weather: 'fog', landscape: 'sea', seed: 3 }))
    expect(d?.point).toEqual({ valence: 0.3, arousal: -1 })
  })

  it('reads dashes, spaces, lower case and look-alike letters', () => {
    const code = encodeShowerCode({ point: { valence: 0, arousal: 0 }, weather: 'clear', landscape: 'forest', seed: 1 })
    const typed = formatCode(code).toLowerCase().replace(/0/g, 'o').replace(/1/g, 'l')
    expect(normalizeCode(typed)).toBe(code)
    expect(decodeShowerCode(` ${typed} `)).not.toBeNull()
  })

  it('rejects short codes and most mistyped letters', () => {
    const code = encodeShowerCode({ point: { valence: 0.5, arousal: -0.5 }, weather: 'starry', landscape: 'nightsky', seed: 777 })
    expect(decodeShowerCode(code.slice(0, 5))).toBeNull()
    expect(decodeShowerCode('UUUUUU')).toBeNull()
    let caught = 0
    let tried = 0
    for (let i = 0; i < CODE_LENGTH; i++) {
      for (const ch of '0123456789ABCDEFGHJKMNPQRSTVWXYZ') {
        if (ch === code[i]) continue
        tried++
        if (decodeShowerCode(code.slice(0, i) + ch + code.slice(i + 1)) === null) caught++
      }
    }
    expect(caught / tried).toBeGreaterThan(0.9)
  })

  it('takes the point halfway from start to goal', () => {
    const m = midpoint({ valence: -0.6, arousal: 0.8 }, { valence: 0.2, arousal: -0.4 })
    expect(m.valence).toBeCloseTo(-0.2)
    expect(m.arousal).toBeCloseTo(0.2)
  })
})

describe('shower from a test', () => {
  const test = scoreCheckIn({ ...SKIP_DEFAULTS, weather: 'storm', landscape: 'mountain', destination: 'sleep' }, new Date('2026-12-04T20:00:00Z'))

  it('carries the middle of the test route and its weather and landscape', () => {
    const s = showerSeedOf(test)
    expect(s.point).toEqual(midpoint(test.start, test.destination.point))
    expect(s.weather).toBe('storm')
    expect(s.landscape).toBe(test.answers.landscape)
  })

  it('rebuilds a one-minute, speaker-only stay at the coded point', () => {
    const s = decodeShowerCode(encodeShowerCode(showerSeedOf(test)))!
    const { plan, result } = showerPlan(s)
    expect(plan.minutes * 60).toBe(SHOWER_SECONDS)
    expect(plan.speakerOnly).toBe(true)
    expect(result.answers.listening).toBe('speaker')
    expect(plan.route?.start).toEqual(s.point)
    expect(plan.route?.destination).toEqual(s.point)
    expect(plan.scapes?.a).toBeDefined()
    expect(plan.scapes?.b).toBeDefined()
  })

  it('takes a length in 10-second steps, kept inside its bounds', () => {
    const s = showerSeedOf(test)
    expect(showerPlan(s, 70).plan.minutes * 60).toBeCloseTo(70)
    expect(showerPlan(s, 70).plan.route?.durationSeconds).toBeCloseTo(70)
    expect(clampShowerSeconds(64)).toBe(60)
    expect(clampShowerSeconds(0)).toBe(SHOWER_MIN_SECONDS)
    expect(clampShowerSeconds(99999)).toBe(SHOWER_MAX_SECONDS)
    expect(SHOWER_MIN_SECONDS).toBeGreaterThan(20)
    expect(formatShowerTime(70)).toBe('1:10')
    expect(formatShowerTime(50)).toBe('0:50')
  })

  it('builds a shower from a point tapped on the map, the same for the same tap', () => {
    const p = { valence: -0.42, arousal: 0.67 }
    expect(mapSeed(p).point).toEqual(p)
    expect(mapSeed(p)).toEqual(mapSeed({ ...p }))
    expect(showerPlan(mapSeed(p)).plan.route?.start).toEqual(p)
  })

  it('gives the same sound for the same code', () => {
    const s = showerSeedOf(test)
    expect(showerPlan(s).plan).toEqual(showerPlan(s).plan)
  })
})
