import type { ReactNode } from 'react'

export type Quadrant = 'calm' | 'excited' | 'tense' | 'fatigued'

interface AuraProps {
  /** The quadrant that tints the glow. Neutral (olive wash) when omitted. */
  quadrant?: Quadrant
  children?: ReactNode
}

/**
 * The full-screen colour field behind Home and Trip: one soft radial glow on
 * `ground`. Changes cross-fade over seconds; it never pulses (≤ 3 Hz rule).
 */
export function Aura({ quadrant, children }: AuraProps) {
  return (
    <div className="pv-aura-screen" data-quadrant={quadrant ?? 'neutral'}>
      <div className="pv-aura-glow" aria-hidden="true" />
      <div className="pv-aura-content">{children}</div>
    </div>
  )
}
