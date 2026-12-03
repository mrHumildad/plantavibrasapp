import { PATTERNS, PATTERN_HINT, type Pattern } from '../scape/patterns'
import { midiName, SCALE_NAMES, type ScaleName } from '../scape/scales'
import {
  FEED_SPECS,
  PAD_SPECS,
  RAIN_SPECS,
  validateScape,
  type Feeds,
  type ParamSpec,
  type Scape,
  type Wave,
} from '../scape/scape'

interface SoundLabProps {
  a: Scape
  b: Scape
  onChange: (a: Scape, b: Scape) => void
  /** Weather feeds for A (from the inner weather); changing one regenerates A. */
  feeds?: Feeds
  onFeeds?: (feeds: Feeds) => void
  aLabel: string
  bLabel: string
}

function fmt(spec: ParamSpec, value: number) {
  if (spec.key === 'rootMidi') return `${midiName(value)}`
  return spec.step >= 1 ? String(Math.round(value)) : value.toFixed(spec.step < 0.05 ? 2 : 1)
}

/**
 * Every parameter of sound A (start) and sound B (destination), editable.
 * For experimenting with real trips while the data feeds are still mocks.
 */
export function SoundLab({ a, b, onChange, feeds, onFeeds, aLabel, bLabel }: SoundLabProps) {
  function setPad(which: 'a' | 'b', key: string, value: unknown) {
    const s = which === 'a' ? a : b
    const next = validateScape({ ...s, pad: { ...s.pad, [key]: value } })
    onChange(which === 'a' ? next : a, which === 'b' ? next : b)
  }
  function setRain(which: 'a' | 'b', key: string, value: number) {
    const s = which === 'a' ? a : b
    const next = validateScape({ ...s, rain: { ...s.rain, [key]: value } })
    onChange(which === 'a' ? next : a, which === 'b' ? next : b)
  }

  const slider = (which: 'a' | 'b', spec: ParamSpec, value: number, set: (v: number) => void) => (
    <td>
      <input
        type="range"
        min={spec.min}
        max={spec.max}
        step={spec.step}
        value={value}
        aria-label={`${spec.label} ${which === 'a' ? aLabel : bLabel}`}
        onChange={(e) => set(Number(e.target.value))}
      />
      <span className="lab-val">{fmt(spec, value)}</span>
    </td>
  )

  const select = <T extends string>(which: 'a' | 'b', label: string, options: readonly T[], value: T, set: (v: T) => void) => (
    <td>
      <select aria-label={`${label} ${which === 'a' ? aLabel : bLabel}`} value={value} onChange={(e) => set(e.target.value as T)}>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </td>
  )

  return (
    <div className="lab">
      {feeds && onFeeds && (
        <table className="lab-table">
          <caption className="pv-label">Inner weather (regenerates A)</caption>
          <tbody>
            {FEED_SPECS.map((spec) => (
              <tr key={spec.key}>
                <th>{spec.label}</th>
                <td colSpan={2}>
                  <input
                    type="range"
                    min={spec.min}
                    max={spec.max}
                    step={spec.step}
                    value={feeds[spec.key]}
                    aria-label={spec.label}
                    onChange={(e) => onFeeds({ ...feeds, [spec.key]: Number(e.target.value) })}
                  />
                  <span className="lab-val">{feeds[spec.key].toFixed(2)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <table className="lab-table">
        <caption className="pv-label">Pad (lalluvia clouds)</caption>
        <thead>
          <tr>
            <th />
            <th>A · {aLabel}</th>
            <th>B · {bLabel}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>scale</th>
            {select('a', 'scale', SCALE_NAMES, a.pad.scale, (v: ScaleName) => setPad('a', 'scale', v))}
            {select('b', 'scale', SCALE_NAMES, b.pad.scale, (v: ScaleName) => setPad('b', 'scale', v))}
          </tr>
          <tr>
            <th title={PATTERNS.map((p) => `${p}: ${PATTERN_HINT[p]}`).join('\n')}>pattern</th>
            {select('a', 'pattern', PATTERNS, a.pad.pattern, (v: Pattern) => setPad('a', 'pattern', v))}
            {select('b', 'pattern', PATTERNS, b.pad.pattern, (v: Pattern) => setPad('b', 'pattern', v))}
          </tr>
          <tr>
            <th>wave</th>
            {select('a', 'wave', ['sine', 'triangle'] as const, a.pad.wave, (v: Wave) => setPad('a', 'wave', v))}
            {select('b', 'wave', ['sine', 'triangle'] as const, b.pad.wave, (v: Wave) => setPad('b', 'wave', v))}
          </tr>
          {PAD_SPECS.map((spec) => (
            <tr key={spec.key}>
              <th>{spec.label}</th>
              {slider('a', spec, a.pad[spec.key] as number, (v) => setPad('a', spec.key, v))}
              {slider('b', spec, b.pad[spec.key] as number, (v) => setPad('b', spec.key, v))}
            </tr>
          ))}
        </tbody>
      </table>

      <table className="lab-table">
        <caption className="pv-label">Rain (brown noise, band-pass)</caption>
        <tbody>
          {RAIN_SPECS.map((spec) => (
            <tr key={spec.key}>
              <th>{spec.label}</th>
              {slider('a', spec, a.rain[spec.key], (v) => setRain('a', spec.key, v))}
              {slider('b', spec, b.rain[spec.key], (v) => setRain('b', spec.key, v))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
