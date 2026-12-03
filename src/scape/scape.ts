/**
 * A "scape" is one complete lalluvia-style sound: a pad of slow voices
 * ("nubes", clouds) walking a scale, plus brown-noise rain through a band-pass.
 * The trip travels from scape A (where you are) to scape B (where you go).
 *
 * Every parameter is generated from the affect point plus FEEDS. Feeds are
 * mocked for now (weather, wind, daylight, tension); later they come from real
 * data (Open-Meteo, sensors, places) without changing this shape.
 */

import type { AffectPoint } from '../audio/tone'
import { PATTERNS, type Pattern } from './patterns'
import { SCALE_NAMES, type ScaleName } from './scales'

export type Wave = 'sine' | 'triangle'

export interface PadParams {
  /** Number of voices (lalluvia `numNubes`, 1–20 there). */
  voices: number
  /** lalluvia `aroma`. */
  scale: ScaleName
  pattern: Pattern
  /** Lowest note, MIDI (lalluvia `notaBase` = 36). */
  rootMidi: number
  /** Range in octaves (lalluvia `numeroDeOctavas` = 5). */
  octaves: number
  /** Seconds per note (lalluvia `duracion` 106 sixteenths ≈ 16 s at 100 bpm). */
  noteSeconds: number
  /** ADSR as fractions of the note (lalluvia d/4, d/3, 0.6, d/2). */
  attack: number
  decay: number
  sustain: number
  release: number
  wave: Wave
  /** Low-pass cutoff on the whole pad, Hz. */
  brightnessHz: number
  /** Fixed, deterministic detune spread across voices, cents (replaces random detune). */
  detuneCents: number
  /** Stereo spread of voices, 0 centre … 1 wide. */
  spread: number
  /** Pad level, 0…1 (before the master chain). */
  level: number
}

export interface RainParams {
  /** lalluvia `noiseLevel` 0.75; ours 0…0.8. */
  level: number
  /** Band-pass centre, Hz (lalluvia 850). */
  bandHz: number
  /** Band-pass resonance (lalluvia `res` 4). */
  q: number
  /** Slow wandering of the resonance (lalluvia `fluye`), 0…1. */
  flow: number
}

export interface Scape {
  pad: PadParams
  rain: RainParams
}

/** Mocked context data. All 0…1 except tension (−1…+1). */
export interface Feeds {
  /** Tension of the person (check-in `ta`) or of the destination. */
  tension: number
  /** Weather: rain intensity. */
  rain: number
  /** Weather: wind. */
  wind: number
  /** Sun: 0 night … 1 full day. */
  daylight: number
}

export interface ParamSpec {
  key: string
  label: string
  min: number
  max: number
  step: number
}

export const PAD_SPECS: (ParamSpec & { key: keyof PadParams })[] = [
  { key: 'voices', label: 'voices', min: 1, max: 12, step: 1 },
  { key: 'rootMidi', label: 'root (MIDI)', min: 36, max: 72, step: 1 },
  { key: 'octaves', label: 'octaves', min: 1, max: 4, step: 1 },
  { key: 'noteSeconds', label: 'note s', min: 1, max: 40, step: 0.5 },
  { key: 'attack', label: 'attack', min: 0.02, max: 0.6, step: 0.01 },
  { key: 'decay', label: 'decay', min: 0.02, max: 0.6, step: 0.01 },
  { key: 'sustain', label: 'sustain', min: 0, max: 1, step: 0.05 },
  { key: 'release', label: 'release', min: 0.05, max: 1, step: 0.05 },
  { key: 'brightnessHz', label: 'brightness Hz', min: 300, max: 6000, step: 50 },
  { key: 'detuneCents', label: 'detune ¢', min: 0, max: 15, step: 0.5 },
  { key: 'spread', label: 'spread', min: 0, max: 1, step: 0.05 },
  { key: 'level', label: 'level', min: 0, max: 1, step: 0.05 },
]

export const RAIN_SPECS: (ParamSpec & { key: keyof RainParams })[] = [
  { key: 'level', label: 'rain level', min: 0, max: 0.8, step: 0.02 },
  { key: 'bandHz', label: 'rain band Hz', min: 200, max: 3000, step: 10 },
  { key: 'q', label: 'rain Q', min: 0.5, max: 12, step: 0.1 },
  { key: 'flow', label: 'rain flow', min: 0, max: 1, step: 0.05 },
]

export const FEED_SPECS: (ParamSpec & { key: keyof Feeds })[] = [
  { key: 'rain', label: 'weather: rain', min: 0, max: 1, step: 0.05 },
  { key: 'wind', label: 'weather: wind', min: 0, max: 1, step: 0.05 },
  { key: 'daylight', label: 'daylight', min: 0, max: 1, step: 0.05 },
]

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v))
}
/** Exact at both ends (t = 0 → a, t = 1 → b). */
const lerp = (a: number, b: number, t: number) => a * (1 - t) + b * t
/** −1…+1 → 0…1 */
const unit = (x: number) => (clamp(x, -1, 1) + 1) / 2

/**
 * Fusion plan: negative valence → minor or flamenco; neutral → fifths or sus2;
 * positive → pentatonic major. Arousal picks within each band.
 */
export function scaleFor(point: AffectPoint): ScaleName {
  const { valence: v, arousal: a } = point
  if (v < -0.33) return a >= 0 ? 'flamenco' : 'pentatonicminor'
  if (v <= 0.33) return a >= 0 ? 'sus2' : 'fifth'
  return a >= 0 ? 'pentatonicmajor' : 'major6'
}

