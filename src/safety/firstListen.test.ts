import { describe, expect, it } from 'vitest'
import {
  FIRST_LISTEN_KEY,
  FIRST_LISTEN_VERSION,
  loadFirstListen,
  maxGainFor,
  saveFirstListen,
} from './firstListen'
import { UNVERIFIED_GAIN_CAP_DB, USER_GAIN_DEFAULT_DB, USER_GAIN_MAX_DB } from '../audio/limits'

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

describe('first listen (§8.2)', () => {
  it('starts not done, at the default level', () => {
    expect(loadFirstListen(memoryStore())).toEqual({ done: false, gainDb: USER_GAIN_DEFAULT_DB })
    expect(loadFirstListen(null).done).toBe(false)
  })

  it('caps the level 6 dB below maximum until done', () => {
    expect(maxGainFor(false)).toBe(UNVERIFIED_GAIN_CAP_DB)
    expect(maxGainFor(true)).toBe(USER_GAIN_MAX_DB)
  })

  it('remembers acknowledgement and level', () => {
    const store = memoryStore()
    saveFirstListen(-18, store)
    expect(loadFirstListen(store)).toEqual({ done: true, gainDb: -18 })
  })

  it('shows the screen again after a copy version bump', () => {
    const store = memoryStore({
      [FIRST_LISTEN_KEY]: JSON.stringify({ version: FIRST_LISTEN_VERSION - 1, gainDb: -10 }),
    })
    expect(loadFirstListen(store).done).toBe(false)
  })

  it('survives corrupt storage', () => {
    expect(loadFirstListen(memoryStore({ [FIRST_LISTEN_KEY]: '{oops' })).done).toBe(false)
  })
})
