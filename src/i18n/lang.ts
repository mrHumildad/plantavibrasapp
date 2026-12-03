/**
 * UI language. Catalan is the default (the website's first language); the
 * choice is kept in `localStorage` as `pv.lang`. It is not health data.
 */

export type Lang = 'ca' | 'es' | 'it' | 'en'

/** In the order the toggle shows them. */
export const LANGS: readonly Lang[] = ['ca', 'es', 'it', 'en']
export const DEFAULT_LANG: Lang = 'ca'

const KEY = 'pv.lang'

export function isLang(x: unknown): x is Lang {
  return typeof x === 'string' && (LANGS as readonly string[]).includes(x)
}

export function loadLang(storage: Pick<Storage, 'getItem'> | null = safeStorage()): Lang {
  try {
    const v = storage?.getItem(KEY)
    return isLang(v) ? v : DEFAULT_LANG
  } catch {
    return DEFAULT_LANG
  }
}

export function saveLang(lang: Lang, storage: Pick<Storage, 'setItem'> | null = safeStorage()) {
  try {
    storage?.setItem(KEY, lang)
  } catch {
    // Private mode or full storage: the choice lasts this session only.
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
