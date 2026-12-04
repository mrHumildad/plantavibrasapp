import { describe, expect, it } from 'vitest'
import { loadProfile, PROFILE_KEY, saveProfile, type Profile } from '../checkin/profile'
import { LANDSCAPES, scoreCheckIn, type CheckInAnswers } from '../checkin/scoring'
import { createPacerPlan } from '../breath/pacer'
import { createTripPlan } from '../trip/tripPlan'
import {
  buildScapes,
  DESTINATION_BREATH_BPM,
  LANDSCAPE_PRESETS,
  NOISE_RAIN_FLOOR,
  pacerStartFromAnswers,
  personalize,
  suggestsChest,
  suggestsRest,
  tripOptions,
  visualOptions,
  weatherFeeds,
} from './personalize'
import { PAD_SPECS, RAIN_SPECS, scapeFromPoint, type Scape } from './scape'
import { valueAt } from '../wiring/apply'
import { WIRING } from '../wiring/tuners'

const base: CheckInAnswers = {
  weather: 'drizzle',
  tight: [],
  sleepHours: 7,
  openLoops: 3,
  destination: 'calm',
  landscape: 'forest',
  minutes: 10,
  listening: 'headphones',
  noise: 'silent',
}
const at = new Date('2026-12-03T09:00:00.000Z')
const score = (a: Partial<CheckInAnswers> = {}) => scoreCheckIn({ ...base, ...a }, at)
/** The rules in personalize.ts on their own, without the tuner table. */
const bare = (r: ReturnType<typeof score>, p: Profile | null, live: Parameters<typeof buildScapes>[2] = null) => buildScapes(r, p, live, {})

function inSpec(s: Scape) {
  for (const spec of PAD_SPECS) {
    const v = s.pad[spec.key] as number
    expect(v).toBeGreaterThanOrEqual(spec.min)
    expect(v).toBeLessThanOrEqual(spec.max)
  }
  for (const spec of RAIN_SPECS) {
    expect(s.rain[spec.key]).toBeGreaterThanOrEqual(spec.min)
    expect(s.rain[spec.key]).toBeLessThanOrEqual(spec.max)
  }
}

describe('scape A from the inner weather', () => {
  it('uses the weather table instead of mock feeds', () => {
    expect(weatherFeeds({ weather: 'storm' }, 0.5)).toEqual({ tension: 0.5, rain: 0.9, wind: 0.9, daylight: 0.3 })
    const storm = bare(score({ weather: 'storm' }), null).a
    const clear = bare(score({ weather: 'clear' }), null).a
    expect(storm.rain.level).toBeGreaterThan(clear.rain.level)
    expect(storm.pad.spread).toBeGreaterThan(clear.pad.spread)
  })

  it('fog: 1 cent detune and a darker pad', () => {
    const r = score({ weather: 'fog' })
    const plain = scapeFromPoint(r.start, weatherFeeds(r.answers, r.factors.ta))
    const a = bare(r, null).a
    expect(a.pad.detuneCents).toBe(1)
    expect(a.pad.brightnessHz).toBeCloseTo(Math.max(300, plain.pad.brightnessHz * 0.7))
  })

  it('open loops set the voices of A as the tuner table says, every step 0 … 15', () => {
    const move = WIRING.openLoops?.find((m) => m.knob === 'A.pad.voices')
    if (!move?.set) return
    for (let loops = 0; loops <= 15; loops++) {
      const { a } = buildScapes(score({ openLoops: loops }), null)
      expect(a.pad.voices).toBe(Math.round(Math.min(12, Math.max(1, valueAt(move.set, loops) as number))))
    }
  })

  it('tight spots: shorter attack, higher rain band', () => {
    const r0 = score({ tight: [] })
    const ctx = (r: ReturnType<typeof score>) => ({ answers: r.answers, profile: null })
    const raw = scapeFromPoint(r0.start, weatherFeeds(r0.answers, 0))
    const loose = personalize(raw, ctx(r0), 'A')
    const tight = personalize(raw, ctx(score({ tight: ['jaw', 'chest', 'head'] })), 'A')
    expect(tight.pad.attack).toBeLessThan(loose.pad.attack)
    expect(tight.rain.bandHz).toBeGreaterThan(loose.rain.bandHz)
  })

  it('breath count sets A note length to one breath, B to the target breath', () => {
    const { a, b } = bare(score({ breaths30s: 8, destination: 'sleep' }), null)
    expect(a.pad.noteSeconds).toBeCloseTo(60 / 16)
    expect(b.pad.noteSeconds).toBeCloseTo(60 / DESTINATION_BREATH_BPM.sleep)
  })
})

