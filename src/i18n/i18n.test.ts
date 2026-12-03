import { describe, expect, it } from 'vitest'
import { DEFAULT_LANG, LANGS, isLang, loadLang, saveLang } from './lang'
import { ca } from './ca'
import { en, type Strings } from './en'
import { es } from './es'
import { it as itStrings } from './it'

const ALL: Record<string, Strings> = { ca, es, it: itStrings, en }

/** Every leaf path of a strings object, with its type. */
function leaves(o: unknown, path = ''): [string, string][] {
  if (typeof o === 'function') return [[path, 'function']]
  if (Array.isArray(o)) return [[path, `array:${o.length}`]]
  if (o && typeof o === 'object') return Object.entries(o).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k))
  return [[path, typeof o]]
}

describe('language choice', () => {
  it('defaults to Catalan and offers CA, ES, IT, EN in that order', () => {
    expect(DEFAULT_LANG).toBe('ca')
    expect(LANGS).toEqual(['ca', 'es', 'it', 'en'])
  })

  it('round-trips through storage and ignores junk', () => {
    const store = new Map<string, string>()
    const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }
    expect(loadLang(s)).toBe('ca')
    saveLang('it', s)
    expect(loadLang(s)).toBe('it')
    store.set('pv.lang', 'fr')
    expect(loadLang(s)).toBe('ca')
    expect(isLang('es')).toBe(true)
    expect(isLang('EN')).toBe(false)
  })

  it('survives storage that throws', () => {
    const bad = {
      getItem: () => {
        throw new Error('blocked')
      },
    }
    expect(loadLang(bad)).toBe('ca')
  })
})

describe('strings', () => {
  const ref = leaves(en)

  for (const [lang, strings] of Object.entries(ALL)) {
    it(`${lang} has every key, with the same shape as English`, () => {
      expect(leaves(strings)).toEqual(ref)
    })

    it(`${lang} has no empty strings`, () => {
      const empty = leaves(strings).filter(([p]) => {
        const v = p.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], strings)
        return typeof v === 'string' && v.trim() === ''
      })
      expect(empty).toEqual([])
    })

    it(`${lang} pluralises knots and counts`, () => {
      expect(strings.knots(0)).not.toMatch(/^0 /)
      expect(strings.knots(1)).toMatch(/^1 /)
      expect(strings.knots(3)).toMatch(/^3 /)
      expect(strings.history.count(1, 2)).toMatch(/^1 .* 2 /)
    })
  }
})
