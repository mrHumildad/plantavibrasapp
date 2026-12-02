/**
 * Local-only persistence for sessions, the baseline and the safety screen.
 *
 * Nothing leaves the device. Every read is defensive: a corrupt or older record
 * falls back to a clean state instead of breaking the app.
 */

import {
  addBaselineSession,
  createBaseline,
  forFingerprint,
  type BaselineFeatures,
  type BaselineRecord,
} from './baseline'

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const STORAGE_KEYS = {
  sessions: 'plantavibras.sessions.v1',
  baseline: 'plantavibras.baseline.v1',
  safety: 'plantavibras.safety.v1',
} as const

export interface StoredSession {
  id: string
  createdAt: number
  fingerprint: string
  source: 'voice' | 'touch' | 'dev'
  /** Baseline features; absent for touch-only records. */
  features: BaselineFeatures | null
  coordinates: { valence: number; arousal: number }
  confidence: number
  /** Excluded from the baseline when a channel failed or the trial was weak. */
  degraded: boolean
}

export interface SafetyState {
  hearingAcknowledged: boolean
  gainDb: number
  acknowledgedAt: number | null
}

export const DEFAULT_SAFETY_STATE: SafetyState = {
  hearingAcknowledged: false,
  gainDb: -12,
  acknowledgedAt: null,
}

const MAX_SESSIONS = 200

export function readJson<T>(
  store: KeyValueStore | null,
  key: string,
  fallback: T,
): T {
  if (!store) {
    return fallback
  }
  try {
    const raw = store.getItem(key)
    if (!raw) {
      return fallback
    }
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function writeJson(
  store: KeyValueStore | null,
  key: string,
  value: unknown,
): void {
  if (!store) {
    return
  }
  try {
    store.setItem(key, JSON.stringify(value))
  } catch {
    // Quota or a private-mode store: the session continues without history.
  }
}

export function defaultStore(): KeyValueStore | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null
  }
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function loadSessions(store: KeyValueStore | null): StoredSession[] {
  const sessions = readJson<StoredSession[]>(store, STORAGE_KEYS.sessions, [])
  return Array.isArray(sessions) ? sessions : []
}

export function appendSession(
  store: KeyValueStore | null,
  session: StoredSession,
): StoredSession[] {
  const sessions = [...loadSessions(store), session].slice(-MAX_SESSIONS)
  writeJson(store, STORAGE_KEYS.sessions, sessions)
  return sessions
}

export function loadSafety(store: KeyValueStore | null): SafetyState {
  const stored = readJson<Partial<SafetyState>>(
    store,
    STORAGE_KEYS.safety,
    DEFAULT_SAFETY_STATE,
  )
  return {
    hearingAcknowledged: Boolean(stored.hearingAcknowledged),
    gainDb:
      typeof stored.gainDb === 'number' ? stored.gainDb : DEFAULT_SAFETY_STATE.gainDb,
    acknowledgedAt:
      typeof stored.acknowledgedAt === 'number' ? stored.acknowledgedAt : null,
  }
}

export function saveSafety(
  store: KeyValueStore | null,
  state: SafetyState,
): void {
  writeJson(store, STORAGE_KEYS.safety, state)
}

export function loadBaseline(
  store: KeyValueStore | null,
  fingerprint: string,
): BaselineRecord {
  const stored = readJson<BaselineRecord | null>(
    store,
    STORAGE_KEYS.baseline,
    null,
  )
  if (!stored || !Array.isArray(stored.sessions)) {
    return createBaseline(fingerprint)
  }
  return forFingerprint(
    { fingerprint: stored.fingerprint ?? '', sessions: stored.sessions },
    fingerprint,
  )
}

export function saveBaseline(
  store: KeyValueStore | null,
  record: BaselineRecord,
): void {
  writeJson(store, STORAGE_KEYS.baseline, record)
}

export function recordBaselineSession(
  store: KeyValueStore | null,
  fingerprint: string,
  features: BaselineFeatures,
): BaselineRecord {
  const record = addBaselineSession(
    loadBaseline(store, fingerprint),
    features,
  )
  saveBaseline(store, record)
  return record
}

export function clearAll(store: KeyValueStore | null): void {
  if (!store) {
    return
  }
  for (const key of Object.values(STORAGE_KEYS)) {
    store.removeItem(key)
  }
}

export function makeSession(input: {
  id: string
  createdAt: number
  fingerprint: string
  source: StoredSession['source']
  features: BaselineFeatures | null
  coordinates: { valence: number; arousal: number }
  confidence: number
  degraded?: boolean
}): StoredSession {
  return {
    id: input.id,
    createdAt: input.createdAt,
    fingerprint: input.fingerprint,
    source: input.source,
    features: input.features,
    coordinates: input.coordinates,
    confidence: input.confidence,
    degraded: input.degraded ?? false,
  }
}
