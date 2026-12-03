import { useEffect, useRef } from 'react'
import type { BreathState } from '../breath/pacer'
import { BreathTap } from './BreathTap'

interface BreathGuideProps {
  /** Read live each frame; null while the session is not running. */
  breathNow: () => BreathState | null
  swell: boolean
  onSwell: (on: boolean) => void
  /** Before play: offer tap-to-mark for the start rate. */
  canMatch: boolean
  startBpm: number
  onMatched: (bpm: number) => void
}

const MIN_SCALE = 0.55

/**
 * Breathing pacer: a disc that fills on the inhale and empties on the exhale,
 * with the words for each half. It moves continuously and slowly (one breath
 * is 5–10 s), never flashes, and is driven by the session clock, not by audio.
 * Updates the DOM per frame without re-rendering React.
 */
export function BreathGuide({ breathNow, swell, onSwell, canMatch, startBpm, onMatched }: BreathGuideProps) {
  const discRef = useRef<HTMLDivElement>(null)
  const wordRef = useRef<HTMLSpanElement>(null)
  const rateRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    let frame = 0
    let lastWord = ''
    let lastRate = ''
    function draw() {
      const b = breathNow()
      const disc = discRef.current
      if (disc) {
        const f = b?.fullness ?? 0
        disc.style.transform = `scale(${MIN_SCALE + (1 - MIN_SCALE) * f})`
        disc.style.opacity = String(0.35 + 0.4 * f)
      }
      const word = b ? (b.phase === 'in' ? 'Breathe in' : 'Breathe out') : 'Breathe with the circle'
      if (word !== lastWord && wordRef.current) {
        wordRef.current.textContent = word
        lastWord = word
      }
      const rate = b ? `${b.bpm.toFixed(1)} breaths a minute` : 'starts when you press play'
      if (rate !== lastRate && rateRef.current) {
        rateRef.current.textContent = rate
        lastRate = rate
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [breathNow])

  return (
    <section className="breath" aria-label="Breathing guide">
      <div className="breath-stage" aria-hidden="true">
        <div className="breath-ring" />
        <div ref={discRef} className="breath-disc" />
      </div>
      <p className="breath-word">
        <span ref={wordRef}>Breathe with the circle</span>
      </p>
      <span ref={rateRef} className="pv-num pv-small breath-rate" />
      {canMatch && <BreathTap startBpm={startBpm} onMatched={onMatched} />}
      <label className="breath-swell pv-small">
        <input type="checkbox" checked={swell} onChange={(e) => onSwell(e.target.checked)} />
        <span>
          Let the sound breathe too
          <span className="breath-hint">a slow pulse; it may feel uncomfortable for some people</span>
        </span>
      </label>
    </section>
  )
}
