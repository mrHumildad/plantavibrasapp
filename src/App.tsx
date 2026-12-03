import { useState } from 'react'
import { toneForPoint } from './audio/tone.ts'
import type { CheckInResult } from './checkin/scoring.ts'
import { Aura } from './components/Aura.tsx'
import { Wordmark } from './components/Wordmark.tsx'
import { CheckInScreen } from './screens/CheckInScreen.tsx'
import { CheckInSummary } from './screens/CheckInSummary.tsx'
import { ListenScreen } from './screens/ListenScreen.tsx'
import { createPacerPlan, pacerRecommended } from './breath/pacer.ts'
import { RecheckScreen } from './screens/RecheckScreen.tsx'
import { SafetyScreen } from './screens/SafetyScreen.tsx'
import { loadFirstListen, saveFirstListen, type FirstListen } from './safety/firstListen.ts'
import { applyTheme, initialTheme, nextTheme, saveTheme, type Theme } from './theme/theme.ts'
import { createTripPlan } from './trip/tripPlan.ts'
import { DESTINATION_TENSION, mockFeeds, scapeFromPoint, type Feeds, type Scape } from './scape/scape.ts'
import { seedFrom } from './scape/random.ts'
import { SoundLab } from './screens/SoundLab.tsx'
import { PlaceCard } from './components/PlaceCard.tsx'
import type { Coords } from './place/coords.ts'
import type { WeatherReading } from './place/metNorway.ts'
import { feedsFromPlace, withRealDaylight } from './place/placeFeeds.ts'
import './App.css'

type Stage = 'checkin' | 'summary' | 'trip' | 'recheck'

const DEST_LABEL = { calm: 'Calm', focus: 'Focus', energy: 'Energy', sleep: 'Sleep' } as const

/**
 * Ritual: (first launch: safety) → check in → route → trip → re-check.
 * Check-in answers stay in memory only: they are mood data and are not stored
 * until consent and on-device storage are designed.
 */
export default function App() {
  const [theme, setTheme] = useState<Theme>(initialTheme)
  const [firstListen, setFirstListen] = useState<FirstListen>(() => loadFirstListen())
  const [stage, setStage] = useState<Stage>('checkin')
  const [checkIn, setCheckIn] = useState<CheckInResult | null>(null)
  // A new key remounts screens, so each trip gets a fresh engine and check.
  const [round, setRound] = useState(0)
  // Two lalluvia-style sounds for the trip. Feeds are mock until the person
  // shares their location (PlaceCard); then rain, wind and daylight are real.
  const [feeds, setFeeds] = useState<Feeds | null>(null)
  const [scapes, setScapes] = useState<{ a: Scape; b: Scape } | null>(null)

  function buildScapes(result: CheckInResult, f: Feeds) {
    return {
      a: scapeFromPoint(result.start, f),
      b: scapeFromPoint(result.destination.point, { ...f, tension: DESTINATION_TENSION[result.destination.id] }),
    }
  }

  /** Real feeds from where the person is; replaces the mock weather. */
  function applyPlace(result: CheckInResult, coords: Coords, weather: WeatherReading | null) {
    const now = new Date()
    const f = weather
      ? feedsFromPlace(coords, weather, result.factors.ta, now)
      : withRealDaylight(feeds ?? mockFeeds(result.factors.ta, now), coords, now)
    setFeeds(f)
    setScapes(buildScapes(result, f))
  }

  function toggleTheme() {
    const next = nextTheme(theme)
    setTheme(next)
    applyTheme(next)
    saveTheme(next)
  }

  function restart() {
    setCheckIn(null)
    setScapes(null)
    setFeeds(null)
    setStage('checkin')
    setRound((r) => r + 1)
  }

  const themeToggle = (
    <button
      type="button"
      className="pv-quiet"
      onClick={toggleTheme}
      aria-label={theme === 'night' ? 'Switch to Day theme' : 'Switch to Night theme'}
    >
      {theme === 'night' ? 'Day' : 'Night'}
    </button>
  )

  if (!firstListen.done) {
    return (
      <Aura>
        <header className="home-top">
          <span className="pv-label">v{__APP_VERSION__}</span>
          {themeToggle}
        </header>
        <div className="first-launch">
          <Wordmark />
          <SafetyScreen onAccept={() => setFirstListen(saveFirstListen(firstListen.gainDb))} />
        </div>
      </Aura>
    )
  }

  const destLabel = checkIn ? DEST_LABEL[checkIn.destination.id] : ''

  if (stage === 'trip' && checkIn) {
    const route = createTripPlan({
      start: checkIn.start,
      destination: checkIn.destination.point,
      minutes: checkIn.answers.minutes,
      control: checkIn.factors.d,
    })
    return (
      <ListenScreen
        key={round}
        plan={{
          tone: toneForPoint(checkIn.start),
          minutes: checkIn.answers.minutes,
          speakerOnly: !checkIn.answers.headphones,
          route,
          scapes: scapes ?? buildScapes(checkIn, mockFeeds(checkIn.factors.ta)),
          seed: seedFrom(checkIn.completedAt),
          pacer: createPacerPlan(route),
          pacerOn: pacerRecommended(checkIn.factors, checkIn.destination.id),
        }}
        destinationLabel={destLabel}
        onCheckIn={restart}
        onArrive={() => setStage('recheck')}
        initialGainDb={firstListen.gainDb}
        onGainCommit={(db) => setFirstListen(saveFirstListen(db))}
        themeToggle={themeToggle}
      />
    )
  }

  return (
    <Aura quadrant={stage === 'summary' && checkIn ? checkIn.startQuadrant : undefined}>
      <header className="home-top">
        <span className="pv-label">{stage === 'recheck' ? 'Arrived' : 'Check in'}</span>
        {themeToggle}
      </header>
      {stage === 'recheck' && checkIn ? (
        <RecheckScreen checkIn={checkIn} destinationLabel={destLabel} onAgain={restart} />
      ) : stage === 'summary' && checkIn ? (
        <CheckInSummary
          result={checkIn}
          onStart={() => setStage('trip')}
          onRedo={restart}
          place={<PlaceCard onPlace={(coords, weather) => applyPlace(checkIn, coords, weather)} />}
        >
          {scapes && feeds && (
            <SoundLab
              a={scapes.a}
              b={scapes.b}
              aLabel="start"
              bLabel={destLabel}
              onChange={(a, b) => setScapes({ a, b })}
              feeds={feeds}
              onFeeds={(f) => {
                setFeeds(f)
                setScapes(buildScapes(checkIn, f))
              }}
            />
          )}
        </CheckInSummary>
      ) : (
        <CheckInScreen
          key={round}
          onDone={(result) => {
            const f = mockFeeds(result.factors.ta)
            setFeeds(f)
            setScapes(buildScapes(result, f))
            setCheckIn(result)
            setStage('summary')
          }}
        />
      )}
    </Aura>
  )
}