describe('scape B from the landscape', () => {
  it('applies each preset and stays in spec', () => {
    for (const landscape of LANDSCAPES) {
      const { b } = bare(score({ landscape }), null)
      const preset = LANDSCAPE_PRESETS[landscape]
      expect(b.pad.scale).toBe(preset.pad.scale)
      if (preset.rain.level !== undefined) expect(b.rain.level).toBeCloseTo(preset.rain.level)
      if (preset.rain.bandHz !== undefined) expect(b.rain.bandHz).toBe(preset.rain.bandHz)
      inSpec(b)
    }
  })

  it('night sky: drone, no rain, brightness at most 1200 Hz', () => {
    const { b } = bare(score({ landscape: 'nightsky', destination: 'energy' }), null)
    expect(b.pad.pattern).toBe('drone')
    expect(b.rain.level).toBe(0)
    expect(b.pad.brightnessHz).toBeLessThanOrEqual(1200)
  })

  it('live weather replaces the preset rain but keeps the landscape pad', () => {
    const live = { tension: 0, rain: 1, wind: 1, daylight: 1 }
    const { b, feedsB } = bare(score({ landscape: 'desert' }), null, live)
    expect(b.pad.scale).toBe('hexatonic')
    expect(b.rain.level).toBeGreaterThan(0)
    expect(feedsB.tension).toBe(-1) // Calm releases tension
  })
})

describe('noise and the sleep sound', () => {
  it('noise raises the minimum rain level of both scapes, never above spec', () => {
    for (const noise of ['silent', 'murmur', 'street', 'loud'] as const) {
      const { a, b } = bare(score({ noise, weather: 'clear', landscape: 'mountain' }), null)
      expect(a.rain.level).toBeGreaterThanOrEqual(NOISE_RAIN_FLOOR[noise])
      expect(b.rain.level).toBeCloseTo(NOISE_RAIN_FLOOR[noise])
    }
  })

  it('applies the sleep sound to the whole trip', () => {
    const p = (fallAsleepTo: Profile['fallAsleepTo']): Profile => ({ fallAsleepTo })
    const r = score({ landscape: 'citydawn' })
    expect(bare(r, p('silence')).b.pad.level).toBe(0.35)
    expect(bare(r, p('melody')).a.pad.pattern).toBe('walk')
    expect(bare(r, p('melody')).b.pad.level).toBe(0.75)
    expect(bare(r, p('fan')).b.rain).toMatchObject({ flow: 0, q: 0.6 })
    expect(bare(r, p('sea')).a.rain).toMatchObject({ bandHz: 450, flow: 0.8 })
    expect(bare(r, p('rain')).b.rain.level).toBeCloseTo(0.2 * 1.3)
  })
})

