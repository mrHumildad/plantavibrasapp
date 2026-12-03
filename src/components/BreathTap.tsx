import { useState } from 'react'
import { PACER_START_BPM, rateFromTaps, TAP_MIN, type TapResult } from '../breath/pacer'

interface BreathTapProps {
  /** Current start rate, breaths/min. */
  startBpm: number
  onMatched: (bpm: number) => void
}

function round(bpm: number) {
  return Math.round(bpm * 10) / 10
}

/**
 * Tap to mark: before the trip starts, the person taps each time they begin
 * to breathe in, and the pacer starts from that rate instead of 12/min.
 * Nothing is stored; the rate lives only in this trip's pacer.
 */
export function BreathTap({ startBpm, onMatched }: BreathTapProps) {
  const [open, setOpen] = useState(false)
  const [taps, setTaps] = useState<number[]>([])
  const [result, setResult] = useState<TapResult>({ status: 'need-more', taps: 0 })
  const [matched, setMatched] = useState<number | null>(null)

  function tap() {
    const next = [...taps, performance.now()]
    const r = rateFromTaps(next)
    setTaps(next)
    setResult(r)
    if (r.status === 'ok') {
      onMatched(r.startBpm)
      setMatched(r.measuredBpm)
      setOpen(false)
      setTaps([])
    }
  }

  function start() {
    setTaps([])
    setResult({ status: 'need-more', taps: 0 })
    setOpen(true)
  }

  if (!open) {
    return (
      <p className="pv-small breath-match">
        {matched !== null ? (
          <>
            You breathe about {round(matched)} times a minute
            {round(matched) !== round(startBpm) && `; the guide starts at ${round(startBpm)}`}.{' '}
          </>
        ) : (
          <>Starts at {PACER_START_BPM} a minute. </>
        )}
        <button type="button" className="pv-link" onClick={start}>
          {matched !== null ? 'Tap again' : 'Match my breath'}
        </button>
      </p>
    )
  }

  const count = result.status === 'need-more' ? result.taps : taps.length
  let hint = `Breathe as you are now. Tap each time you start to breathe in (${Math.min(count, TAP_MIN)} of ${TAP_MIN}).`
  if (result.status === 'unsteady') hint = 'Those taps were uneven. Keep tapping at each in-breath.'
  if (result.status === 'implausible') hint = 'That does not look like breathing. Tap once per in-breath.'

  return (
    <div className="breath-tap">
      <button type="button" className="breath-tap-pad" onClick={tap}>
        Tap as you breathe in
      </button>
      <p className="pv-small" aria-live="polite">
        {hint}
      </p>
      <button type="button" className="pv-link" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </div>
  )
}
