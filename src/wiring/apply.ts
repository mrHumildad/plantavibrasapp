/**
 * Applies the tuner table (tuners.ts) to the two scapes, the trip visuals and
 * the trip timeline. Developer side: the sound expert edits tuners.ts and
 * never needs this file. Pure and deterministic.
 */

import type { CheckInAnswers, Landscape } from '../checkin/scoring'
import type { AffectPoint } from '../audio/tone'
import type { Profile } from '../checkin/profile'
import { validateScape, type Scape } from '../scape/scape'
import { knobKind, type Knob } from './knobs'
import { SOUND_SOURCES, VISUALS, type SoundSource, type VisualKey, type VisualParams } from './visuals'

/** The tuners that can be wired, and where each answer is kept. */
export const TUNER_SOURCES = {
  sleepHours: 'answers',
  openLoops: 'answers',
  dreamsWeek: 'answers',
  covidDoses: 'answers',
  orgasmsWeek: 'answers',
  screenHours: 'profile',
  practicesPerYear: 'profile',
} as const

export type TunerId = keyof typeof TUNER_SOURCES
export type KnobValue = number | boolean | string
/** [answer, value]: at this answer, the knob has this value. */
export type Point<V = KnobValue> = readonly [answer: number, value: V]

/** set: replace the value · times: multiply it · plus: add to it. */
export type Move =
  | { knob: Knob; set: readonly Point[]; times?: never; plus?: never }
  | { knob: Knob; times: readonly Point<number>[]; set?: never; plus?: never }
  | { knob: Knob; plus: readonly Point<number>[]; set?: never; times?: never }

export type Wiring = Partial<Record<TunerId, readonly Move[]>>

