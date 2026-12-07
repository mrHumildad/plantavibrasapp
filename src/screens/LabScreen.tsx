import { useEffect, useState, type CSSProperties } from 'react'
import { AffectMap, type HeatKind } from '../components/AffectMap'
import { efficiencyWord } from '../checkin/recheck'
import { heatPoints, moodChanges, type HistoryEntry, type MoodChange } from '../history/history'
import { useT, type Strings } from '../i18n/context'

interface LabScreenProps {
  entries: HistoryEntry[]
  onClear: () => void
  onHome: () => void
}

/** "72% · most of the way" */
const effText = (e: number, t: Strings) => `${Math.round(e * 100)}% · ${efficiencyWord(e, t.recheck.word).toLowerCase()}`

function when(iso: string, locale: string) {
  return new Date(iso).toLocaleString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * The Lab (the nerd section): the person's own history, newest first, as a
 * heatmap and a trend of how trips changed their
 * mood or energy. Stored on this device only; everything can be deleted.
 */
export function LabScreen({ entries, onClear, onHome }: LabScreenProps) {
  const [confirmClear, setConfirmClear] = useState(false)
  const t = useT()
  const h = t.history
  const changes = moodChanges(entries)
  const trips = entries.reduce((n, e) => n + e.trips.length, 0)

  return (
    <main className="screen history" aria-labelledby="lab-title">
      <h1 id="lab-title" className="summary-title">
        {h.title}
      </h1>

      {entries.length === 0 ? (
        <p className="pv-small history-empty">
          {h.empty}
        </p>
      ) : (
        <>
          <p className="pv-small history-count">
            {h.count(entries.length, trips)}
          </p>
          <HeatMap entries={entries} />
          <Trend changes={changes} />
        </>
      )}

      <p className="pv-small history-privacy">{h.privacy}</p>
      {entries.length > 0 &&
        (confirmClear ? (
          <div className="history-confirm" role="alert">
            <span className="pv-small">{h.confirmClear(entries.length)}</span>
            <span className="history-actions">
              <button type="button" className="pv-quiet history-danger" onClick={onClear}>
                {h.deleteAll}
              </button>
              <button type="button" className="pv-quiet" onClick={() => setConfirmClear(false)}>
                {h.keep}
              </button>
            </span>
          </div>
        ) : (
          <button type="button" className="pv-link" onClick={() => setConfirmClear(true)}>
            {h.deleteJourney}
          </button>
        ))}

      <button type="button" className="pv-primary history-home" onClick={onHome}>
        {t.common.home}
      </button>
    </main>
  )
}

const HEAT_KINDS: HeatKind[] = ['start', 'goal', 'after']

/** Where check-ins started, what they aimed for and where trips landed, as density on the feeling map. */
function HeatMap({ entries }: { entries: HistoryEntry[] }) {
  const [shown, setShown] = useState<HeatKind | 'all'>('all')
  const t = useT()
  const HEAT_LABEL = t.history.heat
  const pts = heatPoints(entries)
  const kinds = shown === 'all' ? HEAT_KINDS : [shown]
  const layers = kinds.filter((k) => pts[k].length > 0).map((k) => ({ kind: k, points: pts[k] }))
  const count = (k: HeatKind) => pts[k].length

  return (
    <figure className="history-heat">
      <div className="history-toggle" role="radiogroup" aria-label={t.history.heatmap}>
        {(['all', ...HEAT_KINDS] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={shown === k}
            className={`pv-quiet${shown === k ? ' is-on' : ''}`}
            onClick={() => setShown(k)}
          >
            {k === 'all' ? t.history.all : HEAT_LABEL[k]}
          </button>
        ))}
      </div>
      <AffectMap heat={layers} />
      <figcaption className="history-heat-legend pv-small">
        {kinds.map((k) => (
          <span key={k} className={`hh-key hh-key--${k}`}>
            <i aria-hidden="true" /> {HEAT_LABEL[k]} · {count(k)}
          </span>
        ))}
      </figcaption>
    </figure>
  )
}

