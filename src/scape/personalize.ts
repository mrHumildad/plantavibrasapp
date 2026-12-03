/**
 * Questions v2 → concrete sound, trip and visual settings.
 *
 * The check-in factors still place the person on the map (scoring.ts) and
 * `scapeFromPoint` still builds each scape from that point. Then
 * `personalize` writes the answers' direct overrides into scape A (where you
 * are) or B (where you go), and everything ends in `validateScape`, so every
 * value stays inside its spec. Nothing here touches gain, the limiter, the
 * beat limits or the binaural gate. Pure and deterministic.
 */

import {
  breathRate,
  type CheckInAnswers,
  type CheckInResult,
  type DestinationId,
  type Landscape,
  type Noise,
  WEATHER_TABLE,
} from '../checkin/scoring'
import { heavyScreen, isPractitioner, type Profile, type SleepSound } from '../checkin/profile'
import { PACER_MAX_START_BPM } from '../breath/pacer'
import { seedFrom } from './random'
import type { Pattern } from './patterns'
import type { ScaleName } from './scales'
import {
  DESTINATION_TENSION,
  scapeFromPoint,
  validateScape,
  type Feeds,
  type PadParams,
  type RainParams,
  type Scape,
} from './scape'

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/* ── Scape A: inner weather ─────────────────────────────────────────────── */

/** Inner weather replaces the mock feeds for scape A. */
export function weatherFeeds(answers: Pick<CheckInAnswers, 'weather'>, tension: number): Feeds {
  const w = WEATHER_TABLE[answers.weather]
  return { tension: clamp(tension, -1, 1), rain: w.rain, wind: w.wind, daylight: w.daylight }
}

/** Pad voices in A for each open-loops answer (B's count comes from the destination). */
export const LOOP_VOICES: Record<number, number> = { 0: 2, 1: 3, 3: 5, 7: 8, 15: 12 }

/** Minimum rain level, to mask the room. Never gain: only the rain's own level. */
export const NOISE_RAIN_FLOOR: Record<Noise, number> = { silent: 0, murmur: 0.08, street: 0.15, loud: 0.25 }

/* ── Scape B: landscape ─────────────────────────────────────────────────── */

export interface LandscapePreset {
  /** Weather feeds for B before the overrides (wind and daylight shape the pad). */
  feeds: Omit<Feeds, 'tension'>
  rain: Partial<RainParams>
  pad: Partial<PadParams> & { scale: ScaleName; pattern?: Pattern }
  /** Highest pad brightness, Hz. */
  maxBrightnessHz?: number
  /** Colour tokens for B's planets, low notes → high notes. */
  palette: [string, string]
  /** Still points of light instead of falling rain. */
  stars?: boolean
}

export const LANDSCAPE_PRESETS: Record<Landscape, LandscapePreset> = {
  forest: {
    feeds: { rain: 0.35, wind: 0.3, daylight: 0.7 },
    rain: { level: 0.35, bandHz: 1800, q: 3, flow: 0.3 },
    pad: { scale: 'pentatonicmajor', rootMidi: 48 },
    palette: ['--lime', '--olive'],
  },
  sea: {
    feeds: { rain: 0.45, wind: 0.8, daylight: 0.7 },
    rain: { level: 0.45, bandHz: 450, q: 1.2, flow: 0.8 },
    pad: { scale: 'major6', spread: 0.95 },
    palette: ['--teal', '--lavender'],
  },
  mountain: {
    feeds: { rain: 0, wind: 0.7, daylight: 0.8 },
    rain: { level: 0 },
    pad: { scale: 'fourths', octaves: 3, rootMidi: 43 },
    palette: ['--graphite', '--ink'],
  },
  desert: {
    feeds: { rain: 0, wind: 0.4, daylight: 1 },
    rain: { level: 0 },
    pad: { scale: 'hexatonic' },
    palette: ['--gold', '--crimson'],
  },
  nightsky: {
    feeds: { rain: 0, wind: 0.05, daylight: 0 },
    rain: { level: 0 },
    pad: { scale: 'fifth', pattern: 'drone' },
    maxBrightnessHz: 1200,
    palette: ['--ground', '--ink'],
    stars: true,
  },
  citydawn: {
    feeds: { rain: 0.2, wind: 0.3, daylight: 0.5 },
    rain: { level: 0.2, bandHz: 1000, q: 2, flow: 0.4 },
    pad: { scale: 'sus2' },
    palette: ['--graphite', '--lime'],
  },
}

/** Target breathing rate (breaths a minute) on arrival at each destination. */
export const DESTINATION_BREATH_BPM: Record<DestinationId, number> = {
  sleep: 5,
  calm: 6,
  focus: 6,
  energy: 9,
  connect: 6,
}

/* ── Whole trip: "What would you fall asleep to?" ───────────────────────── */

export function applySleepSound(s: Scape, sound: SleepSound | undefined): Scape {
  const pad = { ...s.pad }
  const rain = { ...s.rain }
  switch (sound) {
    case 'silence':
      pad.level = 0.35
      rain.level *= 0.5
      break
    case 'rain':
      rain.level *= 1.3
      break
    case 'sea':
      rain.bandHz = 450
      rain.flow = 0.8
      break
    case 'fan':
      rain.flow = 0
      rain.q = 0.6
      break
    case 'melody':
      pad.level = 0.75
      pad.pattern = 'walk'
      break
    default:
      break
  }
  return { pad, rain }
}

/** Note length that matches one breath, 3–20 s. */
export const noteSecondsForBpm = (bpm: number) => clamp(60 / Math.max(1, bpm), 3, 20)

/* ── personalize ────────────────────────────────────────────────────────── */

