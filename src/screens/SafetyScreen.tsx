import { useState } from 'react'
import { useT } from '../i18n/context'

interface SafetyScreenProps {
  onAccept: () => void
}

/**
 * §8.2 first listen: one screen, one acknowledgement, no dark pattern. It
 * gates sound rather than sitting in a legal annex.
 */
export function SafetyScreen({ onAccept }: SafetyScreenProps) {
  const [read, setRead] = useState(false)
  const t = useT()

  return (
    <main className="screen safety" aria-labelledby="safety-title">
      <h1 id="safety-title" className="safety-title">
        {t.safety.title}
      </h1>
      <ul className="safety-list">
        {t.safety.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>

      <label className="safety-check">
        <input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} />
        <span>{t.safety.check}</span>
      </label>

      <button type="button" className="pv-primary" disabled={!read} onClick={onAccept}>
        {t.common.continue}
      </button>
    </main>
  )
}
