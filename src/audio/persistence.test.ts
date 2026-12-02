import { describe, expect, it } from 'vitest'
import {
  appendSession,
  clearAll,
  DEFAULT_SAFETY_STATE,
  loadBaseline,
  loadSafety,
  loadSessions,
  makeSession,
  readJson,
  recordBaselineSession,
  saveBaseline,
  saveSafety,
  STORAGE_KEYS,
  type KeyValueStore,
} from './persistence'
import { createBaseline, type BaselineFeatures } from './baseline'

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
    removeItem: (key) => {
      map.delete(key)
    },
  }
}

const features: BaselineFeatures = {
  medianF0Hz: 200,
  levelDb: -20,
  hnrDb: 12,
  pitchVariation: 0.02,
  amplitudeVariation: 0.1,
}

function sessionAt(id: string) {
  return makeSession({
    id,
    createdAt: 1,
    fingerprint: 'mic|a',
    source: 'voice',
    features,
    coordinates: { valence: 0.1, arousal: 0.2 },
    confidence: 0.8,
  })
}

describe('persistence', () => {
  it('round-trips sessions', () => {
    const store = memoryStore()
    appendSession(store, sessionAt('one'))
    appendSession(store, sessionAt('two'))
    expect(loadSessions(store).map((session) => session.id)).toEqual([
      'one',
      'two',
    ])
  })

  it('returns a clean state for corrupt records', () => {
    const store = memoryStore()
    store.setItem(STORAGE_KEYS.sessions, '{not json')
    expect(loadSessions(store)).toEqual([])
    expect(readJson(store, STORAGE_KEYS.safety, DEFAULT_SAFETY_STATE)).toEqual(
      DEFAULT_SAFETY_STATE,
    )
  })

  it('works without a store at all', () => {
    expect(loadSessions(null)).toEqual([])
    expect(loadSafety(null)).toEqual(DEFAULT_SAFETY_STATE)
    expect(() => appendSession(null, sessionAt('x'))).not.toThrow()
  })

  it('round-trips the safety acknowledgement', () => {
    const store = memoryStore()
    saveSafety(store, { hearingAcknowledged: true, gainDb: -18, acknowledgedAt: 5 })
    expect(loadSafety(store).hearingAcknowledged).toBe(true)
    expect(loadSafety(store).gainDb).toBe(-18)
  })

  it('keys the stored baseline to the device fingerprint', () => {
    const store = memoryStore()
    saveBaseline(store, createBaseline('mic|a'))
    const stored = recordBaselineSession(store, 'mic|a', features)
    expect(stored.sessions).toHaveLength(1)

    // A different sensing configuration must not borrow mu and sigma.
    expect(loadBaseline(store, 'mic|b').sessions).toHaveLength(0)
    expect(loadBaseline(store, 'mic|a').sessions).toHaveLength(1)
  })

  it('clears everything the app stores', () => {
    const store = memoryStore()
    appendSession(store, sessionAt('one'))
    saveBaseline(store, createBaseline('mic|a'))
    saveSafety(store, { hearingAcknowledged: true, gainDb: 0, acknowledgedAt: 1 })

    clearAll(store)

    expect(loadSessions(store)).toEqual([])
    expect(loadSafety(store)).toEqual(DEFAULT_SAFETY_STATE)
    expect(loadBaseline(store, 'mic|a').sessions).toEqual([])
  })
})
