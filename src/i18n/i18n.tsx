import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { I18nContext, STRINGS, useLang } from './context'
import { LANGS, loadLang, saveLang, type Lang } from './lang'

/** Holds the language (Catalan by default, `pv.lang`) and keeps `<html lang>` in step. */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => loadLang())
  const setLang = useCallback((next: Lang) => {
    setLangState(next)
    saveLang(next)
  }, [])
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  const value = useMemo(() => ({ lang, t: STRINGS[lang], setLang }), [lang, setLang])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

/** CA · ES · IT · EN, pinned top right of the home screen. */
export function LangToggle() {
  const { lang, t, setLang } = useLang()
  return (
    <div className="lang-toggle" role="radiogroup" aria-label={t.langToggle} onClick={(e) => e.stopPropagation()}>
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          lang={l}
          aria-checked={lang === l}
          aria-label={STRINGS[l].langName}
          className={`lang-opt${lang === l ? ' is-on' : ''}`}
          onClick={() => setLang(l)}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
