/**
 * Night / Day theme. Night (forest ground) is the app's default and every
 * launch starts in it; Day mirrors the website's mist page and lasts only for
 * the session. The OS colour scheme is ignored on purpose.
 */

export type Theme = 'night' | 'day'

export const DEFAULT_THEME: Theme = 'night'

/** Status-bar / browser chrome colour per theme (the `ground` token). */
export const THEME_COLOR: Record<Theme, string> = {
  night: '#032201',
  day: '#F0F4ED',
}

export function nextTheme(theme: Theme): Theme {
  return theme === 'night' ? 'day' : 'night'
}

/** Sets `data-theme` on <html> and keeps the browser chrome colour in step. */
export function applyTheme(theme: Theme, doc: Document = document) {
  doc.documentElement.dataset.theme = theme
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
}