const W = 300
const H = 130
const PAD_X = 22
const PAD_Y = 12
const SHOWN = 24
const REPLAY_MS = 10_000

type TrendItem = 'efficiency' | 'valence' | 'arousal'

/**
 * Each item as a before → after pair on one axis. Efficiency grows from 0;
 * mood and energy run from the start to where the person landed, and count
 * as better when they ended closer to the goal on that axis.
 */
const TREND: Record<
  TrendItem,
  { pair: (c: MoodChange) => [number, number]; better: (c: MoodChange) => boolean; ticks: [number, string][] }
> = {
  efficiency: {
    pair: (c) => [0, c.efficiency.efficiency],
    better: (c) => c.efficiency.efficiency > 0,
    ticks: [[-1, '−100'], [0, '0'], [1, '100']],
  },
  valence: {
    pair: (c) => [c.start.valence, c.after.valence],
    better: (c) => Math.abs(c.after.valence - c.goal.valence) < Math.abs(c.start.valence - c.goal.valence),
    ticks: [[-1, '−'], [0, '0'], [1, '+']],
  },
  arousal: {
    pair: (c) => [c.start.arousal, c.after.arousal],
    better: (c) => Math.abs(c.after.arousal - c.goal.arousal) < Math.abs(c.start.arousal - c.goal.arousal),
    ticks: [[-1, '−'], [0, '0'], [1, '+']],
  },
}

/** One bar per trip with a re-check: from before to after. Lime: closer to the goal. */
function Trend({ changes }: { changes: MoodChange[] }) {
  const [item, setItem] = useState<TrendItem>('efficiency')
  // Replays the grow animation every REPLAY_MS by remounting the chart.
  const [cycle, setCycle] = useState(0)
  const tr = useT()
  useEffect(() => {
    const id = setInterval(() => setCycle((n) => n + 1), REPLAY_MS)
    return () => clearInterval(id)
  }, [item])
  if (changes.length === 0) {
    return <p className="pv-small">{tr.history.trendEmpty}</p>
  }
  const t = TREND[item]
  const label = (k: TrendItem) => tr.history.trend[k]
  const shown = changes.slice(-SHOWN)
  const step = (W - PAD_X * 2) / Math.max(shown.length, 1)
  const y = (v: number) => PAD_Y + ((1 - v) / 2) * (H - PAD_Y * 2)

  return (
    <figure className="history-trend">
      <div className="history-toggle" role="radiogroup" aria-label={tr.history.show}>
        {(Object.keys(TREND) as TrendItem[]).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={item === k}
            className={`pv-quiet${item === k ? ' is-on' : ''}`}
            onClick={() => setItem(k)}
          >
            {label(k)}
          </button>
        ))}
      </div>
      <svg key={`${item}-${cycle}`} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr.history.trendAria(label(item))}>
        {t.ticks.map(([v, label]) => (
          <g key={v}>
            <line x1={PAD_X} x2={W - PAD_X} y1={y(v)} y2={y(v)} className="ht-grid" />
            <text x={PAD_X - 6} y={y(v) + 3} textAnchor="end" className="ht-label">{label}</text>
          </g>
        ))}
        {shown.map((c, i) => {
          const x = PAD_X + step * (i + 0.5)
          const [b, a] = t.pair(c)
          const cls = a === b ? 'ht-same' : t.better(c) ? 'ht-up' : 'ht-down'
          return (
            <g key={c.at} className={cls} style={{ '--i': i } as CSSProperties}>
              <title>{`${when(c.at, tr.locale)}: ${effText(c.efficiency.efficiency, tr)}`}</title>
              <line x1={x} x2={x} y1={y(b)} y2={y(a)} pathLength={1} className="ht-bar" />
              {a !== b && (
                <line x1={x} x2={x} y1={y(b)} y2={y(a)} pathLength={1} className="ht-flow" />
              )}
              <circle cx={x} cy={y(b)} r="3" className="ht-before" />
              <circle cx={x} cy={y(a)} r="4" className="ht-after" />
            </g>
          )
        })}
      </svg>
    </figure>
  )
}
