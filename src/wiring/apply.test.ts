import { describe, expect, it } from 'vitest'
import { scoreCheckIn, SKIP_DEFAULTS } from '../checkin/scoring'
import { scapeFromPoint } from '../scape/scape'
import { answerOf, checkPicture, checkWiring, pictureFromScape, valueAt, wireLook, wireScapes, wireTrip, type Picture, type Wiring } from './apply'
import { PICTURE } from './picture'
import { VISUALS } from './visuals'
import { WIRING } from './tuners'

describe('the tuner table (src/wiring/tuners.ts)', () => {
  it('has no mistakes: known tuners and knobs, rising answers, values in range', () => {
    expect(checkWiring(WIRING)).toEqual([])
  })
})

describe('valueAt', () => {
  it('slides between number points and holds at the ends', () => {
    const pts = [[0, 2], [10, 12]] as const
    expect(valueAt(pts, -5)).toBe(2)
    expect(valueAt(pts, 0)).toBe(2)
    expect(valueAt(pts, 5)).toBe(7)
    expect(valueAt(pts, 10)).toBe(12)
    expect(valueAt(pts, 99)).toBe(12)
  })

  it('bends at a middle point', () => {
    expect(valueAt([[0, 3], [12, 2], [52, 1]], 6)).toBe(2.5)
    expect(valueAt([[0, 3], [12, 2], [52, 1]], 32)).toBe(1.5)
  })

  it('switches words and true/false at each point', () => {
    const pts = [[0, false], [5, true]] as const
    expect(valueAt(pts, 4)).toBe(false)
    expect(valueAt(pts, 5)).toBe(true)
    expect(valueAt([[0, 'walk'], [3, 'drone']], 2.9)).toBe('walk')
  })
})

describe('checkWiring', () => {
  it('explains each mistake in plain words', () => {
    const bad = {
      sleepHours: [
        { knob: 'A.pad.voices', set: [[0, 40]] },
        { knob: 'A.pad.pattern', set: [[0, 'jazz']] },
        { knob: 'look.stars', set: [[0, 1]] },
        { knob: 'A.pad.level', set: [[5, 0.2], [2, 0.4]] },
        { knob: 'A.pad.scale', times: [[0, 2]] },
        { knob: 'A.pad.colour', set: [[0, 1]] },
      ],
      mood: [],
    } as unknown as Wiring
    const problems = checkWiring(bad)
    expect(problems).toHaveLength(7)
    expect(problems.join('\n')).toMatch(/40 is outside 1 … 12/)
    expect(problems.join('\n')).toMatch(/"jazz" is not one of/)
    expect(problems.join('\n')).toMatch(/true or false/)
    expect(problems.join('\n')).toMatch(/answers must rise/)
    expect(problems.join('\n')).toMatch(/"times" only works on number knobs/)
    expect(problems.join('\n')).toMatch(/unknown knob/)
    expect(problems.join('\n')).toMatch(/"mood" is not a tuner/)
  })
})

describe('wiring', () => {
  const result = scoreCheckIn({ ...SKIP_DEFAULTS, openLoops: 15, dreamsWeek: 7 })
  const scapes = { a: scapeFromPoint(result.start, { tension: 0, rain: 0.3, wind: 0.3, daylight: 0.5 }), b: scapeFromPoint(result.destination.point, { tension: 0, rain: 0.3, wind: 0.3, daylight: 0.5 }) }
  const table: Wiring = {
    openLoops: [{ knob: 'A.pad.voices', set: [[0, 2], [15, 12]] }],
    dreamsWeek: [
      { knob: 'B.pad.brightnessHz', times: [[0, 1], [7, 0.5]] },
      { knob: 'B.pad.pattern', set: [[0, 'walk'], [5, 'drone']] },
    ],
    screenHours: [{ knob: 'look.glowCap', set: [[0, 1], [10, 0.5]] }],
    practicesPerYear: [{ knob: 'trip.arriveFraction', set: [[0, 0.2], [52, 0.3]] }],
    covidDoses: [{ knob: 'A.pad.level', set: [[0, 0.1]] }],
  }

  it('reads answers from the check-in and the profile; skipped means undefined', () => {
    expect(answerOf('openLoops', result.answers, null)).toBe(15)
    expect(answerOf('screenHours', result.answers, { screenHours: 4 })).toBe(4)
    expect(answerOf('covidDoses', result.answers, null)).toBeUndefined()
    expect(answerOf('screenHours', result.answers, null)).toBeUndefined()
  })

  it('sets and multiplies scape knobs, and leaves skipped tuners alone', () => {
    const { a, b } = wireScapes(scapes, result.answers, null, table)
    expect(a.pad.voices).toBe(12)
    expect(b.pad.brightnessHz).toBeCloseTo(Math.max(300, scapes.b.pad.brightnessHz * 0.5))
    expect(b.pad.pattern).toBe('drone')
    expect(a.pad.level).toBe(scapes.a.pad.level) // covidDoses skipped
    expect(scapes.a.pad.voices).not.toBe(12) // inputs untouched
  })

  it('wires the look and the trip, clamped to safe ranges', () => {
    expect(wireLook({ glowCap: 1, maxEventsPerSecond: 3, stars: false }, result.answers, { screenHours: 10 }, table).glowCap).toBe(0.5)
    expect(wireTrip({ extraMeet: 0, arriveFraction: 0.2 }, result.answers, { practicesPerYear: 52 }, table).arriveFraction).toBeCloseTo(0.3)
    const wild: Wiring = { openLoops: [{ knob: 'look.maxEventsPerSecond', set: [[0, 3]] }, { knob: 'look.maxEventsPerSecond', times: [[0, 10]] }] }
    expect(wireLook({ glowCap: 1, maxEventsPerSecond: 3, stars: false }, result.answers, null, wild).maxEventsPerSecond).toBe(3)
  })
})

