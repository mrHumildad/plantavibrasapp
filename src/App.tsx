import { useCallback, useState } from 'react'
import { toneForPoint } from './audio/tone.ts'
import { usesHeadphones, type CheckInResult } from './checkin/scoring.ts'
import { DEST_LABEL } from './checkin/questions.ts'
import { loadProfile, saveProfile, heavyScreen, type Profile } from './checkin/profile.ts'
import { Aura } from './components/Aura.tsx'
import { Wordmark } from './components/Wordmark.tsx'
import { CheckInScreen } from './screens/CheckInScreen.tsx'
import { CheckInSummary } from './screens/CheckInSummary.tsx'
import { ListenScreen } from './screens/ListenScreen.tsx'
import { createPacerPlan, pacerRecommended } from './breath/pacer.ts'
import { RecheckScreen } from './screens/RecheckScreen.tsx'
import { SafetyScreen } from './screens/SafetyScreen.tsx'
import { HomeScreen } from './screens/HomeScreen.tsx'
import { HistoryScreen } from './screens/HistoryScreen.tsx'
import {
  addCheckIn,
  addTrip,
  clearHistory,
  deleteEntry,
  loadHistory,
  resultOf,
  setLastTripAfter,
  type HistoryEntry,
} from './history/history.ts'
import { loadFirstListen, saveFirstListen, type FirstListen } from './safety/firstListen.ts'
import { applyTheme, initialTheme, nextTheme, saveTheme, type Theme } from './theme/theme.ts'
import { createTripPlan } from './trip/tripPlan.ts'
import { scapeFromPoint, type Feeds, type Scape } from './scape/scape.ts'
import {
  buildScapes as buildPersonalScapes,
  DESTINATION_BREATH_BPM,
  LANDSCAPE_PRESETS,
  pacerStartFromAnswers,
  personalize,
  tripOptions,
  visualOptions,
} from './scape/personalize.ts'
import { seedFrom } from './scape/random.ts'
import { SoundLab } from './screens/SoundLab.tsx'
import { PlaceCard } from './components/PlaceCard.tsx'
import type { Coords } from './place/coords.ts'
import type { WeatherReading } from './place/metNorway.ts'
import { feedsFromPlace, withRealDaylight } from './place/placeFeeds.ts'
import './App.css'

type Stage = 'home' | 'history' | 'checkin' | 'summary' | 'trip' | 'recheck'

/**
 * Splash → (first launch: safety) → menu.
 * Menu: Test = check in → route → trip → re-check; Vibrate = straight to the
 * trip with the last check-in (or the test, if there is none yet).
 * Every check-in, its trips and re-checks go to the on-device history
 * (history.ts), which the person can review and delete from the menu.
 */
