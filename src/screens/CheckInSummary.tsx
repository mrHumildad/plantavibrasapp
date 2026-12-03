import type { ReactNode } from 'react'
import { toneForPoint } from '../audio/tone'
import type { CheckInResult } from '../checkin/scoring'
import { AffectMap } from '../components/AffectMap'
import { StateChip } from '../components/StateChip'

interface CheckInSummaryProps {
  result: CheckInResult
  onStart: () => void
  onRedo: () => void
  /** The sound lab (A and B sounds), shown under the variables. */
  children?: ReactNode
  /** The "weather where you are" card, shown under the map. */
  place?: ReactNode
}

const QUADRANT_LABEL = { calm: 'Calm', excited: 'Excited', tense: 'Tense', fatigued: 'Fatigued' } as const
const DEST_LABEL = { calm: 'Calm', focus: 'Focus', energy: 'Energy', sleep: 'Sleep' } as const

function n(x: number) {
  return (x >= 0 ? '+' : '') + x.toFixed(2)
}

/** Shows where you are, where you are going, and every collected variable. */
export function CheckInSummary({ result, onStart, onRedo, children, place }: CheckInSummaryProps) {
  const { answers: a, factors: f, start, destination } = result
  const from = toneForPoint(start)
  const to = toneForPoint(destination.point)
  const dest = DEST_LABEL[destination.id]

  return (
    <main className="screen summary" aria-labelledby="summary-title">
      <h1 id="summary-title" className="summary-title">
        {a.minutes} minutes to {dest}
      </h1>
      <div className="summary-chips">
        <StateChip kind={result.startQuadrant}>{`Now: ${QUADRANT_LABEL[result.startQuadrant]}`}</StateChip>
      </div>

      <AffectMap start={start} destination={destination.point} destinationLabel={dest} />

      {place}

      <details className="summary-vars">
        <summary className="pv-label">Variables</summary>
        <table className="vars">
          <tbody>
            <tr><th>mood h</th><td>{a.mood}/9</td><td>{n(f.h)}</td></tr>
            <tr><th>energy aSAM</th><td>{a.energy}/9</td><td>{n(f.aSAM)}</td></tr>
            <tr><th>tension ta</th><td>{a.tension}/4</td><td>{n(f.ta)}</td></tr>
            <tr><th>vitality ea</th><td>{a.vitality}/4</td><td>{n(f.ea)}</td></tr>
            <tr><th>control d</th><td>{a.control}/5</td><td>{n(f.d)}</td></tr>
            <tr><th>start v, a</th><td colSpan={2}>{n(start.valence)}, {n(start.arousal)}</td></tr>
            <tr><th>destination</th><td colSpan={2}>{dest} ({n(destination.point.valence)}, {n(destination.point.arousal)})</td></tr>
            <tr><th>tone start</th><td colSpan={2}>{from.carrierHz} Hz · {from.beatHz} Hz beat</td></tr>
            <tr><th>tone end</th><td colSpan={2}>{to.carrierHz} Hz · {to.beatHz} Hz beat</td></tr>
            <tr><th>time</th><td colSpan={2}>{a.minutes} min</td></tr>
            <tr><th>headphones</th><td colSpan={2}>{a.headphones ? 'yes' : 'no'}</td></tr>
            <tr><th>phone on chest</th><td colSpan={2}>{a.phoneOnChest ? 'yes' : 'no'}</td></tr>
            <tr><th>sound</th><td colSpan={2}>{a.taste}</td></tr>
          </tbody>
        </table>
      </details>

      {children && (
        <details className="summary-vars">
          <summary className="pv-label">Sound lab</summary>
          {children}
        </details>
      )}

      <button type="button" className="pv-primary" onClick={onStart}>
        Continue
      </button>
      <button type="button" className="pv-link" onClick={onRedo}>
        Check in again
      </button>
    </main>
  )
}
