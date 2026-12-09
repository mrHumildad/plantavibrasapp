import { useRef, useState, type ReactNode } from 'react'
import { toneForPoint, type AffectPoint } from '../audio/tone'
import type { Profile } from '../checkin/profile'
import { breathRate, nearestDestination, pulseBpm, quadrantOf, SESSION_MINUTE_CHOICES, type CheckInResult, type SessionMinutes } from '../checkin/scoring'
import { AffectMap } from '../components/AffectMap'
import { StateChip } from '../components/StateChip'
import { useT } from '../i18n/context'

interface CheckInSummaryProps {
  result: CheckInResult
  onStart: () => void
  onRedo: () => void
  /** Trip length, picked here right before the trip. */
  onMinutes: (minutes: SessionMinutes) => void
  /** Binaural on (headphones, checked before playing) or off (speaker). */
  onBinaural: (on: boolean) => void
  profile: Profile | null
  /** Screen-heavy days: suggest closing the eyes. */
  eyesClosed?: boolean
  /** The sound lab (A and B sounds), shown under the variables. */
  children?: ReactNode
  /**
   * Vibrate: instead of the check-in's route, the person places where they
   * are and where they want to go on this map: first touch the start, then
   * the goal; either can be moved again. Called when a placement ends.
   */
  onRoute?: (start: AffectPoint, goal: AffectPoint) => void
}

type PickKind = 'start' | 'goal'

function n(x: number) {
  return (x >= 0 ? '+' : '') + x.toFixed(2)
}

/** Shows where you are, where you are going, and every collected variable. */
export function CheckInSummary({ result, onStart, onRedo, onMinutes, onBinaural, profile, eyesClosed, children, onRoute }: CheckInSummaryProps) {
  // Vibrate: the points placed on the map (null until placed) and which one a touch moves.
  const [pickStart, setPickStart] = useState<AffectPoint | null>(null)
  const [pickGoal, setPickGoal] = useState<AffectPoint | null>(null)
  const [editing, setEditing] = useState<PickKind>('start')
  const { answers: a, factors: f, start, destination } = result
  const from = toneForPoint(start)
  const to = toneForPoint(destination.point)
  const t = useT()
  const dest = t.dest[destination.id]
  const lengthAt = Math.max(0, SESSION_MINUTE_CHOICES.indexOf(a.minutes))
  const binaural = a.listening === 'headphones'

  const picking = Boolean(onRoute)
  const routed = !picking || (pickStart !== null && pickGoal !== null)

  // The latest points, read when a touch ends: press and release can land before a re-render.
  const points = useRef<{ start: AffectPoint | null; goal: AffectPoint | null; editing: PickKind }>({
    start: null,
    goal: null,
    editing: 'start',
  })

  function edit(kind: PickKind) {
    points.current.editing = kind
    setEditing(kind)
  }

  function movePoint(p: AffectPoint) {
    if (points.current.editing === 'start') {
      points.current.start = p
      setPickStart(p)
    } else {
      points.current.goal = p
      setPickGoal(p)
    }
  }

  /** A placement ended: steer the trip once both points are down; after the first start, move on to the goal. */
  function placed() {
    const { start: s, goal: g, editing: e } = points.current
    if (s && g) onRoute?.(s, g)
    if (e === 'start' && s && !g) edit('goal')
  }

  const heading = !routed ? (editing === 'goal' ? t.summary.pickGoal : t.recheck.where) : t.summary.title(a.minutes, dest)
  const hint = editing === 'goal' ? t.summary.goalTouch : t.recheck.touch

  return (
    <main className="screen summary" aria-labelledby="summary-title">
      <h1 id="summary-title" className="summary-title">
        {heading}
      </h1>
      {picking ? (
        <>
          <p className="pv-small">{hint}</p>
          <div className="toggle-row summary-pick" role="radiogroup" aria-label={t.summary.pickWhich}>
            {(['start', 'goal'] as const).map((k) => {
              const p = k === 'start' ? pickStart : pickGoal
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={editing === k}
                  className={`pv-quiet summary-pick--${k}${editing === k ? ' is-on' : ''}`}
                  onClick={() => edit(k)}
                >
                  {k === 'start'
                    ? t.summary.now(p ? t.quadrant[quadrantOf(p)] : '…')
                    : t.summary.to(p ? t.dest[nearestDestination(p)] : '…')}
                </button>
              )
            })}
          </div>
        </>
      ) : (
        <>
          <p className="pv-small">
            {t.summary.line(t.weather[a.weather], t.knots(a.tight.length), t.landscape[a.landscape].toLowerCase())}
          </p>
          <div className="summary-chips">
            <StateChip kind={result.startQuadrant}>{t.summary.now(t.quadrant[result.startQuadrant])}</StateChip>
          </div>
        </>
      )}

      {picking ? (
        <AffectMap
          start={pickStart ?? undefined}
          destination={pickGoal ?? undefined}
          destinationLabel={dest}
          onPick={movePoint}
          onPickEnd={placed}
          pickFrom={(editing === 'start' ? pickStart : pickGoal) ?? undefined}
        />
      ) : (
        <AffectMap start={start} destination={destination.point} destinationLabel={dest} />
      )}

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

      <div className="toggle summary-length" role="group" aria-label={t.questions.minutes}>
        <span className="toggle-label">{t.questions.minutes}</span>
        <div className="toggle-row">
          <button
            type="button"
            className="pv-quiet"
            aria-label={t.tune.less(t.questions.minutes)}
            disabled={lengthAt === 0}
            onClick={() => onMinutes(SESSION_MINUTE_CHOICES[lengthAt - 1])}
          >
            ‹
          </button>
          <span className="pv-num summary-length-value" aria-live="polite">
            {t.tune.minutes(a.minutes)}
          </span>
          <button
            type="button"
            className="pv-quiet"
            aria-label={t.tune.more(t.questions.minutes)}
            disabled={lengthAt === SESSION_MINUTE_CHOICES.length - 1}
            onClick={() => onMinutes(SESSION_MINUTE_CHOICES[lengthAt + 1])}
          >
            ›
          </button>
        </div>
      </div>

      <div className="toggle summary-length" role="radiogroup" aria-label={t.summary.binaural}>
        <span className="toggle-label">{t.summary.binaural}</span>
        <div className="toggle-row">
          {([true, false] as const).map((on) => (
            <button
              key={String(on)}
              type="button"
              role="radio"
              aria-checked={binaural === on}
              className={`pv-quiet${binaural === on ? ' is-on' : ''}`}
              onClick={() => onBinaural(on)}
            >
              {on ? t.summary.binauralOn : t.summary.binauralOff}
            </button>
          ))}
        </div>
        <p className="pv-small summary-binaural-hint">{binaural ? t.summary.binauralOnHint : t.summary.binauralOffHint}</p>
      </div>

      {eyesClosed && <p className="pv-small">{t.summary.eyesClosed}</p>}

      {/* Vibrate: Continue waits for both points on the map; say so, or it looks broken. */}
      {!routed && <p className="pv-small summary-place-first" role="status">{t.summary.placeFirst}</p>}

      <div className="summary-go">
        <button type="button" className="pv-link" onClick={onRedo}>
          {t.summary.again}
        </button>
        <button type="button" className="pv-primary" disabled={!routed} onClick={onStart}>
          {t.common.continue}
        </button>
      </div>
    </main>
  )
}
