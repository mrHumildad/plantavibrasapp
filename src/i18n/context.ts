import { createContext, useContext } from 'react'
import { ca } from './ca'
import { en, type Strings } from './en'
import { es } from './es'
import { it } from './it'
import type { Lang } from './lang'

export type { Strings } from './en'
export type { Lang } from './lang'

export const STRINGS: Record<Lang, Strings> = { ca, es, it, en }

export interface I18n {
  lang: Lang
  t: Strings
  setLang: (lang: Lang) => void
}

export const I18nContext = createContext<I18n>({ lang: 'en', t: en, setLang: () => {} })

/** The current language's strings. */
export function useT(): Strings {
  return useContext(I18nContext).t
}

export function useLang(): I18n {
  return useContext(I18nContext)
}
