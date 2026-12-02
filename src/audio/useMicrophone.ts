import { useEffect, useRef, useState } from 'react'
import {
  aggregateTrials,
  analyzeVoice,
  TRIAL_COUNT,
  type VoiceAnalysis,
} from './voiceAnalysis'
import {
  describeProcessing,
  fingerprintFor,
  type MicProcessing,
} from './micSettings'

export type MicrophoneState = 'idle' | 'countdown' | 'recording' | 'analyzing'

/** §2.2 asks for three to five seconds; four keeps three trials inside ~20 s. */
export const TRIAL_SECONDS = 4
const COUNTDOWN_SECONDS = 3
const TRIAL_GAP_MS = 700
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']

export interface CaptureMeta {
  fingerprint: string
  processing: MicProcessing
  trials: VoiceAnalysis[]
}

export interface CaptureResult {
  analysis: VoiceAnalysis
  meta: CaptureMeta
}

export interface MicrophoneHook {
  state: MicrophoneState
  /** 1-based index of the trial in progress, 0 when idle. */
  trial: number
  totalTrials: number
  countdown: number
  /** Smoothed input level, 0..1, for the capture meter. */
  level: number
  error: string | null
  trials: VoiceAnalysis[]
  processing: MicProcessing | null
  runTrials: () => Promise<CaptureResult | null>
  cancel: () => void
}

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

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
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

function recordTrial(stream: MediaStream): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    const mimeType = pickMimeType()
    let recorder: MediaRecorder
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream)
    } catch (cause) {
      reject(cause)
      return
    }

    const chunks: Blob[] = []
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunks.push(event.data)
      }
    }
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }))
    }
    recorder.onerror = () => reject(new Error('Microphone recording failed.'))

    recorder.start()
    setTimeout(() => {
      if (recorder.state !== 'inactive') {
        recorder.stop()
      }
    }, TRIAL_SECONDS * 1000)
  })
}

export function useMicrophone(): MicrophoneHook {
  const [state, setState] = useState<MicrophoneState>('idle')
  const [trial, setTrial] = useState(0)
  const [countdown, setCountdown] = useState(0)
  const [level, setLevel] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [trials, setTrials] = useState<VoiceAnalysis[]>([])
  const [processing, setProcessing] = useState<MicProcessing | null>(null)
  const busyRef = useRef(false)
  const cancelledRef = useRef(false)
  const workerRef = useRef<Worker | null>(null)
  const pendingRef = useRef(new Map<number, (analysis: VoiceAnalysis) => void>())
  const requestRef = useRef(0)

  useEffect(() => {
    return () => {
      workerRef.current?.terminate()
      workerRef.current = null
    }
  }, [])

  /**
   * Analysis runs in a module worker so decoding a four-second take cannot
   * stall the UI. If the platform refuses the worker (older WebViews, tests),
   * the same pure function runs inline; the result is identical.
   */
  function analyzeOffThread(
    samples: Float32Array,
    sampleRate: number,
  ): Promise<VoiceAnalysis> {
    if (!workerRef.current && typeof Worker !== 'undefined') {
      try {
        const worker = new Worker(new URL('./voiceWorker.ts', import.meta.url), {
          type: 'module',
        })
        worker.onmessage = (
          event: MessageEvent<{ id: number; analysis: VoiceAnalysis }>,
        ) => {
          const resolve = pendingRef.current.get(event.data.id)
          pendingRef.current.delete(event.data.id)
          resolve?.(event.data.analysis)
        }
        workerRef.current = worker
      } catch {
        workerRef.current = null
      }
    }

    const worker = workerRef.current
    if (!worker) {
      return Promise.resolve(analyzeVoice(samples, sampleRate))
    }

    const id = ++requestRef.current
    return new Promise<VoiceAnalysis>((resolve) => {
      pendingRef.current.set(id, resolve)
      const copy = new Float32Array(samples)
      worker.postMessage({ id, samples: copy, sampleRate }, [copy.buffer])
    })
  }

  function openMeter(stream: MediaStream): () => Promise<void> {
    const context = new AudioContext()
    const source = context.createMediaStreamSource(stream)
    const analyser = context.createAnalyser()
    analyser.fftSize = 1024
    source.connect(analyser)
    const data = new Float32Array(analyser.fftSize)
    let frame = 0

    const tick = () => {
      analyser.getFloatTimeDomainData(data)
      let sum = 0
      for (let i = 0; i < data.length; i++) {
        sum += data[i] * data[i]
      }
      setLevel(Math.min(1, Math.sqrt(sum / data.length) * 4))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)

    return async () => {
      cancelAnimationFrame(frame)
      source.disconnect()
      analyser.disconnect()
      setLevel(0)
      await context.close()
    }
  }

  async function runTrials(): Promise<CaptureResult | null> {
    if (busyRef.current) {
      return null
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone capture is not supported in this WebView.')
      return null
    }

    busyRef.current = true
    cancelledRef.current = false
    setError(null)
    setTrials([])
    setProcessing(null)
    setCountdown(0)
    setState('idle')

    let stream: MediaStream | null = null
    let closeMeter: (() => Promise<void>) | null = null

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      })

      const track = stream.getAudioTracks()[0]
      const settings = track?.getSettings?.() ?? {}
      const report = describeProcessing(settings)
      const fingerprint = fingerprintFor(settings)
      setProcessing(report)
      closeMeter = openMeter(stream)

      const results: VoiceAnalysis[] = []
      for (let index = 0; index < TRIAL_COUNT; index++) {
        setTrial(index + 1)

        for (let value = COUNTDOWN_SECONDS; value > 0; value--) {
          if (cancelledRef.current) {
            return null
          }
          setState('countdown')
          setCountdown(value)
          await sleep(1000)
        }

        if (cancelledRef.current) {
          return null
        }
        setCountdown(0)
        setState('recording')
        const blob = await recordTrial(stream)

        setState('analyzing')
        const decoded = await decodeRecording(blob)
        const analysis = await analyzeOffThread(decoded.samples, decoded.sampleRate)
        results.push(analysis)
        setTrials([...results])

        if (index < TRIAL_COUNT - 1) {
          await sleep(TRIAL_GAP_MS)
        }
      }

      const analysis = aggregateTrials(results)
      if (!analysis) {
        setError(
          'Could not find a steady voice in at least two trials. Try again with a clearer “aah”.',
        )
        return null
      }

      return {
        analysis,
        meta: { fingerprint, processing: report, trials: results },
      }
    } catch (cause) {
      setError(describeError(cause))
      return null
    } finally {
      stream?.getTracks().forEach((track) => track.stop())
      await closeMeter?.()
      busyRef.current = false
      setTrial(0)
      setCountdown(0)
      setState('idle')
    }
  }

  function cancel() {
    cancelledRef.current = true
  }

  return {
    state,
    trial,
    totalTrials: TRIAL_COUNT,
    countdown,
    level,
    error,
    trials,
    processing,
    runTrials,
    cancel,
  }
}
