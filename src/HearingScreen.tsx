import { useState } from 'react'
import { createPortal } from 'react-dom'
import { USER_GAIN_MIN_DB } from './audio/engine'

interface HearingScreenProps {
  initialGainDb: number
  /** Before the screen is completed a new user is capped 6 dB below maximum. */
  maxGainDb: number
  onAccept: (gainDb: number) => void
}

/**
 * §8.2 first run: one screen, one acknowledgement, no dark pattern, plus the
 * "set a comfortable level" step. It gates the app rather than sitting in a
 * legal annex, and the level it sets is the level the engine starts at.
 */
export function HearingScreen({
  initialGainDb,
  maxGainDb,
  onAccept,
}: HearingScreenProps) {
  const [acknowledged, setAcknowledged] = useState(false)
  const [gainDb, setGainDb] = useState(
    Math.min(Math.max(initialGainDb, USER_GAIN_MIN_DB), maxGainDb),
  )

  return createPortal(
    <div
      className="safety-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="safety-title"
    >
      <div className="safety-card">
        <h2 id="safety-title">Before you listen</h2>
        <p>
          Plantavibras plays a steady carrier with a slow pulse. It is a
          soundscape, not a treatment, and it is not a medical device.
        </p>
        <ul>
          <li>
            Keep the level comfortable: you should still hear speech at arm’s
            length over the sound. Safe-listening guidance is 80 dB for about
            40 hours a week.
          </li>
          <li>
            Binaural beats need headphones. Speaker playback is offered as a
            weaker monaural beat and is labelled as such.
          </li>
          <li>
            Sessions default to 20 minutes and stop at 60. You can end one at
            any time, and mute is always one tap away.
          </li>
          <li>
            If you feel dizzy, nauseated, or uncomfortable, stop listening.
          </li>
        </ul>

        <label className="control">
          <span>
            Comfort level
            <strong>{gainDb} dB</strong>
          </span>
          <input
            type="range"
            min={USER_GAIN_MIN_DB}
            max={maxGainDb}
            step={1}
            value={gainDb}
            onChange={(event) => setGainDb(Number(event.target.value))}
          />
        </label>
        <p className="hint">
          Pick a level where speech at arm’s length is still audible over the
          soundscape. You can change it later.
        </p>

        <label className="check">
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(event) => setAcknowledged(event.target.checked)}
          />
          <span>
            I have read this and I will stop if I feel uncomfortable.
          </span>
        </label>

        <button
          type="button"
          disabled={!acknowledged}
          onClick={() => onAccept(gainDb)}
        >
          Enter Plantavibras
        </button>
      </div>
    </div>,
    document.body,
  )
}
