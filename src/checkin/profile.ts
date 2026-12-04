/**
 * Profile questions, asked once (questions v2): spiritual practice, what the
 * person would fall asleep to, screen hours, and plants at home. Kept on this
 * device only (`pv.profile`); each item can be skipped. Pure: storage injected.
 */

import { browserStore, type KeyValueStore } from '../history/history'

export const PROFILE_KEY = 'pv.profile'
export const PROFILE_VERSION = 1

/** The form's marks (0, 1, 4, 12, 52, 365); the tuner steps 0 … 365 one by one. */
export const PRACTICE_CHOICES = [0, 1, 4, 12, 52, 365] as const
export const PRACTICES_MAX = 365
export type PracticesPerYear = number

export const SLEEP_SOUNDS = ['silence', 'rain', 'sea', 'fan', 'melody'] as const
export type SleepSound = (typeof SLEEP_SOUNDS)[number]

/** 10 stands for "10 or more". */
export const SCREEN_HOUR_CHOICES = [0, 2, 4, 6, 8, 10] as const
export const PLANTS_MAX = 999

export interface Profile {
  practicesPerYear?: PracticesPerYear
  fallAsleepTo?: SleepSound
  screenHours?: number
  plants?: number
}

/** Weekly practice or more: fewer prompts, a longer arrival, calmer visuals. */
export const FREQUENT_PRACTICE = 52
/** Screen hours a day from which the glow is capped. */
export const HIGH_SCREEN_HOURS = 6

export const isPractitioner = (p: Profile | null) => (p?.practicesPerYear ?? 0) >= FREQUENT_PRACTICE
export const heavyScreen = (p: Profile | null) => (p?.screenHours ?? 0) >= HIGH_SCREEN_HOURS

function intIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

/** Keeps only valid fields; null when the input is not an object. */
export function parseProfile(raw: unknown): Profile | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const p: Profile = {}
  if (intIn(r.practicesPerYear, 0, PRACTICES_MAX)) p.practicesPerYear = r.practicesPerYear
  if ((SLEEP_SOUNDS as readonly unknown[]).includes(r.fallAsleepTo)) p.fallAsleepTo = r.fallAsleepTo as SleepSound
  if (intIn(r.screenHours, 0, 24)) p.screenHours = r.screenHours
  if (intIn(r.plants, 0, PLANTS_MAX)) p.plants = r.plants
  return p
}

/** null = never asked. */
export function loadProfile(store: KeyValueStore | null = browserStore()): Profile | null {
  try {
    const raw = store?.getItem(PROFILE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { version?: unknown; profile?: unknown }
    if (parsed.version !== PROFILE_VERSION) return null
    return parseProfile(parsed.profile)
  } catch {
    return null
  }
}

export function saveProfile(profile: Profile, store: KeyValueStore | null = browserStore()): Profile {
  const clean = parseProfile(profile) ?? {}
  try {
    store?.setItem(PROFILE_KEY, JSON.stringify({ version: PROFILE_VERSION, profile: clean }))
  } catch {
    // Storage blocked: the profile still applies this session.
  }
  return clean
}
