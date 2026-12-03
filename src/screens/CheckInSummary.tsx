import type { ReactNode } from 'react'
import { toneForPoint } from '../audio/tone'
import type { Profile } from '../checkin/profile'
import { DEST_LABEL, LANDSCAPE_LABEL, LISTENING_LABEL, NOISE_LABEL, SLEEP_SOUND_LABEL, WEATHER_LABEL, knots } from '../checkin/questions'
import { breathBpm, pulseBpm, type CheckInResult } from '../checkin/scoring'
import { AffectMap } from '../components/AffectMap'
import { StateChip } from '../components/StateChip'

interface CheckInSummaryProps {
  result: CheckInResult
  onStart: () => void
  onRedo: () => void
  profile: Profile | null
  /** Screen-heavy days: suggest closing the eyes. */
  eyesClosed?: boolean
  /** The sound lab (A and B sounds), shown under the variables. */
  children?: ReactNode
  /** The "weather where you are" card, shown under the map. */
  place?: ReactNode
}

const QUADRANT_LABEL = { calm: 'Calm', excited: 'Excited', tense: 'Tense', fatigued: 'Fatigued' } as const

function n(x: number) {
  return (x >= 0 ? '+' : '') + x.toFixed(2)
}

/** Shows where you are, where you are going, and every collected variable. */
export function CheckInSummary({ result, onStart, onRedo, profile, eyesClosed, children, place }: CheckInSummaryProps) {
  const { answers: a, factors: f, start, destination } = result
  const from = toneForPoint(start)
  const to = toneForPoint(destination.point)
  const dest = DEST_LABEL[destination.id]

  return (
    <main className="screen summary" aria-labelledby="summary-title">
      <h1 id="summary-title" className="summary-title">
        {a.minutes} minutes to {dest}
      </h1>
      <p className="pv-small">
        {WEATHER_LABEL[a.weather]} inside, {knots(a.tight.length)} → {LANDSCAPE_LABEL[a.landscape].toLowerCase()}
      </p>
      <div className="summary-chips">
        <StateChip kind={result.startQuadrant}>{`Now: ${QUADRANT_LABEL[result.startQuadrant]}`}</StateChip>
      </div>

      <AffectMap start={start} destination={destination.point} destinationLabel={dest} />

      {place}

      <details className="summary-vars">
        <summary className="pv-label">Variables</summary>
        <table className="vars">
          <tbody>
            <tr><th>weather → h</th><td>{WEATHER_LABEL[a.weather]}</td><td>{n(f.h)}</td></tr>
            <tr><th>energy aSAM</th><td>{a.heartbeats10s ? `${pulseBpm(a.heartbeats10s)} bpm` : 'weather'}{a.caffeine ? ` +${a.caffeine} cup${a.caffeine === 1 ? '' : 's'}` : ''}</td><td>{n(f.aSAM)}</td></tr>
            <tr><th>tight → ta</th><td>{a.tight.length ? a.tight.join(', ') : 'nowhere'}</td><td>{n(f.ta)}</td></tr>
            <tr><th>slept → ea</th><td>{a.sleepHours} h</td><td>{n(f.ea)}</td></tr>
            <tr><th>loops → d</th><td>{a.openLoops === 15 ? '15+' : a.openLoops}</td><td>{n(f.d)}</td></tr>
            <tr><th>start v, a</th><td colSpan={2}>{n(start.valence)}, {n(start.arousal)}</td></tr>
            <tr><th>destination</th><td colSpan={2}>{dest} ({n(destination.point.valence)}, {n(destination.point.arousal)})</td></tr>
            <tr><th>tone start</th><td colSpan={2}>{from.carrierHz} Hz · {from.beatHz} Hz beat</td></tr>
            <tr><th>tone end</th><td colSpan={2}>{to.carrierHz} Hz · {to.beatHz} Hz beat</td></tr>
            <tr><th>time</th><td colSpan={2}>{a.minutes} min</td></tr>
            <tr><th>landscape</th><td colSpan={2}>{LANDSCAPE_LABEL[a.landscape]}</td></tr>
            <tr><th>listening</th><td colSpan={2}>{LISTENING_LABEL[a.listening]} · {NOISE_LABEL[a.noise].toLowerCase()}</td></tr>
            {a.breaths30s ? <tr><th>breath</th><td colSpan={2}>{breathBpm(a.breaths30s)} a minute</td></tr> : null}
            {profile?.fallAsleepTo && <tr><th>sleep sound</th><td colSpan={2}>{SLEEP_SOUND_LABEL[profile.fallAsleepTo]}</td></tr>}
            {profile?.practicesPerYear !== undefined && <tr><th>practices / yr</th><td colSpan={2}>{profile.practicesPerYear}</td></tr>}
            {profile?.screenHours !== undefined && <tr><th>screen h / day</th><td colSpan={2}>{profile.screenHours}</td></tr>}
            {profile?.plants !== undefined && <tr><th>plants</th><td colSpan={2}>{profile.plants}</td></tr>}
          </tbody>
        </table>
      </details>

      {children && (
        <details className="summary-vars">
          <summary className="pv-label">Sound lab</summary>
          {children}
        </details>
      )}

      {eyesClosed && <p className="pv-small">A lot of screen today: try this trip with your eyes closed.</p>}

      <button type="button" className="pv-primary" onClick={onStart}>
        Continue
      </button>
      <button type="button" className="pv-link" onClick={onRedo}>
        Check in again
      </button>
    </main>
  )
}
