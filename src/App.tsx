import { lazy, Suspense, useState } from 'react'
import { createPortal } from 'react-dom'
import './App.css'
import { CircumplexGraph, type AffectPoint } from './CircumplexGraph'
import { MicPanel } from './MicPanel'
import {
  BEAT_MAX_HZ,
  BEAT_MIN_HZ,
  CARRIER_MAX_HZ,
  CARRIER_MIN_HZ,
  type PlaybackMode,
} from './audio/engine'
import { useAudioEngine } from './audio/useAudioEngine'
import { toneForPoint } from './tone'

const TripView = lazy(() => import('./TripView'))

type TripDirection = 'pick-voice' | 'voice-pick'

function formatTripDuration(seconds: number) {
  if (seconds < 60) {
    return `${seconds} s`
  }
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return `${minutes}:${String(rest).padStart(2, '0')}`
}

function App() {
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
  } = useAudioEngine()
  const [pickedPoint, setPickedPoint] = useState<AffectPoint | null>(null)
  const [voicePoint, setVoicePoint] = useState<AffectPoint | null>(null)
  const [tripDurationSeconds, setTripDurationSeconds] = useState(30)

  const ready = headphoneCheck === 'passed' || headphoneCheck === 'monaural'
  const mode: PlaybackMode = headphoneCheck === 'passed' ? 'binaural' : 'monaural'
  const modeName = mode === 'binaural' ? 'Binaural beat' : 'Monaural beat'

  function applyTone(point: AffectPoint | null) {
    if (!point) {
      return
    }
    const tone = toneForPoint(point)
    setCarrierHz(tone.carrierHz)
    setBeatHz(tone.beatHz)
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
        </div>
      </header>

      <CircumplexGraph
        picked={pickedPoint}
        voice={voicePoint}
        onPick={(point) => setPickedPoint(point)}
        onApplyPicked={() => applyTone(pickedPoint)}
        onApplyVoice={() => applyTone(voicePoint)}
      />

      <MicPanel
        beforeCapture={stop}
        onAnalyzed={(analysis) => {
          setVoicePoint(analysis.usable ? analysis.coordinates : null)
        }}
      />

      <section className="tone-panel">
        <h2>{ready ? modeName : 'Headphone check'}</h2>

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
            onChange={(event) => setCarrierHz(Number(event.target.value))}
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
            onChange={(event) => setBeatHz(Number(event.target.value))}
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

        <button
          type="button"
          disabled={!ready}
          onClick={() => {
            void (isPlaying ? stop() : start())
          }}
        >
          {isPlaying ? 'Stop' : ready ? `Start ${mode}` : 'Start'}
        </button>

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
              onClose={closeTrip}
              onTelemetry={(t) => setTone(t.carrierHz, t.beatHz)}
              onPlayingChange={handleTripPlaying}
            />
          </Suspense>,
          document.body,
        )}
    </main>
  )
}

export default App
