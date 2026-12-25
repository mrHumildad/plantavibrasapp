import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import type { Profile } from '../checkin/profile'
import { forestAir, forestPlants } from '../forest/forest'
import { markSeen, readSeen, shouldAnimate } from '../forest/growth'
import type { HistoryEntry } from '../history/history'
import { useT } from '../i18n/context'

// Three.js is only fetched when the forest opens.
const ForestCanvas = lazy(() => import('../components/ForestCanvas').then((m) => ({ default: m.ForestCanvas })))

interface ForestScreenProps {
  entries: HistoryEntry[]
  profile: Profile | null
  onHome: () => void
  /** Debug (Mock 50): play the entrance every time, and never mark it seen. */
  replay?: boolean
}

function when(iso: string, locale: string) {
  return new Date(iso).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/**
 * My forest: every trip the person took stands here as the plant it grew,
 * oldest in the middle. Live 3D; tap a plant to see its trip.
 */
export function ForestScreen({ entries, profile, onHome, replay = false }: ForestScreenProps) {
  const t = useT()
  const f = t.forest
  const plants = useMemo(() => forestPlants(entries, profile), [entries, profile])
  const air = useMemo(() => forestAir(entries, profile), [entries, profile])
  // Once per new trip: the newest plant rises and glows, the wood grows to its new age.
  const newestId = plants[plants.length - 1]?.id
  const [seen] = useState(readSeen)
  const entrance = replay || shouldAnimate(newestId, seen, plants.length)
  useEffect(() => {
    if (!replay && newestId) markSeen(newestId)
  }, [replay, newestId])
  const [picked, setPicked] = useState<number | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const onPick = useCallback((i: number | null) => setPicked(i), [])
  const onUnavailable = useCallback(() => setUnavailable(true), [])
  const plant = picked !== null ? plants[picked] : undefined

  return (
    <div className="forest">
      {plants.length > 0 && !unavailable && (
        <Suspense fallback={null}>
          <ForestCanvas plants={plants} air={air} onPick={onPick} onUnavailable={onUnavailable} entrance={entrance} />
        </Suspense>
      )}
      <header className="forest-top">
        <h1 className="summary-title forest-title">{f.title}</h1>
        {plants.length > 0 && <p className="pv-small">{f.count(plants.length)}</p>}
      </header>

      {plants.length === 0 ? (
        <p className="pv-small forest-empty">{f.empty}</p>
      ) : unavailable ? (
        <p className="pv-small forest-empty">{f.unavailable}</p>
      ) : null}

      <footer className="forest-bottom">
        {plant ? (
          <div className="forest-card" role="status">
            <span className="pv-label">{t.dest[plant.destination]}</span>
            <span className="pv-small">{when(plant.at, t.locale)}</span>
            <span className="pv-small">
              {plant.efficiency !== undefined ? f.result(Math.round(plant.efficiency * 100)) : f.noResult}
            </span>
            <button type="button" className="pv-quiet" onClick={() => setPicked(null)}>
              {f.close}
            </button>
          </div>
        ) : (
          plants.length > 0 && !unavailable && <p className="pv-small forest-hint">{f.hint}</p>
        )}
        <button type="button" className="pv-primary forest-home" onClick={onHome}>
          {t.common.home}
        </button>
      </footer>
    </div>
  )
}
