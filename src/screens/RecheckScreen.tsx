import { useEffect, useState } from 'react'
import type { AffectPoint } from '../audio/tone'
import { efficiencyWord, tripEfficiency, type TripEfficiency } from '../checkin/recheck'
import { quadrantOf, type CheckInResult } from '../checkin/scoring'
import { AffectMap } from '../components/AffectMap'

interface RecheckScreenProps {
  checkIn: CheckInResult
  destinationLabel: string
  onAgain: () => void
  /** Where the person placed themself after the trip, for their history. */
  onResult?: (after: AffectPoint) => void
}

const QUADRANT_LABEL = { calm: 'Calm', excited: 'Excited', tense: 'Tense', fatigued: 'Fatigued' } as const
/** When the efficiency number starts counting, so it lands after the route has drawn. */
const COUNT_DELAY_MS = 1900
const COUNT_MS = 1100

/**
 * After the trip, no questions: the person touches the feeling map where they
 * are now and confirms. Then the trip's start and goal appear, the route they
 * actually travelled draws in, and the session's efficiency counts up.
 */
export function RecheckScreen({ checkIn, destinationLabel, onAgain, onResult }: RecheckScreenProps) {
  const [picked, setPicked] = useState<AffectPoint | null>(null)
  const [result, setResult] = useState<TripEfficiency | null>(null)
  const revealed = result !== null

  function confirm() {
    if (!picked) return
    setResult(tripEfficiency(checkIn.start, checkIn.destination.point, picked))
    onResult?.(picked)
  }

  return (
    <main className={`screen summary recheck${revealed ? ' is-revealed' : ''}`} aria-labelledby="recheck-title">
      <h1 id="recheck-title" className="summary-title">
        {revealed ? `After ${checkIn.answers.minutes} min toward ${destinationLabel}` : 'Where are you now?'}
      </h1>
      <p className="pv-small recheck-hint">
        {revealed
          ? 'Ring: where you started. Teal: the goal. Lime: you now.'
          : 'Touch the map where you feel you are. Drag to adjust.'}
      </p>

      <AffectMap
        className={revealed ? 'affect-map--reveal' : undefined}
        start={revealed ? checkIn.start : undefined}
        destination={revealed ? checkIn.destination.point : undefined}
        destinationLabel={destinationLabel}
        reached={revealed ? (picked ?? undefined) : undefined}
        picked={revealed ? undefined : picked}
        onPick={revealed ? undefined : setPicked}
      />

      {revealed ? (
        <Efficiency result={result} />
      ) : (
        <p className="recheck-where" aria-live="polite">
          {picked ? QUADRANT_LABEL[quadrantOf(picked)] : ' '}
        </p>
      )}

      {revealed ? (
        <button type="button" className="pv-primary" onClick={onAgain}>
          Back to menu
        </button>
      ) : (
        <button type="button" className="pv-primary" disabled={!picked} onClick={confirm}>
          This is me
        </button>
      )}
    </main>
  )
}

function useCountUp(target: number) {
  const [reduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [value, setValue] = useState(0)
  useEffect(() => {
    if (reduced) return
    let raf = 0
    const t0 = performance.now() + COUNT_DELAY_MS
    const tick = (t: number) => {
      const k = Math.max(0, Math.min(1, (t - t0) / COUNT_MS))
      const eased = 1 - Math.pow(1 - k, 3)
      setValue(target * eased)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, reduced])
  return reduced ? target : value
}

function Efficiency({ result }: { result: TripEfficiency }) {
  const pct = Math.round(result.efficiency * 100)
  const shown = Math.round(useCountUp(pct))
  const along = Math.round(Math.max(-1, Math.min(2, result.progress)) * 100)
  return (
    <section className="recheck-eff" aria-label={`Session efficiency ${pct} percent. ${efficiencyWord(result.efficiency)}.`}>
      <div className="recheck-eff-num" aria-hidden="true">
        {shown}
        <span className="recheck-eff-unit">%</span>
      </div>
      <div className="pv-label recheck-eff-label">Efficiency · {efficiencyWord(result.efficiency)}</div>
      <div className="recheck-eff-bar" aria-hidden="true">
        <span style={{ width: `${Math.max(0, pct)}%` }} />
      </div>
      <dl className="recheck-eff-stats">
        <div>
          <dt>along the route</dt>
          <dd>{along}%</dd>
        </div>
        <div>
          <dt>moved</dt>
          <dd>{result.moved.toFixed(2)}</dd>
        </div>
        <div>
          <dt>left to goal</dt>
          <dd>{result.remaining.toFixed(2)}</dd>
        </div>
      </dl>
    </section>
  )
}