export default function App() {
  const [theme, setTheme] = useState<Theme>(initialTheme)
  const [firstListen, setFirstListen] = useState<FirstListen>(() => loadFirstListen())
  const [stage, setStage] = useState<Stage>('home')
  const [splash, setSplash] = useState(true)
  const endSplash = useCallback(() => setSplash(false), [])
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory())
  // The check-in the next trip uses: the newest one, or one picked in History.
  const [entryId, setEntryId] = useState<string | null>(() => history[0]?.id ?? null)
  const [checkIn, setCheckIn] = useState<CheckInResult | null>(() => (history[0] ? resultOf(history[0]) : null))
  // A new key remounts screens, so each trip gets a fresh engine and check.
  const [round, setRound] = useState(0)
  // Profile questions (asked once, kept on the device). null = never asked.
  const [profile, setProfile] = useState<Profile | null>(() => loadProfile())
  // Two lalluvia-style sounds for the trip (questions v2): A from the inner
  // weather, B from the landscape. `feeds` is A's weather, for the sound lab.
  const [feeds, setFeeds] = useState<Feeds | null>(null)
  const [scapes, setScapes] = useState<{ a: Scape; b: Scape } | null>(null)

  function buildScapes(result: CheckInResult, liveB: Feeds | null = null) {
    const built = buildPersonalScapes(result, profile, liveB)
    setFeeds(built.feedsA)
    setScapes({ a: built.a, b: built.b })
    return { a: built.a, b: built.b }
  }

  /**
   * The person shared their place: its live weather replaces the landscape's
   * weather in B (until each landscape links to a real Place). Without a
   * reading, B keeps the landscape's rain and wind under the real sun.
   */
  function applyPlace(result: CheckInResult, coords: Coords, weather: WeatherReading | null) {
    const now = new Date()
    const preset = { ...LANDSCAPE_PRESETS[result.answers.landscape].feeds, tension: 0 }
    buildScapes(result, weather ? feedsFromPlace(coords, weather, 0, now) : withRealDaylight(preset, coords, now))
  }

  function toggleTheme() {
    const next = nextTheme(theme)
    setTheme(next)
    applyTheme(next)
    saveTheme(next)
  }

  function restart() {
    setScapes(null)
    setFeeds(null)
    setStage('checkin')
    setRound((r) => r + 1)
  }

  function goHome() {
    setStage('home')
    setRound((r) => r + 1)
  }

  /** Vibrate: reuse the last check-in, or take the test if there is none. */
  function vibrate(result: CheckInResult | null = checkIn, id: string | null = entryId) {
    if (!result) return restart()
    setCheckIn(result)
    setEntryId(id)
    buildScapes(result)
    setRound((r) => r + 1)
    setStage('trip')
  }

  /** After a delete, the next Vibrate uses the newest check-in left. */
  function afterDelete(next: HistoryEntry[]) {
    setHistory(next)
    if (entryId && !next.some((e) => e.id === entryId)) {
      setEntryId(next[0]?.id ?? null)
      setCheckIn(next[0] ? resultOf(next[0]) : null)
    }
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

  if (stage === 'history' && firstListen.done) {
    return (
      <Aura>
        <header className="home-top">
          <span className="pv-label">History</span>
          <span className="home-top-actions">
            <button type="button" className="pv-quiet" onClick={goHome}>
              Menu
            </button>
            {themeToggle}
          </span>
        </header>
        <HistoryScreen
          entries={history}
          onVibrate={(e) => vibrate(resultOf(e), e.id)}
          onDelete={(id) => afterDelete(deleteEntry(history, id))}
          onClear={() => afterDelete(clearHistory())}
        />
      </Aura>
    )
  }

  if (stage === 'home' || !firstListen.done) {
    return (
      <Aura>
        <HomeScreen
          splash={splash}
          onSplashDone={endSplash}
          lastCheckIn={checkIn}
          onTest={restart}
          onVibrate={() => vibrate()}
          onHistory={() => setStage('history')}
          topBar={
            <header className="home-top">
              <span className="pv-label">v{__APP_VERSION__}</span>
              {themeToggle}
            </header>
          }
          gate={
            firstListen.done ? undefined : (
              <div className="first-launch">
                <Wordmark />
                <SafetyScreen onAccept={() => setFirstListen(saveFirstListen(firstListen.gainDb))} />
              </div>
            )
          }
        />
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
      ...tripOptions(checkIn, profile),
    })
    const pacerStart = pacerStartFromAnswers(checkIn.answers)
    return (
      <ListenScreen
        key={round}
        plan={{
          tone: toneForPoint(checkIn.start),
          minutes: checkIn.answers.minutes,
          speakerOnly: !usesHeadphones(checkIn.answers),
          route,
          scapes: scapes ?? buildPersonalScapes(checkIn, profile),
          seed: seedFrom(checkIn.completedAt),
          pacer: createPacerPlan(route, pacerStart ?? undefined, DESTINATION_BREATH_BPM[checkIn.destination.id]),
          pacerOn: pacerRecommended(checkIn.factors, checkIn.destination.id),
        }}
        look={visualOptions(checkIn, profile)}
        destinationLabel={destLabel}
        onSessionEnd={() => entryId && setHistory((h) => addTrip(h, entryId))}
        onArrive={() => setStage('recheck')}
        onHome={goHome}
        initialGainDb={firstListen.gainDb}
        onGainCommit={(db) => setFirstListen(saveFirstListen(db))}
      />
    )
  }

  return (
    <Aura quadrant={stage === 'summary' && checkIn ? checkIn.startQuadrant : undefined}>
      <header className="home-top">
        <span className="pv-label">{stage === 'recheck' ? 'Arrived' : 'Check in'}</span>
        <span className="home-top-actions">
          {stage !== 'recheck' && (
            <button type="button" className="pv-quiet" onClick={goHome}>
              Menu
            </button>
          )}
          {themeToggle}
        </span>
      </header>
      {stage === 'recheck' && checkIn ? (
        <RecheckScreen
          checkIn={checkIn}
          destinationLabel={destLabel}
          onAgain={goHome}
          onResult={(after) => entryId && setHistory((h) => setLastTripAfter(h, entryId, after))}
        />
      ) : stage === 'summary' && checkIn ? (
        <CheckInSummary
          result={checkIn}
          onStart={() => setStage('trip')}
          onRedo={restart}
          profile={profile}
          eyesClosed={heavyScreen(profile)}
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
                // Lab: edit A's weather by hand; B stays as built.
                setFeeds(f)
                const a = personalize(scapeFromPoint(checkIn.start, f), { answers: checkIn.answers, profile }, 'A')
                setScapes({ a, b: scapes.b })
              }}
            />
          )}
        </CheckInSummary>
      ) : (
        <CheckInScreen
          key={round}
          askProfile={profile === null}
          onDone={(result, asked) => {
            if (asked) setProfile(saveProfile(asked))
            const built = buildPersonalScapes(result, asked ?? profile)
            setFeeds(built.feedsA)
            setScapes({ a: built.a, b: built.b })
            setCheckIn(result)
            setEntryId(result.completedAt)
            setHistory((h) => addCheckIn(h, result))
            setStage('summary')
          }}
        />
      )}
    </Aura>
  )
}