export interface PersonalContext {
  answers: CheckInAnswers
  profile: Profile | null
  /** B uses live weather: keep its rain from the feeds, not the preset. */
  liveWeather?: boolean
}

export function personalize(scape: Scape, ctx: PersonalContext, side: 'A' | 'B'): Scape {
  const { answers, profile } = ctx
  let pad = { ...scape.pad }
  let rain = { ...scape.rain }

  if (side === 'A') {
    if (answers.weather === 'fog') {
      pad.detuneCents = 1
      pad.brightnessHz *= 0.7
    }
    // Tight spots: a quicker attack and a higher, faster rain.
    const knots = Math.min(4, answers.tight.length)
    pad.attack *= 1 - 0.12 * knots
    rain.bandHz *= 1 + 0.15 * knots
    // Open loops: the clutter you bring in.
    pad.voices = LOOP_VOICES[answers.openLoops] ?? pad.voices
    // A breath: each pad note lasts one of the person's own breaths.
    const rate = breathRate(answers)
    if (rate) pad.noteSeconds = noteSecondsForBpm(rate)
  } else {
    const preset = LANDSCAPE_PRESETS[answers.landscape]
    pad = { ...pad, ...preset.pad }
    if (!ctx.liveWeather) rain = { ...rain, ...preset.rain }
    if (breathRate(answers)) pad.noteSeconds = noteSecondsForBpm(DESTINATION_BREATH_BPM[answers.destination])
  }

  ;({ pad, rain } = applySleepSound({ pad, rain }, profile?.fallAsleepTo))

  if (side === 'B') {
    const max = LANDSCAPE_PRESETS[answers.landscape].maxBrightnessHz
    if (max !== undefined) pad.brightnessHz = Math.min(pad.brightnessHz, max)
  }
  rain.level = Math.max(rain.level, NOISE_RAIN_FLOOR[answers.noise])

  return validateScape({ pad, rain })
}

/** Feeds for B: the landscape's weather, or live weather when the person shared it. */
export function destinationFeeds(result: CheckInResult, live: Feeds | null): Feeds {
  const base = live ?? { ...LANDSCAPE_PRESETS[result.answers.landscape].feeds, tension: 0 }
  return { ...base, tension: DESTINATION_TENSION[result.destination.id] }
}

/**
 * Both scapes for a check-in. A comes from the inner weather; B from the
 * landscape preset. When `liveB` is given (the person shared their place),
 * its real weather replaces the preset's feeds and rain, until each landscape
 * links to a real Place.
 */
export function buildScapes(
  result: CheckInResult,
  profile: Profile | null,
  liveB: Feeds | null = null,
): { a: Scape; b: Scape; feedsA: Feeds; feedsB: Feeds } {
  const feedsA = weatherFeeds(result.answers, result.factors.ta)
  const feedsB = destinationFeeds(result, liveB)
  const a = personalize(scapeFromPoint(result.start, feedsA), { answers: result.answers, profile }, 'A')
  const b = personalize(
    scapeFromPoint(result.destination.point, feedsB),
    { answers: result.answers, profile, liveWeather: liveB !== null },
    'B',
  )
  return { a, b, feedsA, feedsB }
}

/* ── Trip plan, pacer and visuals ───────────────────────────────────────── */

export const CAFFEINE_EXTRA_MEET = 0.1
export const PRACTITIONER_ARRIVE = 0.3

export interface TripOptions {
  extraMeet: number
  arriveFraction?: number
  gentle: boolean
}

/** Three or more cups before Sleep or Calm: a longer meet and the gentle curve. */
export function tripOptions(result: CheckInResult, profile: Profile | null): TripOptions {
  const wired = (result.answers.caffeine ?? 0) >= 3 && (result.destination.id === 'sleep' || result.destination.id === 'calm')
  return {
    extraMeet: wired ? CAFFEINE_EXTRA_MEET : 0,
    arriveFraction: isPractitioner(profile) ? PRACTITIONER_ARRIVE : undefined,
    gentle: wired,
  }
}

/**
 * Where the pacer (and the trip vignette that breathes with it) starts: the
 * person's tapped or counted rate, no faster than 16 a minute; else null
 * (the default 12).
 */
export function pacerStartFromAnswers(answers: CheckInAnswers): number | null {
  const rate = breathRate(answers)
  return rate ? Math.min(PACER_MAX_START_BPM, rate) : null
}

export interface VisualOptions {
  /** Random seed for the visuals: plants at home when given. */
  seed: number
  /** Highest aura glow, 0…1. */
  glowCap: number
  /** New planets per second at most (never above 3). */
  maxEventsPerSecond: number
  /** Colour tokens for B's planets. */
  palette: [string, string]
  stars: boolean
}

export function visualOptions(result: CheckInResult, profile: Profile | null): VisualOptions {
  const preset = LANDSCAPE_PRESETS[result.answers.landscape]
  return {
    seed: profile?.plants !== undefined ? seedFrom(`plants:${profile.plants}`) : seedFrom(result.completedAt),
    glowCap: heavyScreen(profile) ? 0.5 : 1,
    maxEventsPerSecond: isPractitioner(profile) ? 1 : 3,
    palette: preset.palette,
    stars: Boolean(preset.stars),
  }
}

/** Chest or belly tight: the phone on the chest may help. */
export const suggestsChest = (answers: Pick<CheckInAnswers, 'tight'>) =>
  answers.tight.includes('chest') || answers.tight.includes('belly')

/** Under 6 hours of sleep: Sleep or Calm may suit. */
export const suggestsRest = (answers: Pick<CheckInAnswers, 'sleepHours'>) => answers.sleepHours < 6
