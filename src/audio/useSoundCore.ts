import { useCallback, useEffect, useRef, useState } from 'react'
import { createSoundEngine, type SoundEngine } from './engine'
import {
  answer as answerTest,
  cannotTell,
  makePlan,
  startTest,
  toneFinished,
  type Ear,
  type HeadphoneTestState,
} from './headphoneTest'
import { DEFAULT_TONE } from './limits'
import { toneForPoint, type PlaybackMode, type Tone } from './tone'
import { ease, positionAt, type TripPlan, type TripPosition } from '../trip/tripPlan'
import { blendScape, type Scape } from '../scape/scape'
import { createScapePlayer, type ScapePlayer } from './layers/scapePlayer'
import type { NoteEvent } from './layers/padLayer'
import {
  createSessionClock,
  type SessionClock,
  type SessionSnapshot,
} from '../session/sessionClock'

export interface SoundCore {
  playing: boolean
  /** Chosen playback mode for this session; null until the headphone step. */
  listenMode: PlaybackMode | null
  headphone: HeadphoneTestState
  muted: boolean
  userGainDb: number
  tone: Tone
  session: SessionSnapshot
  /** Where the trip is now (null without a route). */
  position: TripPosition | null
  /** The tone the route asks for; `tone` may trail it under the slew limit. */
  targetTone: Tone | null
  /** The sound right now (blend of A and B), for the readout and visuals. */
  scape: Scape | null
  /** Cross-fade position, 0 = A … 1 = B. */
  mix: number
  /** Live edits from the sound lab. */
  setScapes(a: Scape, b: Scape): void
  /** Listen to pad notes as they sound (for visuals). Returns unsubscribe. */
  subscribeNotes(listener: (e: NoteEvent) => void): () => void
  notice: string | null
  error: string | null
  runHeadphoneTest(): Promise<void>
  answerHeadphone(heard: Ear | 'unsure'): Promise<void>
  chooseMonaural(): void
  play(): Promise<void>
  pause(): void
  toggleMute(): void
  setUserGain(db: number): void
  setTone(tone: Tone): void
  endSession(): void
}

const POLL_MS = 250

/**
 * Thin React wrapper over the engine and the session clock. All audio starts
 * from handlers the user triggers (AS-11); nothing here plays on mount, focus
 * or return from the background.
 */
export interface SoundPlan {
  /** Tone to play (the check-in start point until the trip glide exists). */
  tone: Tone
  /** Selected session length; the clock still stops at 60 minutes. */
  minutes: number
  /** No headphones: skip the check and use the speaker (monaural) beat. */
  speakerOnly: boolean
  /** The iso trip; the tone follows it, slew-limited (AS-4). */
  route?: TripPlan
  /** lalluvia-style sounds to travel between (pad + rain). */
  scapes?: { a: Scape; b: Scape }
  /** Seed for every musical choice, so a trip can be replayed. */
  seed?: number
}

