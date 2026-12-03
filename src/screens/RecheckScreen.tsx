import { useState } from 'react'
import { knots, SPOT_LABEL, WEATHER_LABEL, WEATHER_QUESTION } from '../checkin/questions'
import { compareRecheck, type RecheckAnswers, type RecheckResult } from '../checkin/recheck'
import { BODY_SPOTS, type BodySpot, type CheckInResult, type InnerWeather } from '../checkin/scoring'
import { AffectMap } from '../components/AffectMap'

interface RecheckScreenProps {
  checkIn: CheckInResult
  destinationLabel: string
  onAgain: () => void
  /** The answers after the trip, for the person's history. */
  onResult?: (after: RecheckAnswers) => void
}

/** Inner weather and tight spots again, then before → after. Saved to the on-device history. */
export function RecheckScreen({ checkIn, destinationLabel, onAgain, onResult }: RecheckScreenProps) {
  const [weather, setWeather] = useState<InnerWeather | null>(null)
  const [tight, setTight] = useState<BodySpot[]>([])
  const [result, setResult] = useState<RecheckResult | null>(null)

  if (result) {
    const b = result.before
    const a = result.after
    return (
      <main className="screen summary" aria-labelledby="after-title">
        <h1 id="after-title" className="summary-title">
          After {checkIn.answers.minutes} min toward {destinationLabel}
        </h1>
        <p className="recheck-line">
          {WEATHER_LABEL[b.weather].toLowerCase()} → {WEATHER_LABEL[a.weather].toLowerCase()}, {knots(b.tight.length)} →{' '}
          {a.tight.length}
        </p>
        <AffectMap start={result.beforePoint} destination={result.afterPoint} destinationLabel="now" />
        <p className="pv-small">Ring: before. Dot: now. Mood across, energy up.</p>
        <button type="button" className="pv-primary" onClick={onAgain}>
          Back to menu
        </button>
      </main>
    )
  }

  const toggle = (spot: BodySpot) => setTight((t) => (t.includes(spot) ? t.filter((s) => s !== spot) : [...t, spot]))

  return (
    <main className="screen checkin" aria-labelledby="recheck-title">
      <h1 id="recheck-title" className="checkin-title">
        {WEATHER_QUESTION.title}
      </h1>
      <div className="choice-grid" role="radiogroup" aria-labelledby="recheck-title">
        {WEATHER_QUESTION.options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={weather === o.value}
            className={`choice${weather === o.value ? ' is-on' : ''}`}
            onClick={() => setWeather(o.value)}
          >
            <span className="choice-label">{o.label}</span>
          </button>
        ))}
      </div>
      <h2 id="recheck-tight" className="recheck-sub">
        Where is it tight now?
      </h2>
      <div className="choice-grid" role="group" aria-labelledby="recheck-tight">
        {BODY_SPOTS.map((spot) => (
          <button
            key={spot}
            type="button"
            aria-pressed={tight.includes(spot)}
            className={`choice${tight.includes(spot) ? ' is-on' : ''}`}
            onClick={() => toggle(spot)}
          >
            <span className="choice-label">{SPOT_LABEL[spot]}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className="pv-primary checkin-done"
        disabled={weather === null}
        onClick={() => {
          if (weather === null) return
          const after = { weather, tight }
          setResult(compareRecheck(checkIn.answers, after))
          onResult?.(after)
        }}
      >
        Compare
      </button>
    </main>
  )
}
