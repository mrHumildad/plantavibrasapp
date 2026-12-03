import { DEST_LABEL } from '../checkin/questions'
import { useEffect, useState, type ReactNode } from 'react'
import type { CheckInResult } from '../checkin/scoring.ts'

/** How long the splash breathes before settling into the menu (tap skips). */
export const SPLASH_MS = 2800


interface HomeScreenProps {
  /** Start as the splash (app launch) or go straight to the menu. */
  splash: boolean
  onSplashDone: () => void
  /** Shown after the splash instead of the menu (first-launch safety). */
  gate?: ReactNode
  lastCheckIn: CheckInResult | null
  onTest: () => void
  onVibrate: () => void
  onHistory: () => void
  topBar: ReactNode
}

/**
 * Splash and main menu are one screen: the ((~)) mark breathes alone in the
 * centre, then the wordmark settles and the two choices fade in beneath it,
 * so the change is one continuous movement rather than a cut.
 * The breath is a slow scale and glow (≈ 15/min, no flashes, ≤ 3 Hz rule).
 */
export function HomeScreen({ splash, onSplashDone, gate, lastCheckIn, onTest, onVibrate, onHistory, topBar }: HomeScreenProps) {
  const [settled, setSettled] = useState(!splash)

  useEffect(() => {
    if (settled) return
    const t = window.setTimeout(() => {
      setSettled(true)
      onSplashDone()
    }, SPLASH_MS)
    return () => window.clearTimeout(t)
  }, [settled, onSplashDone])

  function skip() {
    if (settled) return
    setSettled(true)
    onSplashDone()
  }

  const last = lastCheckIn
    ? `Last check-in: ${DEST_LABEL[lastCheckIn.destination.id]} · ${lastCheckIn.answers.minutes} min · ${formatWhen(lastCheckIn.completedAt)}`
    : 'No check-in yet: Vibrate starts with the test.'

  return (
    <div className={`home ${settled ? 'is-settled' : 'is-splash'}`} onClick={skip}>
      <div className="home-bar" aria-hidden={!settled}>
        {topBar}
      </div>
      {settled && gate ? (
        <div className="home-gate">{gate}</div>
      ) : (
        <main className="home-center">
          <div className="pv-lockup home-lockup">
            <img className="pv-logo home-mark" src="/logo.png" alt="" width={764} height={346} />
            <h1 className="pv-wordmark home-wordmark">Plantavibras</h1>
          </div>
          <nav className="home-menu" aria-label="Main menu" aria-hidden={!settled}>
            <button type="button" className="pv-primary home-btn" onClick={onVibrate} tabIndex={settled ? 0 : -1}>
              Vibrate
            </button>
            <button type="button" className="pv-quiet home-btn" onClick={onTest} tabIndex={settled ? 0 : -1}>
              Test
            </button>
            <button type="button" className="pv-link home-history" onClick={onHistory} tabIndex={settled ? 0 : -1}>
              History
            </button>
            <p className="pv-small home-last">{last}</p>
          </nav>
        </main>
      )}
    </div>
  )
}

function formatWhen(iso: string): string {
  const d = new Date(iso)
  const today = new Date()
  const sameDay = d.toDateString() === today.toDateString()
  return sameDay
    ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}
