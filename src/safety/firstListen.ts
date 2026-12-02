/**
 * §8.2 first-listen acknowledgement and comfortable level. Not health data:
 * it records that the person read the safety screen and the level they chose.
 * Until it is done, the level is capped 6 dB below maximum.
 */

import {
  clamp,
  UNVERIFIED_GAIN_CAP_DB,
  USER_GAIN_DEFAULT_DB,
  USER_GAIN_MAX_DB,
  USER_GAIN_MIN_DB,
} from '../audio/limits'

export const FIRST_LISTEN_KEY = 'pv.firstListen'
/** Bump when the safety copy changes materially, so people see it again. */
export const FIRST_LISTEN_VERSION = 2

export interface FirstListen {
  done: boolean
  gainDb: number
}

interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function safeStorage(): KeyValueStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function maxGainFor(done: boolean) {
  return done ? USER_GAIN_MAX_DB : UNVERIFIED_GAIN_CAP_DB
}

export function loadFirstListen(store: KeyValueStore | null = safeStorage()): FirstListen {
  try {
    const raw = store?.getItem(FIRST_LISTEN_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as { version?: unknown; gainDb?: unknown }
      if (parsed.version === FIRST_LISTEN_VERSION && typeof parsed.gainDb === 'number') {
        return { done: true, gainDb: clamp(parsed.gainDb, USER_GAIN_MIN_DB, USER_GAIN_MAX_DB) }
      }
    }
  } catch {
    // Corrupt or blocked storage: show the screen again.
  }
  return { done: false, gainDb: USER_GAIN_DEFAULT_DB }
}

export function saveFirstListen(gainDb: number, store: KeyValueStore | null = safeStorage()): FirstListen {
  const level = clamp(gainDb, USER_GAIN_MIN_DB, USER_GAIN_MAX_DB)
  try {
    store?.setItem(FIRST_LISTEN_KEY, JSON.stringify({ version: FIRST_LISTEN_VERSION, gainDb: level }))
  } catch {
    // Not remembered; the screen will show again next launch.
  }
  return { done: true, gainDb: level }
}
