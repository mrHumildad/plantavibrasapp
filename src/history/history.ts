/**
 * The person's own history: every check-in, the trips taken from it and, when
 * they answered the re-check, how they felt after. Kept on this device only
 * (localStorage, Android backup off) so they can look back over it; never
 * sent anywhere. They can delete one entry or everything.
 *
 * Only raw answers and times are stored; results are re-scored on load, so
 * scoring changes apply to old answers too. Pure: storage is injected.
 */

import type { AffectPoint } from '../audio/tone'
import { isAffectPoint, legacyAfterPoint, tripEfficiency, type TripEfficiency } from '../checkin/recheck'
import {
  BODY_SPOTS,
  CAFFEINE_MAX,
  DESTINATION_IDS,
  INNER_WEATHERS,
  LANDSCAPES,
  LISTENINGS,
  NOISES,
  OPEN_LOOP_CHOICES,
  SESSION_MINUTE_CHOICES,
  SLEEP_HOURS_MAX,
  scoreCheckIn,
  type CheckInAnswers,
  type CheckInResult,
} from '../checkin/scoring'
import { TAP_PLAUSIBLE_BPM } from '../breath/pacer'

export const HISTORY_KEY = 'pv.history'
/**
 * Bump when the stored shape changes. 2 = questions v2 (3 Dec 2026); v1
 * answers (mood/energy scales) cannot be re-scored and are dropped.
 */
export const HISTORY_VERSION = 2
/** Oldest entries drop off beyond this, to keep storage small. */
export const HISTORY_MAX_ENTRIES = 200

export interface TripRecord {
  /** ISO time the trip arrived. */
  at: string
  /** Where the person placed themself on the feeling map after the trip, if they did. */
  after?: AffectPoint
}

export interface HistoryEntry {
  /** The check-in's completion time; unique per entry. */
  id: string
  answers: CheckInAnswers
  trips: TripRecord[]
}

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export function browserStore(): KeyValueStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function intIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

function isTime(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(new Date(value).getTime())
}

const optionalInt = (value: unknown, min: number, max: number) => value === undefined || intIn(value, min, max)
const oneOf = (list: readonly unknown[], value: unknown) => list.includes(value)

export function isAnswers(a: unknown): a is CheckInAnswers {
  if (!a || typeof a !== 'object') return false
  const r = a as Record<string, unknown>
  return (
    oneOf(INNER_WEATHERS, r.weather) &&
    Array.isArray(r.tight) &&
    r.tight.every((s) => oneOf(BODY_SPOTS, s)) &&
    new Set(r.tight).size === r.tight.length &&
    intIn(r.sleepHours, 0, SLEEP_HOURS_MAX) &&
    oneOf(OPEN_LOOP_CHOICES, r.openLoops) &&
    oneOf(DESTINATION_IDS, r.destination) &&
    oneOf(LANDSCAPES, r.landscape) &&
    oneOf(SESSION_MINUTE_CHOICES, r.minutes) &&
    oneOf(LISTENINGS, r.listening) &&
    oneOf(NOISES, r.noise) &&
    optionalInt(r.heartbeats10s, 1, 40) &&
    optionalInt(r.breaths30s, 1, 30) &&
    (r.breathTapBpm === undefined ||
      (typeof r.breathTapBpm === 'number' && r.breathTapBpm >= TAP_PLAUSIBLE_BPM.min && r.breathTapBpm <= TAP_PLAUSIBLE_BPM.max)) &&
    optionalInt(r.caffeine, 0, CAFFEINE_MAX)
  )
}

function parseTrip(t: unknown): TripRecord | null {
  if (!t || typeof t !== 'object') return null
  const r = t as Record<string, unknown>
  if (!isTime(r.at)) return null
  if (isAffectPoint(r.after)) return { at: r.at, after: { valence: r.after.valence, arousal: r.after.arousal } }
  const legacy = legacyAfterPoint(r.after)
  if (legacy) return { at: r.at, after: legacy }
  return { at: r.at }
}

function parseEntry(e: unknown): HistoryEntry | null {
  if (!e || typeof e !== 'object') return null
  const r = e as Record<string, unknown>
  if (!isTime(r.id) || !isAnswers(r.answers)) return null
  const trips = Array.isArray(r.trips) ? r.trips.map(parseTrip).filter((t): t is TripRecord => t !== null) : []
  return { id: r.id, answers: r.answers, trips }
}

