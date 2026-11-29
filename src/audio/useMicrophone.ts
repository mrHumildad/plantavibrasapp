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

function describeError(cause: unknown): string {
  if (cause instanceof DOMException) {
    switch (cause.name) {
      case 'NotAllowedError':
        return 'Microphone access was denied. Allow it and try again.'
      case 'NotFoundError':
        return 'No microphone was found on this device.'
      case 'NotReadableError':
        return 'The microphone is already in use by another app.'
      case 'SecurityError':
        return 'Microphone access needs HTTPS or localhost.'
      default:
        break
    }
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
