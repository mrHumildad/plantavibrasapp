import type { Ear, HeadphoneTestState } from '../audio/headphoneTest'
import { useT } from '../i18n/context'

interface HeadphoneStepProps {
  state: HeadphoneTestState
  onStart: () => void
  onAnswer: (heard: Ear | 'unsure') => void
  onSpeaker: () => void
}

/** AS-8: a short left/right check, then binaural; otherwise the monaural beat. */
export function HeadphoneStep({ state, onStart, onAnswer, onSpeaker }: HeadphoneStepProps) {
  const t = useT()
  if (state.status === 'playing' || state.status === 'asking') {
    const round = state.round + 1
    return (
      <section className="hp" aria-live="polite">
        <p className="pv-label">
          {t.headphones.check(round, state.plan.length)}
        </p>
        <h2 className="hp-title">{state.status === 'playing' ? t.headphones.listen : t.headphones.whichEar}</h2>
        <div className="hp-row">
          <button type="button" className="pv-quiet hp-ear" disabled={state.status !== 'asking'} onClick={() => onAnswer('left')}>
            {t.headphones.left}
          </button>
          <button type="button" className="pv-quiet hp-ear" disabled={state.status !== 'asking'} onClick={() => onAnswer('right')}>
            {t.headphones.right}
          </button>
        </div>
        <button type="button" className="pv-link" disabled={state.status !== 'asking'} onClick={() => onAnswer('unsure')}>
          {t.headphones.cantTell}
        </button>
      </section>
    )
  }

  const failed = state.status === 'failed'
  return (
    <section className="hp">
      <h2 className="hp-title">{failed ? t.headphones.notConfirmed : t.headphones.on}</h2>
      <p className="pv-small hp-text">
        {failed ? t.headphones.failedText : t.headphones.intro}
      </p>
      <button type="button" className="pv-primary" onClick={onStart}>
        {failed ? t.common.tryAgain : t.headphones.checkBtn}
      </button>
      <button type="button" className="pv-link" onClick={onSpeaker}>
        {t.headphones.useSpeaker}
      </button>
    </section>
  )
}