describe('check-in knobs: start point and landscape', () => {
  const table: Wiring = {
    orgasmsWeek: [{ knob: 'start.arousal', plus: [[0, 0], [10, -0.4]] }],
    covidDoses: [{ knob: 'B.landscape', set: [[0, 'forest'], [5, 'citydawn']] }],
  }
  const plain = scoreCheckIn({ ...SKIP_DEFAULTS }, new Date(0), {})

  it('shifts the start and picks the landscape; skipped tuners change nothing', () => {
    const r = scoreCheckIn({ ...SKIP_DEFAULTS, orgasmsWeek: 10, covidDoses: 6 }, new Date(0), table)
    expect(r.start.arousal).toBeCloseTo(Math.max(-1, plain.start.arousal - 0.4))
    expect(r.start.valence).toBeCloseTo(plain.start.valence)
    expect(r.answers.landscape).toBe('citydawn')
    const skipped = scoreCheckIn({ ...SKIP_DEFAULTS }, new Date(0), table)
    expect(skipped.start).toEqual(plain.start)
    expect(skipped.answers.landscape).toBe('forest')
  })

  it('the real table: more orgasms, less activation; more doses, a less natural place', () => {
    const calm = scoreCheckIn({ ...SKIP_DEFAULTS, orgasmsWeek: 10 })
    const none = scoreCheckIn({ ...SKIP_DEFAULTS, orgasmsWeek: 0 })
    expect(calm.start.arousal).toBeLessThanOrEqual(none.start.arousal)
    expect(scoreCheckIn({ ...SKIP_DEFAULTS, covidDoses: 0 }).answers.landscape).toBe('forest')
    expect(scoreCheckIn({ ...SKIP_DEFAULTS, covidDoses: 6 }).answers.landscape).not.toBe('forest')
  })

  it('refuses start.* and B.landscape on profile tuners', () => {
    const bad = { screenHours: [{ knob: 'start.arousal', plus: [[0, -0.2]] }] } as unknown as Wiring
    expect(checkWiring(bad).join('\n')).toMatch(/only check-in tuners/)
  })
})

describe('the picture table (src/wiring/picture.ts)', () => {
  it('has no mistakes: every picture value, known sound values, rising points', () => {
    expect(checkPicture(PICTURE)).toEqual([])
  })

  it('explains mistakes in plain words', () => {
    const bad = { ...PICTURE, glow: [{ from: 'pad.colour', times: [[2, 1], [1, 2]] }], sparkle: [] } as unknown as Picture
    const msg = checkPicture(bad).join('\n')
    expect(msg).toMatch(/first line must be a "set"/)
    expect(msg).toMatch(/unknown sound value/)
    expect(msg).toMatch(/must rise/)
    expect(msg).toMatch(/"sparkle" is not a picture value/)
  })

  it('sets, multiplies and adds, then clamps to the safe range', () => {
    const s = scapeFromPoint({ valence: 0, arousal: 0 }, { tension: 0, rain: 0.3, wind: 0.3, daylight: 0.5 })
    const table = {
      ...PICTURE,
      lineSeconds: [{ from: 'pad.level', set: [[0, 4]] }, { from: 'pad.level', times: [[0, 2]] }, { from: 'pad.level', plus: [[0, 1]] }],
      ringWaveHz: [{ from: 'pad.level', set: [[0, 99]] }],
    } as Picture
    const v = pictureFromScape(s, table)
    expect(v.lineSeconds).toBe(9)
    expect(v.ringWaveHz).toBe(VISUALS.ringWaveHz.max)
    for (const key of Object.keys(VISUALS) as (keyof typeof VISUALS)[]) {
      expect(v[key]).toBeGreaterThanOrEqual(VISUALS[key].min)
      expect(v[key]).toBeLessThanOrEqual(VISUALS[key].max)
    }
  })

  it('slower notes slow the tunnel too', () => {
    const feeds = { tension: 0, rain: 0.3, wind: 0.3, daylight: 0.5 }
    const fast = pictureFromScape(scapeFromPoint({ valence: 0, arousal: 0.9 }, feeds), PICTURE)
    const slow = pictureFromScape(scapeFromPoint({ valence: 0, arousal: -0.9 }, feeds), PICTURE)
    expect(slow.particleSpeed).toBeLessThan(fast.particleSpeed)
    expect(slow.ringWaveHz).toBeLessThan(fast.ringWaveHz)
  })
})
