import type { Ear, HeadphoneTestState } from '../audio/headphoneTest'

interface HeadphoneStepProps {
  state: HeadphoneTestState
  onStart: () => void
  onAnswer: (heard: Ear | 'unsure') => void
  onSpeaker: () => void
}

/** AS-8: a short left/right check, then binaural; otherwise the monaural beat. */
export function HeadphoneStep({ state, onStart, onAnswer, onSpeaker }: HeadphoneStepProps) {
  if (state.status === 'playing' || state.status === 'asking') {
    const round = state.round + 1
    return (
      <section className="hp" aria-live="polite">
        <p className="pv-label">
          Check {round} of {state.plan.length}
        </p>
        <h2 className="hp-title">{state.status === 'playing' ? 'Listen…' : 'Which ear?'}</h2>
        <div className="hp-row">
          <button type="button" className="pv-quiet hp-ear" disabled={state.status !== 'asking'} onClick={() => onAnswer('left')}>
            Left
          </button>
          <button type="button" className="pv-quiet hp-ear" disabled={state.status !== 'asking'} onClick={() => onAnswer('right')}>
            Right
          </button>
        </div>
        <button type="button" className="pv-link" disabled={state.status !== 'asking'} onClick={() => onAnswer('unsure')}>
          I can't tell
        </button>
      </section>
    )
  }

  const failed = state.status === 'failed'
  return (
    <section className="hp">
      <h2 className="hp-title">{failed ? 'Not confirmed' : 'Headphones on?'}</h2>
      <p className="pv-small hp-text">
        {failed
          ? "We couldn't confirm stereo headphones. Check they're on the right way, or use the speaker."
          : 'A short tone plays in one ear, twice. Tell us which.'}
      </p>
      <button type="button" className="pv-primary" onClick={onStart}>
        {failed ? 'Try again' : 'Check headphones'}
      </button>
      <button type="button" className="pv-link" onClick={onSpeaker}>
        Use the speaker (monaural beat)
      </button>
    </section>
  )
}
