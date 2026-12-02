interface QuestionScaleProps {
  name: string
  min: number
  max: number
  value: number | null
  low: string
  high: string
  onChange: (value: number) => void
}

/** One row of round options (5 or 9), anchor words under both ends. */
export function QuestionScale({ name, min, max, value, low, high, onChange }: QuestionScaleProps) {
  const options = Array.from({ length: max - min + 1 }, (_, i) => min + i)
  return (
    <div className="pv-q-scale">
      <div className="pv-scale" role="radiogroup" aria-label={`${name}: ${low} to ${high}`} data-count={options.length}>
        {options.map((option, index) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={value === option}
            aria-label={`${index + 1} of ${options.length}${index === 0 ? `, ${low}` : ''}${index === options.length - 1 ? `, ${high}` : ''}`}
            className={`pv-opt${value === option ? ' is-on' : ''}`}
            onClick={() => onChange(option)}
          />
        ))}
      </div>
      <div className="pv-ends" aria-hidden="true">
        <span>{low}</span>
        <span>{high}</span>
      </div>
    </div>
  )
}
