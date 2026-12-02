interface ToneReadoutProps {
  label: string
  value: string
  unit?: string
  detail?: string
}

/** The one live number a screen is about. */
export function ToneReadout({ label, value, unit, detail }: ToneReadoutProps) {
  return (
    <div className="pv-readout" aria-live="polite">
      <span className="pv-label">{label}</span>
      <span className="pv-big">
        {value}
        {unit && <span className="pv-unit"> {unit}</span>}
      </span>
      {detail && <span className="pv-num">{detail}</span>}
    </div>
  )
}
