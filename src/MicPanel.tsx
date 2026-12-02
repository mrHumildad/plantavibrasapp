import { useState } from 'react'
import { randomVoiceAnalysis } from './audio/devFakeVoice'
import { useMicrophone } from './audio/useMicrophone'
import type { VoiceAnalysis } from './audio/voiceAnalysis'

export interface AnalyzedMeta {
  /** null for the dev simulator, which has no microphone signature. */
  fingerprint: string | null
  trials: number
  processingActive: boolean
}

type MicPanelProps = {
  beforeCapture?: () => Promise<void>
  onAnalyzed: (analysis: VoiceAnalysis, meta: AnalyzedMeta) => void
  baselineStatus?: string | null
}

export function MicPanel({
  beforeCapture,
  onAnalyzed,
  baselineStatus,
}: MicPanelProps) {
  const {
    state,
    trial,
    totalTrials,
    countdown,
    level,
    error,
    trials,
    processing,
    runTrials,
    cancel,
  } = useMicrophone()
  const [result, setResult] = useState<VoiceAnalysis | null>(null)
  const busy = state !== 'idle'

  async function handleCapture() {
    setResult(null)
    await beforeCapture?.()
    const capture = await runTrials()
    if (!capture) {
      return
    }
    setResult(capture.analysis)
    onAnalyzed(capture.analysis, {
      fingerprint: capture.meta.fingerprint,
      trials: capture.meta.trials.length,
      processingActive: capture.meta.processing.active,
    })
  }

  function handleSimulate() {
    const analysis = randomVoiceAnalysis()
    setResult(analysis)
    onAnalyzed(analysis, {
      fingerprint: null,
      trials: 1,
      processingActive: false,
    })
  }

  const status =
    state === 'countdown'
      ? `Trial ${trial} of ${totalTrials} — get ready`
      : state === 'recording'
        ? `Trial ${trial} of ${totalTrials} — hold a steady “aah”`
        : state === 'analyzing'
          ? `Trial ${trial} of ${totalTrials} — analyzing`
          : null

  return (
    <section className="tone-panel">
      <h2>Voice snapshot</h2>
      <p className="hint">
        Hold a steady “aah” three times, four seconds each, phone at arm’s
        length and microphone unobstructed. Audio is analyzed on this device and
        never uploaded.
      </p>

      <button type="button" disabled={busy} onClick={() => void handleCapture()}>
        {busy ? 'Recording…' : 'Record voice (3 trials)'}
      </button>

      {busy && (
        <button type="button" className="secondary" onClick={cancel}>
          Cancel
        </button>
      )}

      {import.meta.env.DEV && (
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={handleSimulate}
        >
          Simulate voice (dev)
        </button>
      )}

      {busy && (
        <div className="capture">
          <p className="capture__status" role="status">
            {status}
          </p>
          {state === 'countdown' && (
            <p className="countdown" aria-hidden="true">
              {countdown}
            </p>
          )}
          <div
            className="level-meter"
            role="meter"
            aria-label="Microphone input level"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(level * 100)}
          >
            <span style={{ width: `${Math.round(level * 100)}%` }} />
          </div>
          <div className="trial-dots" aria-hidden="true">
            {Array.from({ length: totalTrials }, (_, index) => (
              <span
                key={index}
                className={
                  index < trials.length
                    ? 'done'
                    : index === trial - 1
                      ? 'active'
                      : ''
                }
              />
            ))}
          </div>
        </div>
      )}

      {processing?.active && (
        <p className="mic-warning">
          This device applied {processing.details.join(', ')} to the
          microphone despite the request. Pitch and steadiness readings are
          less reliable, so this take is kept out of your baseline.
        </p>
      )}

      {trials.length > 0 && (
        <p className="hint">
          {trials
            .map((analysis, index) =>
              analysis.usable
                ? `Trial ${index + 1}: ${Math.round(analysis.features.medianF0Hz)} Hz`
                : `Trial ${index + 1}: unusable`,
            )
            .join(' · ')}
        </p>
      )}

      {error && <p className="status">{error}</p>}

      {!error && result && (
        <p className="status" role="status">
          {result.usable
            ? `Pitch ${Math.round(result.features.medianF0Hz)} Hz · confidence ${Math.round(result.confidence * 100)}%`
            : 'Could not find a steady voice. Try again with a clearer “aah”.'}
        </p>
      )}

      {baselineStatus && <p className="hint">{baselineStatus}</p>}

      <p className="disclaimer">Acoustic estimate only — not a diagnosis.</p>
    </section>
  )
}
