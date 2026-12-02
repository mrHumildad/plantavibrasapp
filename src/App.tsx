import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import './App.css'
import { CircumplexGraph, type AffectPoint } from './CircumplexGraph'
import { HearingScreen } from './HearingScreen'
import { MicPanel, type AnalyzedMeta } from './MicPanel'
import {
  BEAT_MAX_HZ,
  BEAT_MIN_HZ,
  CARRIER_MAX_HZ,
  CARRIER_MIN_HZ,
  UNVERIFIED_GAIN_CAP_DB,
  USER_GAIN_MAX_DB,
  USER_GAIN_MIN_DB,
  type PlaybackMode,
} from './audio/engine'
import { useAudioEngine } from './audio/useAudioEngine'
import { toneForPoint } from './tone'
import { addBaselineSession, zCoordinates } from './audio/baseline'
import type { VoiceAnalysis } from './audio/voiceAnalysis'
import {
  appendSession,
  defaultStore,
  loadBaseline,
  loadSafety,
  makeSession,
  saveBaseline,
  saveSafety,
  type KeyValueStore,
  type SafetyState,
} from './audio/persistence'
import {
  SELECTABLE_SESSION_MINUTES,
  SESSION_FADE_SECONDS,
} from './session/sessionClock'

const TripView = lazy(() => import('./TripView'))

type TripDirection = 'pick-voice' | 'voice-pick'
type ToneSource = 'pick' | 'voice' | 'trip' | null

function formatTripDuration(seconds: number) {
  if (seconds < 60) {
    return `${seconds} s`
  }
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return `${minutes}:${String(rest).padStart(2, '0')}`
}

function formatClock(seconds: number) {
  const total = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(total / 60)
  return `${minutes}:${String(total % 60).padStart(2, '0')}`
}