export function patternFor(point: AffectPoint, feeds: Feeds): Pattern {
  if (point.arousal < -0.6) return 'drone'
  if (feeds.tension > 0.5) return 'cloud'
  return point.arousal > 0.3 ? 'arp' : 'walk'
}

/** Mock mapping: affect point + feeds → one full scape. Pure and deterministic. */
export function scapeFromPoint(point: AffectPoint, feeds: Feeds): Scape {
  const a = unit(point.arousal)
  const v = unit(point.valence)
  const tense = Math.max(0, clamp(feeds.tension, -1, 1))
  return validateScape({
    pad: {
      voices: Math.round(lerp(3, 9, a)),
      scale: scaleFor(point),
      pattern: patternFor(point, feeds),
      rootMidi: 48,
      octaves: a > 0.6 ? 3 : 2,
      noteSeconds: lerp(22, 3, a),
      attack: lerp(0.3, 0.12, tense),
      decay: 0.33,
      sustain: 0.6,
      release: lerp(0.6, 0.35, a),
      wave: a > 0.75 ? 'triangle' : 'sine',
      brightnessHz: lerp(700, 3800, v) * lerp(0.7, 1.15, feeds.daylight),
      detuneCents: lerp(2, 7, feeds.wind),
      spread: lerp(0.4, 0.9, feeds.wind),
      level: 0.55,
    },
    rain: {
      level: 0.08 + 0.3 * tense + 0.35 * clamp(feeds.rain, 0, 1),
      bandHz: lerp(1400, 550, tense) * lerp(0.85, 1.15, a),
      q: lerp(4, 1.5, clamp(feeds.rain, 0, 1)),
      flow: clamp(feeds.wind, 0, 1),
    },
  })
}

/** Clamp every field to its spec; repair unknown enums. */
export function validateScape(s: Scape): Scape {
  const pad = { ...s.pad }
  for (const spec of PAD_SPECS) {
    const value = pad[spec.key]
    if (typeof value === 'number') {
      ;(pad as unknown as Record<string, unknown>)[spec.key] = clamp(Number.isFinite(value) ? value : spec.min, spec.min, spec.max)
    }
  }
  pad.voices = Math.round(pad.voices)
  pad.octaves = Math.round(pad.octaves)
  pad.rootMidi = Math.round(pad.rootMidi)
  if (!SCALE_NAMES.includes(pad.scale)) pad.scale = 'pentatonicmajor'
  if (!PATTERNS.includes(pad.pattern)) pad.pattern = 'cloud'
  if (pad.wave !== 'sine' && pad.wave !== 'triangle') pad.wave = 'sine'
  const rain = { ...s.rain }
  for (const spec of RAIN_SPECS) {
    const value = rain[spec.key]
    rain[spec.key] = clamp(Number.isFinite(value) ? value : spec.min, spec.min, spec.max)
  }
  return { pad, rain }
}

/**
 * The sound at trip position k (0 = A, 1 = B). Continuous fields glide;
 * discrete ones (scale, pattern, voices, wave, octaves, root) switch at the
 * midpoint for display. The audio itself cross-fades two pads, so nothing jumps.
 */
export function blendScape(a: Scape, b: Scape, k: number): Scape {
  const t = clamp(k, 0, 1)
  const pick = <T>(x: T, y: T) => (t < 0.5 ? x : y)
  return {
    pad: {
      voices: pick(a.pad.voices, b.pad.voices),
      scale: pick(a.pad.scale, b.pad.scale),
      pattern: pick(a.pad.pattern, b.pad.pattern),
      rootMidi: pick(a.pad.rootMidi, b.pad.rootMidi),
      octaves: pick(a.pad.octaves, b.pad.octaves),
      noteSeconds: lerp(a.pad.noteSeconds, b.pad.noteSeconds, t),
      attack: lerp(a.pad.attack, b.pad.attack, t),
      decay: lerp(a.pad.decay, b.pad.decay, t),
      sustain: lerp(a.pad.sustain, b.pad.sustain, t),
      release: lerp(a.pad.release, b.pad.release, t),
      wave: pick(a.pad.wave, b.pad.wave),
      brightnessHz: lerp(a.pad.brightnessHz, b.pad.brightnessHz, t),
      detuneCents: lerp(a.pad.detuneCents, b.pad.detuneCents, t),
      spread: lerp(a.pad.spread, b.pad.spread, t),
      level: lerp(a.pad.level, b.pad.level, t),
    },
    rain: {
      level: lerp(a.rain.level, b.rain.level, t),
      bandHz: lerp(a.rain.bandHz, b.rain.bandHz, t),
      q: lerp(a.rain.q, b.rain.q, t),
      flow: lerp(a.rain.flow, b.rain.flow, t),
    },
  }
}

/** Equal-power cross-fade gains for pads A and B. */
export function crossfade(k: number): { a: number; b: number } {
  const t = clamp(k, 0, 1)
  return { a: Math.cos((t * Math.PI) / 2), b: Math.sin((t * Math.PI) / 2) }
}

/** Mock feeds from the check-in and the clock, until real data exists. */
export function mockFeeds(tension: number, now: Date = new Date()): Feeds {
  const h = now.getHours() + now.getMinutes() / 60
  const daylight = clamp(Math.sin(((h - 6) / 12) * Math.PI), 0, 1)
  return { tension: clamp(tension, -1, 1), rain: 0.3, wind: 0.3, daylight }
}

/** Destination tension: Calm and Sleep release it fully, Focus mostly. */
export const DESTINATION_TENSION = { calm: -1, sleep: -1, focus: -0.5, energy: 0, connect: -0.5 } as const
