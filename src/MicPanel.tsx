import { useState } from 'react'
import { randomVoiceAnalysis } from './audio/devFakeVoice'
import { useMicrophone } from './audio/useMicrophone'
import type { VoiceAnalysis } from './audio/voiceAnalysis'

type MicPanelProps = {
  beforeCapture?: () => Promise<void>
  onAnalyzed: (analysis: VoiceAnalysis) => void
}

export function MicPanel({ beforeCapture, onAnalyzed }: MicPanelProps) {
  const { state, error, recordAndAnalyze } = useMicrophone()
  const [result, setResult] = useState<VoiceAnalysis | null>(null)
  const busy = state !== 'idle'

  async function handleCapture() {
    setResult(null)
    await beforeCapture?.()
    const analysis = await recordAndAnalyze()
    if (!analysis) {
      return
    }
    setResult(analysis)
    onAnalyzed(analysis)
  }

  function handleSimulate() {
    const analysis = randomVoiceAnalysis()
    setResult(analysis)
    onAnalyzed(analysis)
  }

  return (
    <section className="tone-panel">
      <h2>Voice snapshot</h2>
      <p className="hint">
        Hold a steady “aah” for 3 seconds. Audio is analyzed on this device and
        never uploaded.
      </p>

      <button type="button" disabled={busy} onClick={() => void handleCapture()}>
        {state === 'recording'
          ? 'Recording…'
          : state === 'analyzing'
            ? 'Analyzing…'
            : 'Record voice'}
      </button>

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

      {error && <p className="status">{error}</p>}

      {!error && result && (
        <p className="status" role="status">
          {result.usable
            ? `Pitch ${Math.round(result.features.medianF0Hz)} Hz · confidence ${Math.round(result.confidence * 100)}%`
            : 'Could not find a steady voice. Try again with a clearer “aah”.'}
        </p>
      )}

      <p className="disclaimer">Acoustic estimate only — not a diagnosis.</p>
    </section>
  )
}
