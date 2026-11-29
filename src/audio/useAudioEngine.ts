import { useEffect, useRef, useState } from 'react'
import {
  createAudioEngine,
  DEFAULT_BEAT_HZ,
  DEFAULT_CARRIER_HZ,
  type AudioEngine,
  type PlaybackMode,
} from './engine'

export type HeadphoneCheck = 'idle' | 'testing' | 'prompt' | 'passed' | 'monaural'

export function useAudioEngine() {
  const engineRef = useRef<AudioEngine | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [headphoneCheck, setHeadphoneCheck] = useState<HeadphoneCheck>('idle')
  const [carrierHz, setCarrierHzState] = useState(DEFAULT_CARRIER_HZ)
  const [beatHz, setBeatHzState] = useState(DEFAULT_BEAT_HZ)

  useEffect(() => {
    const engine = createAudioEngine({
      carrierHz: DEFAULT_CARRIER_HZ,
      beatHz: DEFAULT_BEAT_HZ,
    })
    engineRef.current = engine

    return () => {
      engineRef.current = null
      void engine.dispose()
    }
  }, [])

  async function testHeadphones() {
    const engine = engineRef.current
    if (!engine || headphoneCheck === 'testing') {
      return
    }

    setError(null)
    setHeadphoneCheck('testing')
    try {
      if (engine.isRunning) {
        await engine.stop()
        setIsPlaying(false)
      }
      await engine.runChannelTest()
      setHeadphoneCheck('prompt')
    } catch (cause) {
      setHeadphoneCheck('idle')
      setError(cause instanceof Error ? cause.message : 'Could not run the headphone check.')
    }
  }

  function confirmHeadphones(passed: boolean) {
    engineRef.current?.setHeadphonesVerified(passed)
    setHeadphoneCheck(passed ? 'passed' : 'monaural')
  }

  async function start(): Promise<boolean> {
    const engine = engineRef.current
    if (!engine) {
      return false
    }
    if (headphoneCheck !== 'passed' && headphoneCheck !== 'monaural') {
      setError('Run the headphone check before playing audio.')
      return false
    }

    const mode: PlaybackMode = headphoneCheck === 'passed' ? 'binaural' : 'monaural'
    setError(null)
    try {
      await engine.start(mode)
      setIsPlaying(engine.isRunning)
      return engine.isRunning
    } catch (cause) {
      setIsPlaying(false)
      setError(cause instanceof Error ? cause.message : 'Could not start audio.')
      return false
    }
  }

  async function stop() {
    const engine = engineRef.current
    if (!engine) {
      return
    }

    try {
      await engine.stop()
    } finally {
      setIsPlaying(false)
    }
  }

  function setCarrierHz(value: number) {
    setCarrierHzState(value)
    engineRef.current?.setCarrierHz(value)
  }

  function setBeatHz(value: number) {
    setBeatHzState(value)
    engineRef.current?.setBeatHz(value)
  }

  /** Applies an interpolated tone from the trip scene in one update. */
  function setTone(nextCarrierHz: number, nextBeatHz: number) {
    setCarrierHzState(nextCarrierHz)
    setBeatHzState(nextBeatHz)
    engineRef.current?.setCarrierHz(nextCarrierHz)
    engineRef.current?.setBeatHz(nextBeatHz)
  }

  return {
    isPlaying,
    error,
    headphoneCheck,
    testHeadphones,
    confirmHeadphones,
    start,
    stop,
    carrierHz,
    beatHz,
    setCarrierHz,
    setBeatHz,
    setTone,
  }
}