export function useSoundCore(initialGainDb: number, plan?: SoundPlan): SoundCore {
  const engineRef = useRef<SoundEngine | null>(null)
  const [clock] = useState<SessionClock>(() =>
    createSessionClock(plan ? { durationSeconds: plan.minutes * 60 } : undefined),
  )

  const [playing, setPlaying] = useState(false)
  const [listenMode, setListenMode] = useState<PlaybackMode | null>(plan?.speakerOnly ? 'monaural' : null)
  const [headphone, setHeadphone] = useState<HeadphoneTestState>({ status: 'idle' })
  const headphoneRef = useRef(headphone)
  const [muted, setMuted] = useState(false)
  const [userGainDb, setUserGainDb] = useState(initialGainDb)
  const [tone, setToneState] = useState<Tone>(() => ({ ...(plan?.tone ?? DEFAULT_TONE) }))
  const [session, setSession] = useState<SessionSnapshot>(() => clock.snapshot())
  const handledState = useRef(session.state)
  // The plan is fixed for this screen's lifetime (the parent remounts per trip).
  const [planAtMount] = useState(plan)
  const [position, setPosition] = useState<TripPosition | null>(() =>
    planAtMount?.route ? positionAt(planAtMount.route, 0) : null,
  )
  const [targetTone, setTargetTone] = useState<Tone | null>(() =>
    planAtMount?.route ? toneForPoint(planAtMount.route.start) : null,
  )
  const scapesRef = useRef(planAtMount?.scapes ?? null)
  const playerRef = useRef<ScapePlayer | null>(null)
  const noteListeners = useRef(new Set<(e: NoteEvent) => void>())
  const [scape, setScape] = useState<Scape | null>(() =>
    planAtMount?.scapes ? blendScape(planAtMount.scapes.a, planAtMount.scapes.b, 0) : null,
  )
  const [mix, setMix] = useState(0)
  const mixRef = useRef(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function engine(): SoundEngine {
    if (!engineRef.current) {
      const created = createSoundEngine()
      created.setUserGainDb(userGainDb)
      engineRef.current = created
    }
    return engineRef.current
  }

  function updateHeadphone(next: HeadphoneTestState) {
    headphoneRef.current = next
    setHeadphone(next)
  }

  // Dispose on unmount. The engine itself is created lazily, on first gesture.
  useEffect(() => {
    return () => {
      playerRef.current?.stop(0.05)
      playerRef.current = null
      const current = engineRef.current
      engineRef.current = null
      void current?.dispose()
    }
  }, [])

  const applySnapshot = useCallback((snapshot: SessionSnapshot) => {
    setSession(snapshot)
    if (snapshot.state === handledState.current) return
    handledState.current = snapshot.state
    const current = engineRef.current
    if (snapshot.state === 'fading') {
      current?.stop(Math.max(1, snapshot.remainingSeconds))
      setPlaying(false)
      setNotice(snapshot.hardStopApplied ? 'Sixty minutes reached. Fading out.' : 'Session ending. Fading out.')
    } else if (snapshot.state === 'ended') {
      current?.stop()
      playerRef.current?.stop(0.3)
      playerRef.current = null
      setPlaying(false)
      setNotice(
        snapshot.hardStopApplied
          ? 'Sessions stop at 60 minutes. Take a break before the next one.'
          : 'Session complete.',
      )
    }
  }, [])

  // Polled, not scheduled: a backgrounded tab cannot skip the fade or the stop.
  useEffect(() => {
    const route = planAtMount?.route
    const timer = setInterval(() => {
      const snapshot = clock.snapshot()
      applySnapshot(snapshot)
      if (!route || snapshot.state === 'idle') return
      const pos = positionAt(route, snapshot.elapsedSeconds)
      const target = toneForPoint(pos.point)
      setPosition(pos)
      setTargetTone(target)
      // Pads cross-fade along the same eased glide the route uses.
      const k = ease(pos.glide, route.gentle)
      mixRef.current = k
      setMix(k)
      const scapes = scapesRef.current
      if (scapes) {
        setScape(playerRef.current ? playerRef.current.update(k) : blendScape(scapes.a, scapes.b, k))
      }
      // Automatic writes go through the slew limiter, playing or paused, so a
      // resumed trip continues from where the route has moved to.
      const current = engineRef.current
      if (current) {
        const step = current.setAutoTone(target)
        setToneState({ carrierHz: step.carrierHz, beatHz: step.beatHz })
      }
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [applySnapshot, clock, planAtMount])

  // AS-7: hidden → fade ≤ 300 ms and suspend. Coming back never resumes sound.
  useEffect(() => {
    function onVisibility() {
      if (document.visibilityState !== 'hidden') return
      const current = engineRef.current
      if (current?.playing) {
        current.suspend()
        setPlaying(false)
        setNotice('Paused while the app was in the background. Tap play to continue.')
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  async function playRound(state: HeadphoneTestState) {
    if (state.status !== 'playing') return
    try {
      await engine().playTestTone(state.ear)
      updateHeadphone(toneFinished(headphoneRef.current))
    } catch (cause) {
      updateHeadphone({ status: 'idle' })
      setError(cause instanceof Error ? cause.message : 'Could not play the test tone.')
    }
  }

  async function runHeadphoneTest() {
    if (headphoneRef.current.status === 'playing') return
    setError(null)
    if (engineRef.current?.playing) {
      engineRef.current.stop()
      setPlaying(false)
    }
    engine().setHeadphonesVerified(false)
    setListenMode(null)
    const first = startTest(makePlan())
    updateHeadphone(first)
    await playRound(first)
  }

  async function answerHeadphone(heard: Ear | 'unsure') {
    const current = headphoneRef.current
    const next = heard === 'unsure' ? cannotTell(current) : answerTest(current, heard)
    updateHeadphone(next)
    if (next.status === 'passed') {
      engine().setHeadphonesVerified(true)
      setListenMode('binaural')
    } else if (next.status === 'failed') {
      engine().setHeadphonesVerified(false)
    } else if (next.status === 'playing') {
      await playRound(next)
    }
  }

  function chooseMonaural() {
    engine().setHeadphonesVerified(false)
    setListenMode('monaural')
  }

  async function play() {
    if (!listenMode) {
      setError('Choose headphones or speaker first.')
      return
    }
    let snapshot = clock.snapshot()
    if (snapshot.state === 'fading') {
      setNotice('The session is fading out. Start a new one when it ends.')
      return
    }
    if (snapshot.state === 'ended') {
      clock.restart()
      handledState.current = 'running'
    } else if (snapshot.state === 'idle') {
      clock.start()
      handledState.current = 'running'
    }
    snapshot = clock.snapshot()
    setSession(snapshot)
    setError(null)
    setNotice(null)
    try {
      await engine().start(listenMode, tone)
      setPlaying(true)
      startScapes(listenMode)
    } catch (cause) {
      setPlaying(false)
      setError(cause instanceof Error ? cause.message : 'Could not start the sound.')
    }
  }

  function startScapes(mode: PlaybackMode) {
    const scapes = scapesRef.current
    const out = engineRef.current?.layerOutput()
    if (!scapes || !out || playerRef.current) return
    playerRef.current = createScapePlayer(out.context, out.node, scapes, {
      seed: planAtMount?.seed ?? 1,
      speaker: mode === 'monaural',
      onNote: (e) => {
        for (const listener of noteListeners.current) listener(e)
      },
    })
    setScape(playerRef.current.update(mixRef.current))
  }

  function setScapes(a: Scape, b: Scape) {
    scapesRef.current = { a, b }
    playerRef.current?.setScapes(a, b)
    setScape(blendScape(a, b, mixRef.current))
  }

  // Stable identity: the canvas subscribes once per trip.
  const subscribeNotes = useCallback((listener: (e: NoteEvent) => void) => {
    const listeners = noteListeners.current
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }, [])

  function pause() {
    engineRef.current?.stop()
    setPlaying(false)
  }

  function toggleMute() {
    const next = !muted
    setMuted(next)
    engine().setMuted(next)
  }

  function setUserGain(db: number) {
    setUserGainDb(db)
    engineRef.current?.setUserGainDb(db)
  }

  function setTone(next: Tone) {
    setToneState(next)
    engineRef.current?.setTone(next)
  }

  function endSession() {
    clock.endNow()
    applySnapshot(clock.snapshot())
  }

  return {
    playing,
    listenMode,
    headphone,
    muted,
    userGainDb,
    tone,
    session,
    position,
    targetTone,
    scape,
    mix,
    setScapes,
    subscribeNotes,
    notice,
    error,
    runHeadphoneTest,
    answerHeadphone,
    chooseMonaural,
    play,
    pause,
    toggleMute,
    setUserGain,
    setTone,
    endSession,
  }
}
