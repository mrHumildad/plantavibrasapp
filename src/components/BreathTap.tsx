import { useState } from 'react'
import { PACER_START_BPM, rateFromTaps, TAP_MIN, type TapResult } from '../breath/pacer'
import { useT } from '../i18n/context'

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
  const t = useT()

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
            {t.breath.youBreathe(round(matched))}
            {round(matched) !== round(startBpm) && t.breath.guideStarts(round(startBpm))}.{' '}
          </>
        ) : (
          <>{t.breath.startsAt(PACER_START_BPM)} </>
        )}
        <button type="button" className="pv-link" onClick={start}>
          {matched !== null ? t.breath.tapAgain : t.breath.match}
        </button>
      </p>
    )
  }

  const count = result.status === 'need-more' ? result.taps : taps.length
  let hint = t.breath.tapHint(Math.min(count, TAP_MIN), TAP_MIN)
  if (result.status === 'unsteady') hint = t.breath.unsteady
  if (result.status === 'implausible') hint = t.breath.implausible

  return (
    <div className="breath-tap">
      <button type="button" className="breath-tap-pad" onClick={tap}>
        {t.breath.padLabel}
      </button>
      <p className="pv-small" aria-live="polite">
        {hint}
      </p>
      <button type="button" className="pv-link" onClick={() => setOpen(false)}>
        {t.common.cancel}
      </button>
    </div>
  )
}
