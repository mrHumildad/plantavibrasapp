import { useState } from 'react'
import { compareRecheck, type RecheckResult } from '../checkin/recheck'
import type { CheckInResult } from '../checkin/scoring'
import { AffectMap } from '../components/AffectMap'
import { QuestionScale } from '../components/QuestionScale'

interface RecheckScreenProps {
  checkIn: CheckInResult
  destinationLabel: string
  onAgain: () => void
}

function signed(n: number) {
  return n > 0 ? `+${n}` : String(n)
}

/** Questions 1 and 2 again, then before → after. Kept in memory only. */
export function RecheckScreen({ checkIn, destinationLabel, onAgain }: RecheckScreenProps) {
  const [mood, setMood] = useState<number | null>(null)
  const [energy, setEnergy] = useState<number | null>(null)
  const [result, setResult] = useState<RecheckResult | null>(null)

  if (result) {
    return (
      <main className="screen summary" aria-labelledby="after-title">
        <h1 id="after-title" className="summary-title">
          After {checkIn.answers.minutes} min toward {destinationLabel}
        </h1>
        <AffectMap
          start={result.beforePoint}
          destination={result.afterPoint}
          destinationLabel="now"
        />
        <table className="vars vars--compact">
          <tbody>
            <tr><th>mood</th><td>{result.before.mood} → {result.after.mood}</td><td>{signed(result.deltaMood)}</td></tr>
            <tr><th>energy</th><td>{result.before.energy} → {result.after.energy}</td><td>{signed(result.deltaEnergy)}</td></tr>
          </tbody>
        </table>
        <p className="pv-small">Ring: before. Dot: now. Mood across, energy up.</p>
        <button type="button" className="pv-primary" onClick={onAgain}>
          New check-in
        </button>
      </main>
    )
  }

  return (
    <main className="screen checkin" aria-labelledby="recheck-title">
      <h1 id="recheck-title" className="checkin-title">
        How do you feel now?
      </h1>
      <QuestionScale name="Mood now" min={1} max={9} low="Unpleasant" high="Pleasant" value={mood} onChange={setMood} />
      <h2 className="recheck-sub">How much energy do you have?</h2>
      <QuestionScale name="Energy now" min={1} max={9} low="Drained" high="Charged" value={energy} onChange={setEnergy} />
      <button
        type="button"
        className="pv-primary checkin-done"
        disabled={mood === null || energy === null}
        onClick={() => mood !== null && energy !== null && setResult(compareRecheck(checkIn.answers, { mood, energy }))}
      >
        Compare
      </button>
    </main>
  )
}