/** Newest first. Bad entries are skipped, not fatal. */
export function loadHistory(store: KeyValueStore | null = browserStore()): HistoryEntry[] {
  try {
    const raw = store?.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as { version?: unknown; entries?: unknown }
    if (parsed.version !== HISTORY_VERSION || !Array.isArray(parsed.entries)) return []
    return parsed.entries
      .map(parseEntry)
      .filter((e): e is HistoryEntry => e !== null)
      .sort((a, b) => b.id.localeCompare(a.id))
  } catch {
    return []
  }
}

function save(entries: HistoryEntry[], store: KeyValueStore | null): HistoryEntry[] {
  const kept = entries.slice(0, HISTORY_MAX_ENTRIES)
  try {
    store?.setItem(HISTORY_KEY, JSON.stringify({ version: HISTORY_VERSION, entries: kept }))
  } catch {
    // Storage full or blocked: the history shown still updates this session.
  }
  return kept
}

/** The entry re-scored as a check-in result (for the trip). */
export function resultOf(entry: HistoryEntry): CheckInResult {
  return scoreCheckIn(entry.answers, new Date(entry.id))
}

export function addCheckIn(
  entries: HistoryEntry[],
  result: CheckInResult,
  store: KeyValueStore | null = browserStore(),
): HistoryEntry[] {
  const entry: HistoryEntry = { id: result.completedAt, answers: result.answers, trips: [] }
  return save([entry, ...entries.filter((e) => e.id !== entry.id)], store)
}

/** A trip from this check-in arrived. */
export function addTrip(
  entries: HistoryEntry[],
  id: string,
  at: Date = new Date(),
  store: KeyValueStore | null = browserStore(),
): HistoryEntry[] {
  return save(
    entries.map((e) => (e.id === id ? { ...e, trips: [...e.trips, { at: at.toISOString() }] } : e)),
    store,
  )
}

/** Where the person was after this check-in's latest trip. */
export function setLastTripAfter(
  entries: HistoryEntry[],
  id: string,
  after: AffectPoint,
  store: KeyValueStore | null = browserStore(),
): HistoryEntry[] {
  return save(
    entries.map((e) => {
      if (e.id !== id || e.trips.length === 0) return e
      const trips = e.trips.slice()
      trips[trips.length - 1] = { ...trips[trips.length - 1], after: { valence: after.valence, arousal: after.arousal } }
      return { ...e, trips }
    }),
    store,
  )
}

export function deleteEntry(
  entries: HistoryEntry[],
  id: string,
  store: KeyValueStore | null = browserStore(),
): HistoryEntry[] {
  return save(
    entries.filter((e) => e.id !== id),
    store,
  )
}

export function clearHistory(store: KeyValueStore | null = browserStore()): HistoryEntry[] {
  try {
    store?.removeItem(HISTORY_KEY)
  } catch {
    // Nothing more to do.
  }
  return []
}

export interface MoodChange {
  /** ISO time of the trip. */
  at: string
  /** The check-in's point, the goal it steered toward, and where the person landed. */
  start: AffectPoint
  goal: AffectPoint
  after: AffectPoint
  efficiency: TripEfficiency
}

/** Every trip with a re-check, oldest first: what the trend chart draws. */
export function moodChanges(entries: HistoryEntry[]): MoodChange[] {
  const out: MoodChange[] = []
  for (const e of entries) {
    const trips = e.trips.filter((t) => t.after)
    if (trips.length === 0) continue
    const r = resultOf(e)
    for (const t of trips) {
      const after = t.after as AffectPoint
      out.push({
        at: t.at,
        start: r.start,
        goal: r.destination.point,
        after,
        efficiency: tripEfficiency(r.start, r.destination.point, after),
      })
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at))
}

export interface HeatPoints {
  /** Every check-in's start. */
  start: AffectPoint[]
  /** Every check-in's goal. */
  goal: AffectPoint[]
  /** Every re-check: where the person landed after a trip. */
  after: AffectPoint[]
}

/** The points behind the History heatmaps. */
export function heatPoints(entries: HistoryEntry[]): HeatPoints {
  const out: HeatPoints = { start: [], goal: [], after: [] }
  for (const e of entries) {
    const r = resultOf(e)
    out.start.push(r.start)
    out.goal.push(r.destination.point)
    for (const t of e.trips) if (t.after) out.after.push(t.after)
  }
  return out
}
