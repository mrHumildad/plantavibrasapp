import { useRef, useState } from 'react'
import { analyzeVoice, type VoiceAnalysis } from './voiceAnalysis'

export type MicrophoneState = 'idle' | 'recording' | 'analyzing'

const RECORD_SECONDS = 3
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') {
    return undefined
  }
  return MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type))
}

const ERROR_HINTS: Record<string, string> = {
  NotAllowedError: 'Microphone access was refused. Allow it and try again.',
  NotFoundError: 'No microphone was found on this device.',
  NotReadableError: 'The microphone could not be started, possibly because another app is using it.',
  SecurityError: 'Microphone access needs HTTPS or localhost.',
  OverconstrainedError: 'This microphone cannot use the requested settings.',
  AbortError: 'The recording was interrupted before it finished.',
  NotSupportedError: 'This WebView cannot record audio in a supported format.',
}

function describeError(cause: unknown): string {
  if (cause instanceof DOMException) {
    const hint = ERROR_HINTS[cause.name] ?? 'The microphone could not be used.'
    // The platform's own name and message are kept: a refusal can come from the
    // OS, the WebView bridge, or the audio device, and only this text says which
    // layer failed and why, instead of blaming the permission every time.
    return cause.message ? `${hint} (${cause.name}: ${cause.message})` : `${hint} (${cause.name})`
  }
  return cause instanceof Error ? cause.message : 'Could not use the microphone.'
}

async function decodeRecording(blob: Blob) {
  const context = new AudioContext()
  try {
    const buffer = await context.decodeAudioData(await blob.arrayBuffer())
    return {
      samples: buffer.getChannelData(0),
      sampleRate: buffer.sampleRate,
    }
  } finally {
    await context.close()
  }
}

export function useMicrophone() {
  const [state, setState] = useState<MicrophoneState>('idle')
  const [error, setError] = useState<string | null>(null)
  const busyRef = useRef(false)

  async function recordAndAnalyze(): Promise<VoiceAnalysis | null> {
    if (busyRef.current) {
      return null
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone capture is not supported in this WebView.')
      return null
    }

    busyRef.current = true
    setError(null)
    setState('recording')
    let stream: MediaStream | null = null

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      })

      const mimeType = pickMimeType()
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream)
      const chunks: Blob[] = []

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunks.push(event.data)
        }
      }

      const stopped = new Promise<void>((resolve, reject) => {
        recorder.onstop = () => resolve()
        recorder.onerror = () => reject(new Error('Microphone recording failed.'))
      })

      recorder.start()
      await new Promise<void>((resolve) =>
        setTimeout(resolve, RECORD_SECONDS * 1000),
      )
      recorder.stop()
      await stopped

      stream.getTracks().forEach((track) => track.stop())
      stream = null

      setState('analyzing')
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
      const { samples, sampleRate } = await decodeRecording(blob)
      return analyzeVoice(samples, sampleRate)
    } catch (cause) {
      setError(describeError(cause))
      return null
    } finally {
      stream?.getTracks().forEach((track) => track.stop())
      busyRef.current = false
      setState('idle')
    }
  }

  return { state, error, recordAndAnalyze }
}
