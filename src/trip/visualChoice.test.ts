import { afterEach, describe, expect, it } from 'vitest'
import { loadTripVisual, plantOnly } from './visualChoice'

const stash = new Map<string, string>()
const fakeStorage = {
  getItem: (k: string) => stash.get(k) ?? null,
  setItem: (k: string, v: string) => void stash.set(k, v),
  removeItem: (k: string) => void stash.delete(k),
}

describe('visual choice', () => {
  afterEach(() => {
    stash.clear()
    Reflect.deleteProperty(globalThis, 'localStorage')
  })

  it('is not plant-only on the web (tests run outside the Android app)', () => {
    expect(plantOnly()).toBe(false)
  })

  it('the Android app always shows the plant, whatever was saved', () => {
    Object.assign(globalThis, { localStorage: fakeStorage })
    stash.set('pv.tripVisual', 'tunnel')
    expect(loadTripVisual(true)).toBe('garden')
    expect(loadTripVisual(false)).toBe('tunnel')
  })

  it('the web defaults to the planets', () => {
    expect(loadTripVisual(false)).toBe('planets')
  })
})