function App() {
  const store: KeyValueStore | null = useMemo(() => defaultStore(), [])

  const [safety, setSafety] = useState<SafetyState>(() => loadSafety(store))
  const {
    isPlaying,
    error,
    headphoneCheck,
    testHeadphones,
    confirmHeadphones,
    start,
    stop,
    carrierHz,
    beatHz,
    setCarrierHz,
    setBeatHz,
    setTone,
    userGainDb,
    muted,
    session,
    sessionMinutes,
    setUserGain,
    toggleMute,
    setSessionMinutes,
    newSession,
    endSession,
  } = useAudioEngine()
  const [pickedPoint, setPickedPoint] = useState<AffectPoint | null>(null)
  const [voicePoint, setVoicePoint] = useState<AffectPoint | null>(null)
  const [tripDurationSeconds, setTripDurationSeconds] = useState(30)
  const [toneSource, setToneSource] = useState<ToneSource>(null)
  const [baselineStatus, setBaselineStatus] = useState<string | null>(null)

  const ready = headphoneCheck === 'passed' || headphoneCheck === 'monaural'
  const mode: PlaybackMode = headphoneCheck === 'passed' ? 'binaural' : 'monaural'
  const modeName = mode === 'binaural' ? 'Binaural beat' : 'Monaural beat'
  const gainCapDb = safety.hearingAcknowledged
    ? USER_GAIN_MAX_DB
    : UNVERIFIED_GAIN_CAP_DB

  // Apply the stored level once the engine exists.
  useEffect(() => {
    setUserGain(safety.gainDb)
    // The stored level is applied once on mount; later changes go through the
    // slider handler so they also persist.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function applyTone(point: AffectPoint | null, source: ToneSource) {
    if (!point) {
      return
    }
    const tone = toneForPoint(point)
    setCarrierHz(tone.carrierHz)
    setBeatHz(tone.beatHz)
    setToneSource(source)
  }

  const [tripDirection, setTripDirection] = useState<TripDirection | null>(null)
  const canTrip = pickedPoint !== null && voicePoint !== null

  async function openTrip(direction: TripDirection) {
    if (!pickedPoint || !voicePoint) {
      return
    }
    // A trip is meant to be heard, so start playback first if it is stopped.
    if (!isPlaying && !(await start())) {
      return
    }
    setTripDirection(direction)
  }

  function closeTrip() {
    setTripDirection(null)
    void stop()
  }

  function handleTripPlaying(playing: boolean) {
    void (playing ? start() : stop())
  }

  function handleAnalyzed(analysis: VoiceAnalysis, meta: AnalyzedMeta) {
    // The dev simulator has no microphone signature: show its coordinate but
    // never write it into the person's baseline.
    if (meta.fingerprint === null) {
      setVoicePoint(analysis.coordinates)
      setBaselineStatus('Dev simulation — nothing stored in your baseline.')
      return
    }

    const previous = loadBaseline(store, meta.fingerprint)
    const result = zCoordinates(analysis.features, previous)
    const degraded = meta.processingActive || analysis.confidence < 0.5

    const excluded = degraded
      ? ' This take is kept out of your baseline.'
      : ''

    if (result.status === 'ok') {
      setVoicePoint(result.coordinates)
      setBaselineStatus(
        `Compared with your own recent sessions (${previous.sessions.length} stored).${excluded}`,
      )
    } else {
      setVoicePoint(null)
      const stored = Math.min(
        previous.sessions.length + (degraded ? 0 : 1),
        result.required,
      )
      setBaselineStatus(
        (stored >= result.required
          ? 'Baseline complete. Your next session will be compared with it.'
          : `Building your baseline: ${stored} of ${result.required} sessions stored. No score yet.`) +
          excluded,
      )
    }

    if (!degraded) {
      saveBaseline(store, addBaselineSession(previous, analysis.features))
    }

    appendSession(
      store,
      makeSession({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        createdAt: Date.now(),
        fingerprint: meta.fingerprint,
        source: 'voice',
        features: analysis.features,
        coordinates:
          result.status === 'ok' ? result.coordinates : analysis.coordinates,
        confidence: analysis.confidence,
        degraded,
      }),
    )
  }

  function handleGainChange(db: number) {
    setUserGain(db)
    const next = { ...safety, gainDb: db }
    setSafety(next)
    saveSafety(store, next)
  }

  return (
    <main className="app">
      <header className="brand">
        <div
          className="brand-logo"
          role="img"
          aria-label="Plantavibras logo placeholder"
        >
          <svg
            className="logo-mark"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 21V10.5" />
            <path d="M12 10.5C12 6.6 14.6 4 18.5 4c0 3.9-2.6 6.5-6.5 6.5Z" />
            <path d="M12 14.5C8.6 14.5 6 12 6 8.2c3.4 0 6 2.4 6 6.3Z" />
            <path d="M8.5 20.5h7" opacity="0.5" />
          </svg>
        </div>
        <div className="brand-text">
          <p className="brand-kicker">Adaptive vibrational audio</p>
          <h1>Plantavibras</h1>
          <p className="brand-version">v{__APP_VERSION__}</p>
        </div>
      </header>

      {!safety.hearingAcknowledged && (
        <HearingScreen
          initialGainDb={safety.gainDb}
          maxGainDb={gainCapDb}
          onAccept={(gainDb) => {
            const next: SafetyState = {
              hearingAcknowledged: true,
              gainDb,
              acknowledgedAt: Date.now(),
            }
            setSafety(next)
            saveSafety(store, next)
            setUserGain(gainDb)
          }}
        />
      )}

      <section className="tone-panel session-panel">
        <h2>Session</h2>
        <div className="session-bar">
          <span className="session-bar__clock">
            {formatClock(session.elapsedSeconds)} /{' '}
            {formatClock(session.endSeconds)}
          </span>
          <label className="session-length">
            <span className="hint">Length</span>
            <select
              value={sessionMinutes}
              disabled={session.state === 'fading' || session.state === 'ended'}
              onChange={(event) => {
                const minutes = Number(event.target.value)
                setSessionMinutes(minutes)
                if (session.state !== 'idle') {
                  newSession(minutes)
                }
              }}
            >
              {SELECTABLE_SESSION_MINUTES.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes} min
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="secondary"
            disabled={session.state === 'idle' || session.state === 'ended'}
            onClick={endSession}
          >
            End session
          </button>
          <button
            type="button"
            className="secondary"
            disabled={session.state === 'running'}
            onClick={() => newSession()}
          >
            New session
          </button>
        </div>

        {session.softPromptDue && (
          <p className="session-banner">
            You have been listening for 40 minutes. A session stops at 60
            minutes; it may be a good moment to take a break.
          </p>
        )}

        {session.state === 'ended' && (
          <p className="session-banner warn">
            This session has ended and will not resume on its own. Start a new
            session when you are ready.
          </p>
        )}

        {session.state === 'fading' && (
          <p className="session-banner">
            Fading out over the last {SESSION_FADE_SECONDS} seconds.
          </p>
        )}

        <p className="hint">
          Default 20 minutes, a 20-second fade at the end, and a hard stop at 60
          minutes.
        </p>
      </section>

      <CircumplexGraph
        picked={pickedPoint}
        voice={voicePoint}
        onPick={(point) => setPickedPoint(point)}
        onApplyPicked={() => applyTone(pickedPoint, 'pick')}
        onApplyVoice={() => applyTone(voicePoint, 'voice')}
      />

      <MicPanel
        beforeCapture={stop}
        onAnalyzed={handleAnalyzed}
        baselineStatus={baselineStatus}
      />

      <section className="tone-panel">
        <h2>{ready ? modeName : 'Headphone check'}</h2>

        {toneSource && (
          <p className="badge source-badge">
            Tone from:{' '}
            {toneSource === 'pick'
              ? 'your pick'
              : toneSource === 'voice'
                ? 'the voice estimate'
                : 'the trip'}
          </p>
        )}

        {headphoneCheck === 'idle' && (
          <>
            <p className="hint">
              Binaural beats need headphones. A voice will say “left”, then
              “right”, one ear at a time.
            </p>
            <div className="actions">
              <button type="button" onClick={() => void testHeadphones()}>
                Test headphones
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => confirmHeadphones(false)}
              >
                Use monaural instead
              </button>
            </div>
          </>
        )}

        {headphoneCheck === 'testing' && (
          <p className="hint" role="status">
            Playing “left”, then “right”. Listen in both ears.
          </p>
        )}

        {headphoneCheck === 'prompt' && (
          <>
            <p className="hint">
              Did you hear “left” only in your left ear, and “right” only in
              your right ear?
            </p>
            <div className="actions">
              <button type="button" onClick={() => confirmHeadphones(true)}>
                Yes, verified
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => confirmHeadphones(false)}
              >
                No, use monaural
              </button>
            </div>
          </>
        )}

        {headphoneCheck === 'passed' && (
          <>
            <p className="badge">Headphones verified</p>
            <button
              type="button"
              className="secondary"
              onClick={() => void testHeadphones()}
            >
              Re-test headphones
            </button>
          </>
        )}

        {headphoneCheck === 'monaural' && (
          <>
            <p className="badge mono">Monaural beat mode</p>
            <p className="hint">
              One centred carrier with the beat applied as volume modulation.
              This is weaker than a binaural beat and is not equivalent.
            </p>
            <button
              type="button"
              className="secondary"
              onClick={() => void testHeadphones()}
            >
              Test headphones again
            </button>
          </>
        )}

        <label className="control">
          <span>
            Carrier
            <strong>{carrierHz} Hz</strong>
          </span>
          <input
            type="range"
            min={CARRIER_MIN_HZ}
            max={CARRIER_MAX_HZ}
            step={1}
            value={carrierHz}
            onChange={(event) => {
              setCarrierHz(Number(event.target.value))
              setToneSource(null)
            }}
          />
        </label>

        <label className="control">
          <span>
            Beat
            <strong>{beatHz} Hz</strong>
          </span>
          <input
            type="range"
            min={BEAT_MIN_HZ}
            max={BEAT_MAX_HZ}
            step={0.5}
            value={beatHz}
            onChange={(event) => {
              setBeatHz(Number(event.target.value))
              setToneSource(null)
            }}
          />
        </label>

        <label className="control">
          <span>
            Listening level
            <strong>{userGainDb} dB</strong>
          </span>
          <input
            type="range"
            min={USER_GAIN_MIN_DB}
            max={gainCapDb}
            step={1}
            value={Math.min(userGainDb, gainCapDb)}
            onChange={(event) => handleGainChange(Number(event.target.value))}
          />
        </label>

        {mode === 'binaural' ? (
          <p className="channels">
            L {(carrierHz - beatHz / 2).toFixed(1)} Hz · R{' '}
            {(carrierHz + beatHz / 2).toFixed(1)} Hz
          </p>
        ) : (
          <p className="channels">
            Mono {carrierHz} Hz · volume modulation at {beatHz} Hz
          </p>
        )}

        <div className="actions">
          <button
            type="button"
            disabled={!ready}
            onClick={() => {
              void (isPlaying ? stop() : start())
            }}
          >
            {isPlaying ? 'Stop' : ready ? `Start ${mode}` : 'Start'}
          </button>
          <button
            type="button"
            className="secondary"
            aria-pressed={muted}
            onClick={toggleMute}
          >
            {muted ? 'Unmute' : 'Mute'}
          </button>
        </div>

        <p className="status" role="status">
          {error ??
            (isPlaying
              ? 'Playing'
              : ready
                ? 'Stopped'
                : 'Headphone check required')}
        </p>

        <div className="trip-controls">
          <h3>Trip</h3>
          <p className="hint">
            Starts audio if needed, then opens the full-screen trip between the
            two tones.
          </p>
          <div className="actions">
            <button
              type="button"
              disabled={!canTrip}
              onClick={() => void openTrip('pick-voice')}
            >
              Pick → voice
            </button>
            <button
              type="button"
              disabled={!canTrip}
              onClick={() => void openTrip('voice-pick')}
            >
              Voice → pick
            </button>
          </div>
          <label className="control">
            <span>
              Trip duration
              <strong>{formatTripDuration(tripDurationSeconds)}</strong>
            </span>
            <input
              type="range"
              min={5}
              max={300}
              step={5}
              value={tripDurationSeconds}
              onChange={(event) =>
                setTripDurationSeconds(Number(event.target.value))
              }
            />
          </label>
        </div>
      </section>

      {tripDirection &&
        pickedPoint &&
        voicePoint &&
        createPortal(
          <Suspense fallback={null}>
            <TripView
              pick={pickedPoint}
              voice={voicePoint}
              initialReversed={tripDirection === 'voice-pick'}
              durationSec={tripDurationSeconds}
              muted={muted}
              onToggleMute={toggleMute}
              onClose={closeTrip}
              onTelemetry={(t) => {
                setTone(t.carrierHz, t.beatHz)
                setToneSource('trip')
              }}
              onPlayingChange={handleTripPlaying}
            />
          </Suspense>,
          document.body,
        )}
    </main>
  )
}

export default App
