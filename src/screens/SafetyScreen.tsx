import { useState } from 'react'

interface SafetyScreenProps {
  onAccept: () => void
}

/**
 * §8.2 first listen: one screen, one acknowledgement, no dark pattern. It
 * gates sound rather than sitting in a legal annex.
 */
export function SafetyScreen({ onAccept }: SafetyScreenProps) {
  const [read, setRead] = useState(false)

  return (
    <main className="screen safety" aria-labelledby="safety-title">
      <h1 id="safety-title" className="safety-title">
        Before you listen
      </h1>
      <ul className="safety-list">
        <li>This is a soundscape for relaxing or focusing. It is not a treatment or a medical device.</li>
        <li>Keep it quiet: you should still hear someone speak at arm's length.</li>
        <li>Binaural beats need headphones. On a speaker you get a gentler monaural beat.</li>
        <li>Sessions last 20 minutes and always stop at 60. Mute is one tap away.</li>
        <li>If you feel dizzy or uncomfortable, stop.</li>
      </ul>

      <label className="safety-check">
        <input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} />
        <span>I have read this and will stop if I feel uncomfortable.</span>
      </label>

      <button type="button" className="pv-primary" disabled={!read} onClick={onAccept}>
        Continue
      </button>
    </main>
  )
}
