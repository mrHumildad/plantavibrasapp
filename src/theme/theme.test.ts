import { describe, expect, it } from 'vitest'
import { DEFAULT_THEME, nextTheme } from './theme'

describe('theme', () => {
  it('defaults to night', () => {
    expect(DEFAULT_THEME).toBe('night')
  })

  it('toggles between the two themes', () => {
    expect(nextTheme('night')).toBe('day')
    expect(nextTheme('day')).toBe('night')
  })
})
