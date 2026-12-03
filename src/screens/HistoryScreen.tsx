import { useState } from 'react'
import { AffectMap } from '../components/AffectMap'
import { DEST_LABEL, LANDSCAPE_LABEL, LISTENING_LABEL, WEATHER_LABEL, knots } from '../checkin/questions'
import type { RecheckAnswers } from '../checkin/recheck'
import { WEATHER_TABLE } from '../checkin/scoring'
import { moodChanges, resultOf, type HistoryEntry, type MoodChange } from '../history/history'
const QUADRANT_LABEL = { calm: 'Calm', excited: 'Excited', tense: 'Tense', fatigued: 'Fatigued' } as const

interface HistoryScreenProps {
  entries: HistoryEntry[]
  onVibrate: (entry: HistoryEntry) => void
  onDelete: (id: string) => void
  onClear: () => void
}

const weatherWord = (r: RecheckAnswers) => WEATHER_LABEL[r.weather].toLowerCase()
/** "storm → clear, 3 knots → 1" */
const change = (b: RecheckAnswers, a: RecheckAnswers) =>
  `${weatherWord(b)} → ${weatherWord(a)}, ${knots(b.tight.length)} → ${a.tight.length}`

function when(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * The person's own history, newest first: a trend of how trips changed their
 * mood or energy, then every check-in with its trips. Stored on this device
 * only; one entry or everything can be deleted.
 */
export function HistoryScreen({ entries, onVibrate, onDelete, onClear }: HistoryScreenProps) {
  const [confirmClear, setConfirmClear] = useState(false)
  const changes = moodChanges(entries)
  const trips = entries.reduce((n, e) => n + e.trips.length, 0)

  return (
    <main className="screen history" aria-labelledby="history-title">
      <h1 id="history-title" className="summary-title">
        Your history
      </h1>

      {entries.length === 0 ? (
        <p className="pv-small history-empty">
          Nothing yet. Each test you take is kept here, with how you felt after the trip.
        </p>
      ) : (
        <>
          <p className="pv-small history-count">
            {entries.length} check-in{entries.length === 1 ? '' : 's'} · {trips} trip{trips === 1 ? '' : 's'}
          </p>
          <Trend changes={changes} />
          <ol className="history-list">
            {entries.map((e) => (
              <li key={e.id}>
                <EntryCard entry={e} onVibrate={() => onVibrate(e)} onDelete={() => onDelete(e.id)} />
              </li>
            ))}
          </ol>
        </>
      )}

      <p className="pv-small history-privacy">Kept only on this device. Never sent anywhere.</p>
      {entries.length > 0 &&
        (confirmClear ? (
          <div className="history-confirm" role="alert">
            <span className="pv-small">Delete all {entries.length} check-ins? This cannot be undone.</span>
            <span className="history-actions">
              <button type="button" className="pv-quiet history-danger" onClick={onClear}>
                Delete all
              </button>
              <button type="button" className="pv-quiet" onClick={() => setConfirmClear(false)}>
                Keep
              </button>
            </span>
          </div>
        ) : (
          <button type="button" className="pv-link" onClick={() => setConfirmClear(true)}>
            Delete all history
          </button>
        ))}
    </main>
  )
}

function EntryCard({ entry, onVibrate, onDelete }: { entry: HistoryEntry; onVibrate: () => void; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const result = resultOf(entry)
  const a = entry.answers
  const lastAfter = [...entry.trips].reverse().find((t) => t.after)?.after

  return (
    <details className="history-entry">
      <summary>
        <span className="history-when">{when(entry.id)}</span>
        <span className="history-route">
          {QUADRANT_LABEL[result.startQuadrant]} → {DEST_LABEL[a.destination]} · {a.minutes} min
        </span>
        <span className="history-meta">
          {entry.trips.length === 0
            ? 'no trip yet'
            : `${entry.trips.length} trip${entry.trips.length === 1 ? '' : 's'}`}
          {lastAfter && ` · ${weatherWord(a)} → ${weatherWord(lastAfter)}`}
        </span>
      </summary>
      <div className="history-body">
        <AffectMap
          className="affect-map--small"
          start={result.start}
          destination={result.destination.point}
          destinationLabel={DEST_LABEL[a.destination]}
        />
        <table className="vars vars--compact">
          <tbody>
            <tr><th>weather</th><td>{WEATHER_LABEL[a.weather]}</td></tr>
            <tr><th>tight</th><td>{a.tight.length ? a.tight.join(', ') : 'nowhere'}</td></tr>
            <tr><th>slept</th><td>{a.sleepHours} h</td></tr>
            <tr><th>open loops</th><td>{a.openLoops === 15 ? '15+' : a.openLoops}</td></tr>
            <tr><th>landscape</th><td>{LANDSCAPE_LABEL[a.landscape]}</td></tr>
            <tr><th>listening</th><td>{LISTENING_LABEL[a.listening]}</td></tr>
          </tbody>
        </table>
        {entry.trips.length > 0 && (
          <table className="vars vars--compact history-trips">
            <thead>
              <tr><th>trip</th><th>before → after</th></tr>
            </thead>
            <tbody>
              {entry.trips.map((t) => (
                <tr key={t.at}>
                  <th>{when(t.at)}</th>
                  <td>{t.after ? change(a, t.after) : 'no re-check'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="history-actions">
          <button type="button" className="pv-primary" onClick={onVibrate}>
            Vibrate with this
          </button>
          {confirm ? (
            <>
              <button type="button" className="pv-quiet history-danger" onClick={onDelete}>
                Delete
              </button>
              <button type="button" className="pv-quiet" onClick={() => setConfirm(false)}>
                Keep
              </button>
            </>
          ) : (
            <button type="button" className="pv-link" onClick={() => setConfirm(true)}>
              Delete this
            </button>
          )}
        </div>
      </div>
    </details>
  )
}

const W = 300
const H = 130
const PAD_X = 22
const PAD_Y = 12
const SHOWN = 24

type TrendItem = 'weather' | 'knots'

/** Each item's value and axis: weather mood −1…+1, knots 0…5 (fewer is better, drawn upside down). */
const TREND: Record<TrendItem, { label: string; value: (r: RecheckAnswers) => number; min: number; max: number; ticks: [number, string][] }> = {
  weather: {
    label: 'Weather',
    value: (r) => WEATHER_TABLE[r.weather].h,
    min: -1,
    max: 1,
    ticks: [[-1, '−'], [0, '0'], [1, '+']],
  },
  knots: {
    label: 'Knots',
    value: (r) => -r.tight.length,
    min: -5,
    max: 0,
    ticks: [[-5, '5'], [-2.5, ''], [0, '0']],
  },
}

/** One bar per trip with a re-check: from the answer before to the one after. Up is better. */
function Trend({ changes }: { changes: MoodChange[] }) {
  const [item, setItem] = useState<TrendItem>('weather')
  if (changes.length === 0) {
    return <p className="pv-small">Answer the re-check after a trip to see how trips change you.</p>
  }
  const t = TREND[item]
  const shown = changes.slice(-SHOWN)
  const step = (W - PAD_X * 2) / Math.max(shown.length, 1)
  const y = (v: number) => PAD_Y + ((t.max - v) / (t.max - t.min)) * (H - PAD_Y * 2)
  const better = shown.filter((c) => t.value(c.after) > t.value(c.before)).length

  return (
    <figure className="history-trend">
      <div className="history-toggle" role="radiogroup" aria-label="Show">
        {(Object.keys(TREND) as TrendItem[]).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={item === k}
            className={`pv-quiet${item === k ? ' is-on' : ''}`}
            onClick={() => setItem(k)}
          >
            {TREND[k].label}
          </button>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${t.label} before and after each trip`}>
        {t.ticks.map(([v, label]) => (
          <g key={v}>
            <line x1={PAD_X} x2={W - PAD_X} y1={y(v)} y2={y(v)} className="ht-grid" />
            <text x={PAD_X - 6} y={y(v) + 3} textAnchor="end" className="ht-label">{label}</text>
          </g>
        ))}
        {shown.map((c, i) => {
          const x = PAD_X + step * (i + 0.5)
          const b = t.value(c.before)
          const a = t.value(c.after)
          const cls = a > b ? 'ht-up' : a < b ? 'ht-down' : 'ht-same'
          return (
            <g key={c.at} className={cls}>
              <title>{`${when(c.at)}: ${change(c.before, c.after)}`}</title>
              <line x1={x} x2={x} y1={y(b)} y2={y(a)} className="ht-bar" />
              <circle cx={x} cy={y(b)} r="3" className="ht-before" />
              <circle cx={x} cy={y(a)} r="4" className="ht-after" />
            </g>
          )
        })}
      </svg>
      <figcaption className="pv-small">
        Ring: before. Dot: after. Up is better. {better} of the last {shown.length} trip{shown.length === 1 ? '' : 's'}{' '}
        {item === 'weather' ? 'brightened the weather' : 'loosened a knot'}.
      </figcaption>
    </figure>
  )
}
