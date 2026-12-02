/**
 * Night / Day theme. Night (forest ground) is the app's default; Day mirrors
 * the website's mist page. The choice is a display preference, not health
 * data, so it may live in localStorage.
 */

export type Theme = 'night' | 'day'

export const DEFAULT_THEME: Theme = 'night'
export const THEME_STORAGE_KEY = 'pv.theme'

/** Status-bar / browser chrome colour per theme (the `ground` token). */
export const THEME_COLOR: Record<Theme, string> = {
  night: '#032201',
  day: '#F0F4ED',
}

export function parseTheme(value: unknown): Theme {
  return value === 'day' || value === 'night' ? value : DEFAULT_THEME
}

export function nextTheme(theme: Theme): Theme {
  return theme === 'night' ? 'day' : 'night'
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

/** The stored preference, or Night. Ignores the OS scheme on purpose. */
export function initialTheme(store: KeyValueStore | null = safeStorage()): Theme {
  try {
    return parseTheme(store?.getItem(THEME_STORAGE_KEY))
  } catch {
    return DEFAULT_THEME
  }
}

export function saveTheme(theme: Theme, store: KeyValueStore | null = safeStorage()) {
  try {
    store?.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Private mode or quota: the preference simply is not remembered.
  }
}

/** Sets `data-theme` on <html> and keeps the browser chrome colour in step. */
export function applyTheme(theme: Theme, doc: Document = document) {
  doc.documentElement.dataset.theme = theme
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
}
