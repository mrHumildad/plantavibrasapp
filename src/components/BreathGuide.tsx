import { useEffect, useRef } from 'react'
import type { BreathState } from '../breath/pacer'
import { useT } from '../i18n/context'

interface BreathGuideProps {
  /** Read live each frame; null while the session is not running. */
  breathNow: () => BreathState | null
}

const MIN_SCALE = 0.55

/**
 * Breathing pacer: a disc that fills on the inhale and empties on the exhale,
 * with no text. It moves continuously and slowly (one breath
 * is 5–10 s), never flashes, and is driven by the session clock, not by audio.
 * Updates the DOM per frame without re-rendering React.
 */
export function BreathGuide({ breathNow }: BreathGuideProps) {
  const discRef = useRef<HTMLDivElement>(null)
  const t = useT()

  useEffect(() => {
    let frame = 0
    function draw() {
      const b = breathNow()
      const disc = discRef.current
      if (disc) {
        const f = b?.fullness ?? 0
        disc.style.transform = `scale(${MIN_SCALE + (1 - MIN_SCALE) * f})`
        disc.style.opacity = String(0.35 + 0.4 * f)
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [breathNow])

  return (
    <section className="breath" aria-label={t.breath.guide}>
      <div className="breath-stage" aria-hidden="true">
        <div className="breath-ring" />
        <div ref={discRef} className="breath-disc" />
      </div>
    </section>
  )
}