describe('trip, pacer and visuals', () => {
  it('lots of caffeine before Sleep or Calm: longer meet and the gentle curve', () => {
    const o = tripOptions(score({ caffeine: 3, destination: 'sleep' }), null)
    expect(o).toMatchObject({ extraMeet: 0.1, gentle: true })
    expect(tripOptions(score({ caffeine: 3, destination: 'energy' }), null)).toMatchObject({ extraMeet: 0, gentle: false })
    const r = score({ openLoops: 3 })
    const plan = createTripPlan({ start: r.start, destination: r.destination.point, minutes: 10, control: 0, ...o })
    expect(plan.meetSeconds).toBeCloseTo(600 * 0.3)
    expect(plan.gentle).toBe(true)
  })

  it('profile tuners reach the trip and the look through the tuner table, within safe ranges', () => {
    const r = score()
    for (const practicesPerYear of [0, 12, 52, 365]) {
      const p: Profile = { practicesPerYear, screenHours: practicesPerYear % 11 }
      const plan = createTripPlan({ start: r.start, destination: r.destination.point, minutes: 10, control: 0, ...tripOptions(r, p) })
      expect(plan.meetSeconds + plan.glideSeconds + plan.arriveSeconds).toBeCloseTo(600)
      const look = visualOptions(r, p)
      expect(look.maxEventsPerSecond).toBeLessThanOrEqual(3)
      expect(look.glowCap).toBeGreaterThanOrEqual(0.1)
      expect(look.glowCap).toBeLessThanOrEqual(1)
    }
    // Without a profile, nothing from the profile tuners applies.
    expect(visualOptions(r, null)).toMatchObject({ glowCap: 1, maxEventsPerSecond: 3 })
    expect(tripOptions(r, null).arriveFraction).toBeCloseTo(0.2)
  })

  it('plants seed the visuals', () => {
    const r = score()
    expect(visualOptions(r, { plants: 7 }).seed).toBe(visualOptions(score({ weather: 'storm' }), { plants: 7 }).seed)
    expect(visualOptions(r, { plants: 7 }).seed).not.toBe(visualOptions(r, { plants: 8 }).seed)
    expect(visualOptions(score({ landscape: 'nightsky' }), null).stars).toBe(true)
  })

  it('pacer glides toward the destination rate and never speeds up', () => {
    const r = score({ minutes: 40 })
    const route = createTripPlan({ start: r.start, destination: r.destination.point, minutes: 40, control: 0 })
    expect(createPacerPlan(route, 12, DESTINATION_BREATH_BPM.sleep).targetBpm).toBe(5)
    const energy = createPacerPlan(route, 7, DESTINATION_BREATH_BPM.energy)
    expect(energy.startBpm).toBe(9)
    expect(energy.targetBpm).toBe(9)
  })

  it('suggests rest after a short night and the chest when chest or belly is tight', () => {
    expect(suggestsRest({ sleepHours: 5 })).toBe(true)
    expect(suggestsRest({ sleepHours: 6 })).toBe(false)
    expect(suggestsChest({ tight: ['belly'] })).toBe(true)
    expect(suggestsChest({ tight: ['jaw'] })).toBe(false)
  })
})

describe('profile storage', () => {
  function memoryStore() {
    const data = new Map<string, string>()
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    }
  }

  it('is null until asked, then round-trips valid fields only', () => {
    const store = memoryStore()
    expect(loadProfile(store)).toBeNull()
    saveProfile({ practicesPerYear: 365, fallAsleepTo: 'sea', screenHours: 8, plants: 12 }, store)
    expect(loadProfile(store)).toEqual({ practicesPerYear: 365, fallAsleepTo: 'sea', screenHours: 8, plants: 12 })
    store.setItem(PROFILE_KEY, JSON.stringify({ version: 1, profile: { practicesPerYear: 366, fallAsleepTo: 'tv', plants: -1 } }))
    expect(loadProfile(store)).toEqual({})
  })
})

describe('tapped breath', () => {
  it('sets A\'s note to one breath and B\'s to the destination\'s', () => {
    const { a, b } = bare(score({ breathTapBpm: 10, destination: 'calm' }), null)
    expect(a.pad.noteSeconds).toBeCloseTo(6)
    expect(b.pad.noteSeconds).toBeCloseTo(60 / DESTINATION_BREATH_BPM.calm)
  })

  it('starts the pacer (and the vignette) at the tapped rate, no faster than 16', () => {
    expect(pacerStartFromAnswers({ ...base, breathTapBpm: 9.5 })).toBe(9.5)
    expect(pacerStartFromAnswers({ ...base, breathTapBpm: 24 })).toBe(16)
    expect(pacerStartFromAnswers(base)).toBeNull()
  })

  it('prefers the tap over an old 30 s count', () => {
    expect(pacerStartFromAnswers({ ...base, breathTapBpm: 9, breaths30s: 7 })).toBe(9)
    expect(pacerStartFromAnswers({ ...base, breaths30s: 7 })).toBe(14)
  })
})
