import { analyzeVoice, type VoiceAnalysis } from './voiceAnalysis'

interface AnalyzeRequest {
  id: number
  samples: Float32Array
  sampleRate: number
}

interface AnalyzeResponse {
  id: number
  analysis: VoiceAnalysis
}

// Minimal worker typing: the app's DOM lib describes `self` as a Window, and
// pulling in the webworker lib alongside it duplicates declarations.
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<AnalyzeRequest>) => void) | null
  postMessage: (message: AnalyzeResponse) => void
}

scope.onmessage = (event) => {
  const { id, samples, sampleRate } = event.data
  scope.postMessage({ id, analysis: analyzeVoice(samples, sampleRate) })
}
