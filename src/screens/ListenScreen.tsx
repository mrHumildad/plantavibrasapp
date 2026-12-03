import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { USER_GAIN_MAX_DB, USER_GAIN_MIN_DB } from '../audio/limits'
import { effectiveBeatHz, effectiveCarrierHz } from '../audio/tone'
import { useSoundCore, type SoundPlan } from '../audio/useSoundCore'
import { quadrantOf } from '../checkin/scoring'
import { Aura } from '../components/Aura'
import { PlayButton } from '../components/PlayButton'
import { ToneReadout } from '../components/ToneReadout'
import { TripCanvas } from '../components/TripCanvas'
import { loadTripVisual, saveTripVisual, type TripVisual } from '../trip/visualChoice'
import type { VisualOptions } from '../scape/personalize'
import type { Scape } from '../scape/scape'
import { HeadphoneStep } from './HeadphoneStep'

// Three.js is only fetched when the tunnel is chosen.
const TunnelCanvas = lazy(() => import('../components/TunnelCanvas').then((m) => ({ default: m.TunnelCanvas })))

interface ListenScreenProps {
  plan: SoundPlan
  /** Questions v2: the visuals' seed, palette, glow cap, planet rate, stars. */
  look?: VisualOptions
  destinationLabel: string
  onArrive: () => void
  /** Cancels the trip (no history entry) and returns to Home. */
  onHome: () => void
  /** Once, when the session ends (arrived, ended early or hard stop). */
  onSessionEnd?: () => void
  initialGainDb: number
  onGainCommit: (db: number) => void
}

function formatMinutes(seconds: number) {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * The trip: headphone step, then one play button. The tone follows the route
 * from the check-in point to the destination (meet → glide → arrive), and
 * mute / level / end stay one tap away.
 */
export function ListenScreen({
  plan,
  look,
  destinationLabel,
  onArrive,
  onHome,
  onSessionEnd,
  initialGainDb,
  onGainCommit,
}: ListenScreenProps) {
  const core = useSoundCore(initialGainDb, plan)
  const { session, listenMode, tone, position } = core
  const mode = listenMode ?? 'binaural'
  const beat = effectiveBeatHz(mode, tone.beatHz)
  const carrier = effectiveCarrierHz(mode, tone.carrierHz)
  const sessionLive = session.state === 'running' || session.state === 'fading'
  const ended = session.state === 'ended'
  const reportedEnd = useRef(false)
  useEffect(() => {
    if (!ended || reportedEnd.current) return
    reportedEnd.current = true
    onSessionEnd?.()
  }, [ended, onSessionEnd])
  const route = plan.route
  const here = position?.point ?? route?.start
  const fromQ = route ? quadrantOf(route.start) : 'calm'
  const toQ = route ? quadrantOf(route.destination) : 'calm'
  const s: Scape | null = core.scape
  // While playing, the trip is pure visuals; the logo brings the controls back.
  const [controlsHidden, setControlsHidden] = useState(false)
  const immersive = core.playing && controlsHidden && !ended
  const [visual, setVisual] = useState<TripVisual>(loadTripVisual)
  // Not saved: the person may still prefer the tunnel on another device.
  const tunnelUnavailable = useCallback(() => setVisual('planets'), [])
  const toggleVisual = () => {
    const next: TripVisual = visual === 'planets' ? 'tunnel' : 'planets'
    setVisual(next)
    saveTripVisual(next)
  }

  return (
    <Aura quadrant={here ? quadrantOf(here) : undefined}>
      {listenMode && !ended && s && visual === 'tunnel' && route && (
        <Suspense fallback={null}>
          <TunnelCanvas
            from={route.start}
            to={route.destination}
            progress={position?.progress ?? 0}
            playing={core.playing}
            seed={look?.seed ?? plan.seed ?? 1}
            look={look}
            subscribeNotes={core.subscribeNotes}
            onUnavailable={tunnelUnavailable}
          />
        </Suspense>
      )}
      {listenMode && !ended && s && (visual === 'planets' || !route) && (
        <TripCanvas
          scape={s}
          mix={core.mix}
          from={fromQ}
          to={toQ}
          playing={core.playing}
          seed={look?.seed ?? plan.seed ?? 1}
          look={look}
          subscribeNotes={core.subscribeNotes}
        />
      )}
      <main className={`listen-main listen-fade${immersive ? ' is-faded' : ''}`} inert={immersive}>
        {!listenMode ? (
          <HeadphoneStep
            state={core.headphone}
            onStart={() => void core.runHeadphoneTest()}
            onAnswer={(heard) => void core.answerHeadphone(heard)}
            onSpeaker={core.chooseMonaural}
          />
        ) : ended ? (
          <section className="arrived">
            <h1 className="arrived-title">You have arrived</h1>
            <p className="pv-small">Two quick questions to see how you feel now.</p>
            <button type="button" className="pv-primary" onClick={onArrive}>
              How do you feel now?
            </button>
          </section>
        ) : (
          <>
            {/* Breathing circle (BreathGuide) is off for now. */}
            <ToneReadout label="Beat" value={beat.toFixed(1)} unit="Hz" detail={`carrier ${Math.round(carrier)} Hz`} />
            <PlayButton
              playing={core.playing}
              disabled={session.state === 'fading'}
              onPress={() => {
                if (core.playing) {
                  core.pause()
                } else {
                  setControlsHidden(true)
                  void core.play()
                }
              }}
            />
            <p className="pv-small">
              {sessionLive ? `${formatMinutes(session.remainingSeconds)} left` : `${plan.minutes}-minute trip to ${destinationLabel}`}
            </p>
            <div className="listen-controls">
              <button type="button" className="pv-quiet" aria-pressed={core.muted} onClick={core.toggleMute}>
                {core.muted ? 'Unmute' : 'Mute'}
              </button>
              <label className="listen-level">
                <span className="visually-hidden">Level</span>
                <input
                  type="range"
                  min={USER_GAIN_MIN_DB}
                  max={USER_GAIN_MAX_DB}
                  step={1}
                  value={core.userGainDb}
                  onChange={(e) => core.setUserGain(Number(e.target.value))}
                  onPointerUp={() => onGainCommit(core.userGainDb)}
                  onKeyUp={() => onGainCommit(core.userGainDb)}
                  aria-valuetext={`${core.userGainDb} dB`}
                />
              </label>
              <span className="pv-num listen-db">{core.userGainDb} dB</span>
              <button
                type="button"
                className="pv-quiet"
                onClick={toggleVisual}
                aria-label={`Visuals: ${visual === 'planets' ? 'planets' : 'tunnel'}. Switch to ${visual === 'planets' ? 'tunnel' : 'planets'}`}
              >
                {visual === 'planets' ? 'Planets' : 'Tunnel'}
              </button>
              <button type="button" className="pv-quiet" onClick={onHome}>
                Home
              </button>
            </div>
          </>
        )}
        {core.error && (
          <p className="pv-small listen-error" role="alert">
            {core.error}
          </p>
        )}
      </main>

      {listenMode && !ended && (
        <button
          type="button"
          className={`listen-logo${core.playing ? ' is-shown' : ''}`}
          inert={!core.playing}
          aria-label={immersive ? 'Show controls' : 'Hide controls'}
          aria-pressed={!immersive}
          onClick={() => setControlsHidden(!controlsHidden)}
        >
          <img src="/logo.png" alt="" width={764} height={346} />
        </button>
      )}
    </Aura>
  )
}
