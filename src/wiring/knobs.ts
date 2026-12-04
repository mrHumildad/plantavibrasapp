/**
 * THE KNOBS: everything a tuner answer can move (read this, edit tuners.ts).
 *
 * Name a knob in tuners.ts by its full name, e.g. 'A.pad.voices'.
 *
 *   start.…     where you start on the feeling map (moves the start sound,
 *               the tone, the visuals and the map dot all together)
 *   A.…         the sound where the trip starts (where you are now)
 *   B.…         the sound where the trip arrives (where you are going)
 *   look.…      the trip visuals
 *   trip.…      the shape of the trip in time
 *
 * The visuals already follow the sound (visualMap.ts): longer notes → slower
 * planets, more rain → more drops, brighter pad → more glow. So most "animation"
 * comes free with the sound knobs; the look.* knobs are the extras.
 *
 * Every value is clamped to its range afterwards, so a wrong number never
 * breaks the safety limits. Loudness, the limiter, the beat and the binaural
 * gate are NOT knobs on purpose: they stay out of reach of the answers.
 */

import { PAD_SPECS, RAIN_SPECS } from '../scape/scape'
import { PATTERNS } from '../scape/patterns'
import { SCALE_NAMES } from '../scape/scales'
import { LANDSCAPES } from '../checkin/scoring'

/* ── Start: the point on the feeling map (valence × arousal, each −1 … +1) ── */

export const START_KNOBS = {
  arousal: 'Activation, −1 (quiet) … +1 (charged). Use "plus" to shift it.',
  valence: 'Pleasantness, −1 (unpleasant) … +1 (pleasant). Use "plus" to shift it.',
} as const

/* ── B scene: the destination's landscape preset ─────────────────────────── */
// 'B.landscape' picks the preset (pad, rain, colours, stars) from
// LANDSCAPE_PRESETS in src/scape/personalize.ts. Options, most natural first:
// forest, sea, mountain, desert, nightsky, citydawn.

/* ── Pad: the slow voices (lalluvia "nubes") ─────────────────────────────── */

export const PAD_KNOBS = {
  voices: 'How many voices sound at once, 1 … 12. More = busier.',
  rootMidi: 'Lowest note, MIDI 36 … 72 (48 = C3).',
  octaves: 'Range of the voices in octaves, 1 … 4.',
  noteSeconds: 'Seconds per note, 1 … 40. Longer = slower, calmer.',
  attack: 'Fade-in of each note, share of the note, 0.02 … 0.6.',
  decay: 'Decay, share of the note, 0.02 … 0.6.',
  sustain: 'Sustain level, 0 … 1.',
  release: 'Fade-out, share of the note, 0.05 … 1. Longer = notes melt together.',
  brightnessHz: 'Low-pass on the pad, 300 … 6000 Hz. Lower = darker, softer.',
  detuneCents: 'Fixed detune between voices, 0 … 15 cents. More = wider, shimmering.',
  spread: 'Stereo width, 0 (centre) … 1 (wide).',
  level: 'Pad level before the master chain, 0 … 1.',
  scale: `Scale (a name): ${SCALE_NAMES.join(', ')}.`,
  pattern: `How the voices walk the scale: ${PATTERNS.join(', ')}.`,
  wave: 'Wave shape: sine or triangle.',
} as const

/* ── Rain: brown noise through a band-pass (lalluvia rain) ───────────────── */

export const RAIN_KNOBS = {
  level: 'Rain level, 0 … 0.8.',
  bandHz: 'Centre of the rain band, 200 … 3000 Hz. Low = sea, high = drizzle.',
  q: 'Resonance of the band, 0.5 … 12. High = whistling, thin.',
  flow: 'Slow wandering of the band (wind), 0 … 1.',
} as const

/* ── Look: trip visuals on top of what the sound already drives ──────────── */

export const LOOK_KNOBS = {
  glowCap: 'Highest aura glow, 0.1 … 1. Lower = softer on tired eyes.',
  maxEventsPerSecond: 'New planets per second at most, 0.2 … 3 (3 is the safety ceiling).',
  stars: 'Still points of light instead of falling rain: true or false.',
} as const

/* ── Trip: the iso-principle timeline ────────────────────────────────────── */

export const TRIP_KNOBS = {
  extraMeet: 'Extra share of the trip spent meeting you before moving, 0 … 0.2.',
  arriveFraction: 'Share of the trip spent at the destination, 0.1 … 0.4 (default 0.2).',
} as const

export type PadKnob = keyof typeof PAD_KNOBS
export type RainKnob = keyof typeof RAIN_KNOBS
export type Knob =
  | `start.${keyof typeof START_KNOBS}`
  | 'B.landscape'
  | `${'A' | 'B'}.pad.${PadKnob}`
  | `${'A' | 'B'}.rain.${RainKnob}`
  | `look.${keyof typeof LOOK_KNOBS}`
  | `trip.${keyof typeof TRIP_KNOBS}`

/** What kind of value a knob takes, and its range (used by the checks in tests and at run time). */
export type KnobKind =
  | { kind: 'number'; min: number; max: number }
  | { kind: 'choice'; options: readonly string[] }
  | { kind: 'switch' }

const range = (min: number, max: number): KnobKind => ({ kind: 'number', min, max })

/** Throws on an unknown knob name. */
export function knobKind(knob: Knob): KnobKind {
  const [where, group, name] = knob.split('.') as [string, string, string | undefined]
  const known =
    (where === 'start' && group in START_KNOBS && name === undefined) ||
    (knob === 'B.landscape') ||
    ((where === 'A' || where === 'B') && ((group === 'pad' && name! in PAD_KNOBS) || (group === 'rain' && name! in RAIN_KNOBS))) ||
    (where === 'look' && group in LOOK_KNOBS && name === undefined) ||
    (where === 'trip' && group in TRIP_KNOBS && name === undefined)
  if (!known) throw new Error(`Unknown knob "${knob}"`)
  if (where === 'start') return range(-1, 1)
  if (knob === 'B.landscape') return { kind: 'choice', options: LANDSCAPES }
  if (group === 'pad') {
    if (name === 'scale') return { kind: 'choice', options: SCALE_NAMES }
    if (name === 'pattern') return { kind: 'choice', options: PATTERNS }
    if (name === 'wave') return { kind: 'choice', options: ['sine', 'triangle'] }
    const spec = PAD_SPECS.find((s) => s.key === name)!
    return range(spec.min, spec.max)
  }
  if (group === 'rain') {
    const spec = RAIN_SPECS.find((s) => s.key === name)!
    return range(spec.min, spec.max)
  }
  if (where === 'look') {
    if (group === 'stars') return { kind: 'switch' }
    if (group === 'glowCap') return range(0.1, 1)
    return range(0.2, 3)
  }
  if (group === 'extraMeet') return range(0, 0.2)
  return range(0.1, 0.4)
}
