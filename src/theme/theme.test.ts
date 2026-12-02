import { describe, expect, it } from 'vitest'
import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  initialTheme,
  nextTheme,
  parseTheme,
  saveTheme,
} from './theme'

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    data,
  }
}

describe('theme', () => {
  it('defaults to night', () => {
    expect(DEFAULT_THEME).toBe('night')
    expect(initialTheme(null)).toBe('night')
    expect(initialTheme(memoryStore())).toBe('night')
  })

  it('rejects unknown stored values', () => {
    expect(parseTheme('sepia')).toBe('night')
    expect(parseTheme(undefined)).toBe('night')
    expect(initialTheme(memoryStore({ [THEME_STORAGE_KEY]: 'nope' }))).toBe('night')
  })

  it('remembers a saved choice', () => {
    const store = memoryStore()
    saveTheme('day', store)
    expect(store.data.get(THEME_STORAGE_KEY)).toBe('day')
    expect(initialTheme(store)).toBe('day')
  })

  it('toggles between the two themes', () => {
    expect(nextTheme('night')).toBe('day')
    expect(nextTheme('day')).toBe('night')
  })

  it('survives a store that throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    }
    expect(initialTheme(broken)).toBe('night')
    expect(() => saveTheme('day', broken)).not.toThrow()
  })
})
