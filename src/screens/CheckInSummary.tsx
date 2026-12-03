import type { ReactNode } from 'react'
import { toneForPoint } from '../audio/tone'
import type { Profile } from '../checkin/profile'
import { breathRate, pulseBpm, type CheckInResult } from '../checkin/scoring'
import { AffectMap } from '../components/AffectMap'
import { StateChip } from '../components/StateChip'
import { useT } from '../i18n/context'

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

function n(x: number) {
  return (x >= 0 ? '+' : '') + x.toFixed(2)
}

/** Shows where you are, where you are going, and every collected variable. */
export function CheckInSummary({ result, onStart, onRedo, profile, eyesClosed, children, place }: CheckInSummaryProps) {
  const { answers: a, factors: f, start, destination } = result
  const from = toneForPoint(start)
  const to = toneForPoint(destination.point)
  const t = useT()
  const dest = t.dest[destination.id]

  return (
    <main className="screen summary" aria-labelledby="summary-title">
      <h1 id="summary-title" className="summary-title">
        {t.summary.title(a.minutes, dest)}
      </h1>
      <p className="pv-small">
        {t.summary.line(t.weather[a.weather], t.knots(a.tight.length), t.landscape[a.landscape].toLowerCase())}
      </p>
      <div className="summary-chips">
        <StateChip kind={result.startQuadrant}>{t.summary.now(t.quadrant[result.startQuadrant])}</StateChip>
      </div>

      <AffectMap start={start} destination={destination.point} destinationLabel={dest} />

      {place}

      <div className="summary-more">
        <details className="summary-vars">
          <summary className="pv-label">{t.summary.variables}</summary>
          <table className="vars">
            <tbody>
              <tr><th>weather → h</th><td>{t.weather[a.weather]}</td><td>{n(f.h)}</td></tr>
              <tr><th>energy aSAM</th><td>{a.heartbeats10s ? `${pulseBpm(a.heartbeats10s)} bpm` : 'weather'}{a.caffeine ? ` +${a.caffeine} cup${a.caffeine === 1 ? '' : 's'}` : ''}</td><td>{n(f.aSAM)}</td></tr>
              <tr><th>tight → ta</th><td>{a.tight.length ? a.tight.join(', ') : 'nowhere'}</td><td>{n(f.ta)}</td></tr>
              <tr><th>slept → ea</th><td>{a.sleepHours} h</td><td>{n(f.ea)}</td></tr>
              <tr><th>loops → d</th><td>{a.openLoops === 15 ? '15+' : a.openLoops}</td><td>{n(f.d)}</td></tr>
              <tr><th>start v, a</th><td colSpan={2}>{n(start.valence)}, {n(start.arousal)}</td></tr>
              <tr><th>destination</th><td colSpan={2}>{dest} ({n(destination.point.valence)}, {n(destination.point.arousal)})</td></tr>
              <tr><th>tone start</th><td colSpan={2}>{from.carrierHz} Hz · {from.beatHz} Hz beat</td></tr>
              <tr><th>tone end</th><td colSpan={2}>{to.carrierHz} Hz · {to.beatHz} Hz beat</td></tr>
              <tr><th>time</th><td colSpan={2}>{a.minutes} min</td></tr>
              <tr><th>landscape</th><td colSpan={2}>{t.landscape[a.landscape]}</td></tr>
              <tr><th>listening</th><td colSpan={2}>{t.listening[a.listening]} · {t.noise[a.noise].toLowerCase()}</td></tr>
              {breathRate(a) ? <tr><th>breath</th><td colSpan={2}>{breathRate(a)} a minute</td></tr> : null}
              {profile?.fallAsleepTo && <tr><th>sleep sound</th><td colSpan={2}>{t.sleepSound[profile.fallAsleepTo]}</td></tr>}
              {profile?.practicesPerYear !== undefined && <tr><th>practices / yr</th><td colSpan={2}>{profile.practicesPerYear}</td></tr>}
              {profile?.screenHours !== undefined && <tr><th>screen h / day</th><td colSpan={2}>{profile.screenHours}</td></tr>}
              {profile?.plants !== undefined && <tr><th>plants</th><td colSpan={2}>{profile.plants}</td></tr>}
            </tbody>
          </table>
        </details>

        {children && (
          <details className="summary-vars">
            <summary className="pv-label">{t.summary.soundLab}</summary>
            {children}
          </details>
        )}
      </div>

      {eyesClosed && <p className="pv-small">{t.summary.eyesClosed}</p>}

      <div className="summary-go">
        <button type="button" className="pv-link" onClick={onRedo}>
          {t.summary.again}
        </button>
        <button type="button" className="pv-primary" onClick={onStart}>
          {t.common.continue}
        </button>
      </div>
    </main>
  )
}
