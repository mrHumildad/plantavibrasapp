import { useState, type ReactNode } from 'react'
import { USER_GAIN_MAX_DB, USER_GAIN_MIN_DB } from '../audio/limits'
import { effectiveBeatHz, effectiveCarrierHz } from '../audio/tone'
import { useSoundCore, type SoundPlan } from '../audio/useSoundCore'
import { quadrantOf } from '../checkin/scoring'
import { Aura } from '../components/Aura'
import { BreathGuide } from '../components/BreathGuide'
import { PlayButton } from '../components/PlayButton'
import { StateChip } from '../components/StateChip'
import { ToneReadout } from '../components/ToneReadout'
import { TripCanvas } from '../components/TripCanvas'
import { midiName } from '../scape/scales'
import type { Scape } from '../scape/scape'
import { HeadphoneStep } from './HeadphoneStep'
import { SoundLab } from './SoundLab'

interface ListenScreenProps {
  plan: SoundPlan
  destinationLabel: string
  onCheckIn: () => void
  onArrive: () => void
  initialGainDb: number
  onGainCommit: (db: number) => void
  themeToggle: ReactNode
}

const PHASE_LABEL = { meet: 'Meet', glide: 'Glide', arrive: 'Arrive' } as const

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
  destinationLabel,
  onCheckIn,
  onArrive,
  initialGainDb,
  onGainCommit,
  themeToggle,
}: ListenScreenProps) {
  const core = useSoundCore(initialGainDb, plan)
  const { session, listenMode, tone, position, targetTone } = core
  const mode = listenMode ?? 'binaural'
  const beat = effectiveBeatHz(mode, tone.beatHz)
  const carrier = effectiveCarrierHz(mode, tone.carrierHz)
  const sessionLive = session.state === 'running' || session.state === 'fading'
  const ended = session.state === 'ended'
  const route = plan.route
  const here = position?.point ?? route?.start
  // The slew limit (§8.6) can leave the tone behind the route on short trips.
  const [labOpen, setLabOpen] = useState(false)
  const [labScapes, setLabScapes] = useState(plan.scapes ?? null)
  const fromQ = route ? quadrantOf(route.start) : 'calm'
  const toQ = route ? quadrantOf(route.destination) : 'calm'
  const s: Scape | null = core.scape
  const trailing =
    targetTone !== null &&
    (Math.abs(targetTone.carrierHz - tone.carrierHz) > 2 || Math.abs(targetTone.beatHz - tone.beatHz) > 0.25)

  return (
    <Aura quadrant={here ? quadrantOf(here) : undefined}>
      {listenMode && !ended && s && (
        <TripCanvas
          scape={s}
          mix={core.mix}
          from={fromQ}
          to={toQ}
          playing={core.playing}
          seed={plan.seed ?? 1}
          subscribeNotes={core.subscribeNotes}
        />
      )}
      <header className="listen-top">
        <div className="listen-chips">
          {listenMode === 'binaural' && <StateChip kind="calm">Binaural</StateChip>}
          {listenMode === 'monaural' && <StateChip kind="fatigued">Monaural beat</StateChip>}
          {position && session.state !== 'idle' && <StateChip kind="neutral">{PHASE_LABEL[position.phase]}</StateChip>}
          {!listenMode && <span className="pv-label">To {destinationLabel}</span>}
        </div>
        <div className="listen-chips">
          {core.pacerOn !== null && listenMode && !ended && (
            <button
              type="button"
              className={`pv-quiet${core.pacerOn ? ' is-on' : ''}`}
              aria-pressed={core.pacerOn}
              onClick={() => core.setPacerOn(!core.pacerOn)}
            >
              Breathe
            </button>
          )}
          {labScapes && listenMode && !ended && (
            <button type="button" className={`pv-quiet${labOpen ? ' is-on' : ''}`} aria-expanded={labOpen} onClick={() => setLabOpen(!labOpen)}>
              Lab
            </button>
          )}
          {themeToggle}
        </div>
      </header>

      <main className="listen-main">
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
            {core.pacerOn ? (
              <BreathGuide
                breathNow={core.breathNow}
                swell={core.breathSwell}
                onSwell={core.setBreathSwell}
                canMatch={session.state === 'idle'}
                startBpm={core.pacerStartBpm ?? 12}
                onMatched={core.setPacerStartBpm}
              />
            ) : (
              <ToneReadout label="Beat" value={beat.toFixed(1)} unit="Hz" detail={`carrier ${Math.round(carrier)} Hz`} />
            )}
            <PlayButton
              playing={core.playing}
              disabled={session.state === 'fading'}
              onPress={() => (core.playing ? core.pause() : void core.play())}
            />
            <p className="pv-small">
              {sessionLive ? `${formatMinutes(session.remainingSeconds)} left` : `${plan.minutes}-minute trip to ${destinationLabel}`}
            </p>
            {s && (
              <p className="pv-num scape-now">
                {core.pacerOn && `beat ${beat.toFixed(1)} Hz · `}
                {s.pad.scale} · {s.pad.pattern} · {s.pad.voices} voices · {s.pad.noteSeconds.toFixed(1)} s ·{' '}
                {midiName(s.pad.rootMidi)} · rain {Math.round(s.rain.level * 100)}% · {Math.round(core.mix * 100)}% → {destinationLabel}
              </p>
            )}
            {sessionLive && trailing && position?.phase !== 'meet' && (
              <p className="pv-small listen-notice">
                The tone moves slowly for safety, so it trails the route. Short trips arrive partway.
              </p>
            )}
          </>
        )}
        {core.notice && !ended && <p className="pv-small listen-notice">{core.notice}</p>}
        {!core.playing && !ended && (
          <button type="button" className="pv-link" onClick={onCheckIn}>
            Check in again
          </button>
        )}
        {core.error && (
          <p className="pv-small listen-error" role="alert">
            {core.error}
          </p>
        )}
      </main>

      {labOpen && labScapes && (
        <section className="lab-drawer" aria-label="Sound lab">
          <SoundLab
            a={labScapes.a}
            b={labScapes.b}
            aLabel="start"
            bLabel={destinationLabel}
            onChange={(a, b) => {
              setLabScapes({ a, b })
              core.setScapes(a, b)
            }}
          />
        </section>
      )}

      {listenMode && !ended && (
        <footer className="listen-controls">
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
          <button type="button" className="pv-quiet" disabled={!sessionLive} onClick={core.endSession}>
            End
          </button>
        </footer>
      )}
    </Aura>
  )
}
