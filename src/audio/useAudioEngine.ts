import { useCallback, useEffect, useRef, useState } from 'react'
import {
  createAudioEngine,
  DEFAULT_BEAT_HZ,
  DEFAULT_CARRIER_HZ,
  type AudioEngine,
  type PlaybackMode,
} from './engine'
import {
  createSessionClock,
  DEFAULT_SESSION_SECONDS,
  type SessionClock,
  type SessionSnapshot,
} from '../session/sessionClock'

export type HeadphoneCheck = 'idle' | 'testing' | 'prompt' | 'passed' | 'monaural'

export interface AudioEngineHook {
  isPlaying: boolean
  error: string | null
  headphoneCheck: HeadphoneCheck
  carrierHz: number
  beatHz: number
  userGainDb: number
  muted: boolean
  session: SessionSnapshot
  sessionMinutes: number
  testHeadphones: () => Promise<void>
  confirmHeadphones: (passed: boolean) => void
  start: () => Promise<boolean>
  stop: () => Promise<void>
  setCarrierHz: (hz: number) => void
  setBeatHz: (hz: number) => void
  setTone: (carrierHz: number, beatHz: number) => void
  setUserGain: (db: number) => void
  toggleMute: () => void
  setSessionMinutes: (minutes: number) => void
  newSession: (minutes?: number) => void
  endSession: () => void
}

export function useAudioEngine(): AudioEngineHook {
  const engineRef = useRef<AudioEngine | null>(null)
  // Created once; a lazy state initializer keeps it out of the render path.
  const [clock] = useState<SessionClock>(() => createSessionClock())

  const [isPlaying, setIsPlaying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [headphoneCheck, setHeadphoneCheck] = useState<HeadphoneCheck>('idle')
  const [carrierHz, setCarrierHzState] = useState(DEFAULT_CARRIER_HZ)
  const [beatHz, setBeatHzState] = useState(DEFAULT_BEAT_HZ)
  const [userGainDb, setUserGainState] = useState(-12)
  const [muted, setMutedState] = useState(false)
  const [session, setSession] = useState<SessionSnapshot>(() => clock.snapshot())
  const [sessionMinutes, setSessionMinutesState] = useState(
    DEFAULT_SESSION_SECONDS / 60,
  )
  const handledState = useRef(session.state)

  /**
   * One place for clock transitions. Called from the poll and from the actions,
   * so a fade that starts while the tab is visible lands in the same branch as
   * one the user asked for, and the engine stop is never scheduled twice.
   */
  const applySnapshot = useCallback(
    (snapshot: SessionSnapshot) => {
      setSession(snapshot)
      if (snapshot.state === handledState.current) {
        return
      }
      handledState.current = snapshot.state

      const engine = engineRef.current
      if (!engine) {
        return
      }

      if (snapshot.state === 'fading') {
        void engine.stop({ fadeSeconds: Math.max(1, snapshot.remainingSeconds) })
        setIsPlaying(false)
      } else if (snapshot.state === 'ended') {
        void engine.stop()
        setIsPlaying(false)
        setError('The session ended. Start a new session to listen again.')
      }
    },
    [],
  )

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

  // The clock is polled rather than scheduled so an injected clock and a real
  // one behave the same, and so a suspended tab cannot skip the fade.
  useEffect(() => {
    const timer = setInterval(() => {
      applySnapshot(clock.snapshot())
    }, 500)
    return () => clearInterval(timer)
  }, [applySnapshot, clock])

  // §8.7 / AS-7: on hidden, fade out and suspend; never resume on its own.
  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState !== 'hidden') {
        return
      }
      const engine = engineRef.current
      if (engine?.isRunning) {
        void engine.suspend()
        setIsPlaying(false)
        setError('Audio paused when the app went to the background. Press start to resume.')
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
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

    const snapshot = clock.snapshot()
    if (snapshot.state === 'ended') {
      setError('This session has ended. Start a new session to listen again.')
      return false
    }
    if (snapshot.state === 'fading') {
      setError('The session is fading out and cannot be restarted.')
      return false
    }
    if (snapshot.state === 'idle') {
      clock.start()
      applySnapshot(clock.snapshot())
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

  function setUserGain(db: number) {
    setUserGainState(db)
    engineRef.current?.setUserGainDb(db)
  }

  function toggleMute() {
    setMutedState((previous) => {
      const next = !previous
      engineRef.current?.setMuted(next)
      return next
    })
  }

  function setSessionMinutes(minutes: number) {
    setSessionMinutesState(minutes)
    clock.setDuration(minutes * 60)
    applySnapshot(clock.snapshot())
  }

  function newSession(minutes?: number) {
    const length = minutes ?? sessionMinutes
    clock.restart(length * 60)
    handledState.current = clock.snapshot().state
    applySnapshot(clock.snapshot())
    setError(null)
  }

  function endSession() {
    clock.endNow()
    applySnapshot(clock.snapshot())
  }

  return {
    isPlaying,
    error,
    headphoneCheck,
    carrierHz,
    beatHz,
    userGainDb,
    muted,
    session,
    sessionMinutes,
    testHeadphones,
    confirmHeadphones,
    start,
    stop,
    setCarrierHz,
    setBeatHz,
    setTone,
    setUserGain,
    toggleMute,
    setSessionMinutes,
    newSession,
    endSession,
  }
}
