export type ChipKind = 'calm' | 'excited' | 'tense' | 'fatigued' | 'character' | 'today' | 'neutral'

interface StateChipProps {
  kind: ChipKind
  children: string
}

/** A pill naming a state, with its colour dot. Colour always means state. */
export function StateChip({ kind, children }: StateChipProps) {
  return (
    <span className="pv-chip">
      <span className={`pv-dot ${kind}`} aria-hidden="true" />
      {children}
    </span>
  )
}