/** The answer a tuner gave, or undefined when skipped or never asked. */
export function answerOf(tuner: TunerId, answers: Partial<CheckInAnswers>, profile: Profile | null): number | undefined {
  const value = TUNER_SOURCES[tuner] === 'profile' ? profile?.[tuner as 'screenHours'] : answers[tuner as 'sleepHours']
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

/**
 * The value at `x`: numbers slide in a straight line between points, other
 * values switch at each point. Before the first point or after the last, the
 * end value holds.
 */
export function valueAt(points: readonly Point[], x: number): KnobValue {
  const sorted = [...points].sort((p, q) => p[0] - q[0])
  if (x <= sorted[0][0]) return sorted[0][1]
  for (let i = 1; i < sorted.length; i++) {
    const [x1, v1] = sorted[i]
    if (x > x1) continue
    const [x0, v0] = sorted[i - 1]
    if (typeof v0 === 'number' && typeof v1 === 'number' && x1 > x0) return v0 + ((v1 - v0) * (x - x0)) / (x1 - x0)
    return x === x1 ? v1 : v0
  }
  return sorted[sorted.length - 1][1]
}

/** Readable problems with a table, empty when it is fine (run by the tests). */
export function checkWiring(wiring: Wiring): string[] {
  const problems: string[] = []
  for (const [tuner, moves] of Object.entries(wiring) as [string, readonly Move[]][]) {
    if (!(tuner in TUNER_SOURCES)) problems.push(`"${tuner}" is not a tuner. Tuners: ${Object.keys(TUNER_SOURCES).join(', ')}.`)
    moves.forEach((move, i) => {
      const where = `${tuner}, line ${i + 1} (${move.knob})`
      let kind
      try {
        kind = knobKind(move.knob)
      } catch {
        problems.push(`${where}: unknown knob. See knobs.ts for the list.`)
        return
      }
      const points = move.set ?? move.times ?? move.plus
      if (!points || points.length === 0) {
        problems.push(`${where}: needs "set", "times" or "plus" with at least one [answer, value] point.`)
        return
      }
      const checkInOnly = move.knob.startsWith('start.') || move.knob === 'B.landscape'
      if (checkInOnly && TUNER_SOURCES[tuner as TunerId] === 'profile')
        problems.push(`${where}: ${move.knob} belongs to the check-in, so only check-in tuners can move it (not ${tuner}).`)
      for (let p = 1; p < points.length; p++) {
        if (points[p][0] <= points[p - 1][0]) problems.push(`${where}: answers must rise (${points[p - 1][0]} then ${points[p][0]}).`)
      }
      for (const [, value] of points) {
        if (move.times) {
          if (kind.kind !== 'number') problems.push(`${where}: "times" only works on number knobs.`)
          else if (typeof value !== 'number' || value < 0) problems.push(`${where}: "times" needs numbers ≥ 0, got ${String(value)}.`)
          continue
        }
        if (move.plus) {
          if (kind.kind !== 'number') problems.push(`${where}: "plus" only works on number knobs.`)
          else if (typeof value !== 'number' || Math.abs(value) > kind.max - kind.min)
            problems.push(`${where}: "plus" needs a number within ±${kind.max - kind.min}, got ${String(value)}.`)
          continue
        }
        if (kind.kind === 'number' && (typeof value !== 'number' || value < kind.min || value > kind.max))
          problems.push(`${where}: ${String(value)} is outside ${kind.min} … ${kind.max}.`)
        if (kind.kind === 'choice' && !kind.options.includes(value as string))
          problems.push(`${where}: "${String(value)}" is not one of ${kind.options.join(', ')}.`)
        if (kind.kind === 'switch' && typeof value !== 'boolean') problems.push(`${where}: use true or false, got ${String(value)}.`)
      }
    })
  }
  return problems
}

type Bag = Record<string, unknown>

/** Run every move whose knob starts with one of `prefixes` against `targets` (A, B, look, trip). */
function run(
  wiring: Wiring,
  answers: Partial<CheckInAnswers>,
  profile: Profile | null,
  targets: Partial<Record<'A' | 'B' | 'look' | 'trip' | 'start', Bag>>,
) {
  for (const [tuner, moves] of Object.entries(wiring) as [TunerId, readonly Move[]][]) {
    const x = answerOf(tuner, answers, profile)
    if (x === undefined) continue
    for (const move of moves) {
      const parts = move.knob.split('.')
      const root = targets[parts[0] as 'A']
      if (!root) continue
      const bag = parts.length === 3 ? (root[parts[1]] as Bag | undefined) : root
      if (!bag) continue
      const key = parts[parts.length - 1]
      if (!(key in bag)) continue
      const current = bag[key]
      if (move.times) {
        if (typeof current === 'number') bag[key] = current * (valueAt(move.times, x) as number)
      } else if (move.plus) {
        if (typeof current === 'number') bag[key] = current + (valueAt(move.plus, x) as number)
      } else {
        bag[key] = valueAt(move.set, x)
      }
    }
  }
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/**
 * The check-in's own knobs: the start point on the map and B's landscape.
 * Only check-in tuners can move them (checkWiring), so the profile is not needed
 * and history re-scores the same way.
 */
export function wireCheckIn(
  answers: CheckInAnswers,
  start: AffectPoint,
  wiring: Wiring,
): { start: AffectPoint; landscape: Landscape } {
  const s: Bag = { valence: start.valence, arousal: start.arousal }
  const B: Bag = { landscape: answers.landscape }
  run(wiring, answers, null, { start: s, B })
  return {
    start: { valence: clamp(Number(s.valence), -1, 1), arousal: clamp(Number(s.arousal), -1, 1) },
    landscape: B.landscape as Landscape,
  }
}

/** Both scapes with the table's A.* and B.* moves applied, kept in spec. */
export function wireScapes(
  scapes: { a: Scape; b: Scape },
  answers: Partial<CheckInAnswers>,
  profile: Profile | null,
  wiring: Wiring,
): { a: Scape; b: Scape } {
  const A = { pad: { ...scapes.a.pad }, rain: { ...scapes.a.rain } }
  const B = { pad: { ...scapes.b.pad }, rain: { ...scapes.b.rain } }
  run(wiring, answers, profile, { A, B })
  return { a: validateScape(A), b: validateScape(B) }
}

export interface WiredLook {
  glowCap: number
  maxEventsPerSecond: number
  stars: boolean
}

/** The look.* moves, on top of `base`, kept in range (never above 3 planets a second). */
export function wireLook(base: WiredLook, answers: Partial<CheckInAnswers>, profile: Profile | null, wiring: Wiring): WiredLook {
  const look: Bag = { ...base }
  run(wiring, answers, profile, { look })
  return {
    glowCap: clamp(Number(look.glowCap), 0.1, 1),
    maxEventsPerSecond: clamp(Number(look.maxEventsPerSecond), 0.2, 3),
    stars: look.stars === true,
  }
}

export interface WiredTrip {
  extraMeet: number
  arriveFraction: number
}

/** The trip.* moves, on top of `base`, kept in range. */
export function wireTrip(base: WiredTrip, answers: Partial<CheckInAnswers>, profile: Profile | null, wiring: Wiring): WiredTrip {
  const trip: Bag = { ...base }
  run(wiring, answers, profile, { trip })
  return {
    extraMeet: clamp(Number(trip.extraMeet), 0, 0.2),
    arriveFraction: clamp(Number(trip.arriveFraction), 0.1, 0.4),
  }
}

/* ── Sound → picture (picture.ts) ───────────────────────────────────────── */

/** One line of picture.ts: read a sound value, then set, multiply or add. */
export type PictureLine =
  | { from: SoundSource; set: readonly Point<number>[]; times?: never; plus?: never }
  | { from: SoundSource; times: readonly Point<number>[]; set?: never; plus?: never }
  | { from: SoundSource; plus: readonly Point<number>[]; set?: never; times?: never }

export type Picture = Record<VisualKey, readonly PictureLine[]>

function soundValue(scape: Scape, from: SoundSource): number {
  const [group, key] = from.split('.') as ['pad' | 'rain', string]
  return Number((scape[group] as unknown as Record<string, unknown>)[key])
}

/** Readable problems with picture.ts, empty when it is fine (run by the tests). */
export function checkPicture(picture: Picture): string[] {
  const problems: string[] = []
  for (const key of Object.keys(VISUALS)) {
    if (!(key in picture)) problems.push(`${key}: missing. Every picture value needs at least one "set" line.`)
  }
  for (const [key, lines] of Object.entries(picture) as [string, readonly PictureLine[]][]) {
    if (!(key in VISUALS)) {
      problems.push(`"${key}" is not a picture value. See visuals.ts for the list.`)
      continue
    }
    if (!lines[0]?.set) problems.push(`${key}: the first line must be a "set".`)
    lines.forEach((line, i) => {
      const where = `${key}, line ${i + 1} (from ${line.from})`
      if (!(SOUND_SOURCES as readonly string[]).includes(line.from))
        problems.push(`${where}: unknown sound value. Use one of ${SOUND_SOURCES.join(', ')}.`)
      const points = line.set ?? line.times ?? line.plus
      if (!points || points.length === 0) {
        problems.push(`${where}: needs "set", "times" or "plus" with at least one [sound, value] point.`)
        return
      }
      for (let p = 1; p < points.length; p++) {
        if (points[p][0] <= points[p - 1][0]) problems.push(`${where}: sound values must rise (${points[p - 1][0]} then ${points[p][0]}).`)
      }
      for (const [, value] of points) {
        if (typeof value !== 'number' || !Number.isFinite(value)) problems.push(`${where}: ${String(value)} is not a number.`)
        else if (line.times && value < 0) problems.push(`${where}: "times" needs numbers ≥ 0, got ${value}.`)
      }
    })
  }
  return problems
}

/** Every picture value for this sound, clamped to its safe range (visuals.ts). */
export function pictureFromScape(scape: Scape, picture: Picture): VisualParams {
  const out = {} as VisualParams
  for (const key of Object.keys(VISUALS) as VisualKey[]) {
    const { min, max }: { min: number; max: number } = VISUALS[key]
    let value = min
    for (const line of picture[key] ?? []) {
      const x = soundValue(scape, line.from)
      if (!Number.isFinite(x)) continue
      if (line.set) value = valueAt(line.set, x) as number
      else if (line.times) value *= valueAt(line.times, x) as number
      else if (line.plus) value += valueAt(line.plus, x) as number
    }
    out[key] = clamp(Number.isFinite(value) ? value : min, min, max)
  }
  return out
}
