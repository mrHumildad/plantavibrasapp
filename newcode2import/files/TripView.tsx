import { useEffect, useMemo, useRef, useState } from 'react'
import {
  TripScene,
  bandForBeat,
  quadrantFor,
  toneForPoint,
  type TripPoint,
  type TripTelemetry,
} from './trip/tripScene'
import './TripView.css'

interface TripViewProps {
  /** The point the person placed on the grid. */
  pick: TripPoint
  /** The point estimated from the voice. */
  voice: TripPoint
  onClose: () => void
}

export default function TripView({ pick, voice, onClose }: TripViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const sceneRef = useRef<TripScene | null>(null)
  const reduced = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const [playing, setPlaying] = useState(!reduced)
  const [reversed, setReversed] = useState(false)
  const [tele, setTele] = useState<TripTelemetry | null>(null)

  const from = reversed ? { point: voice, label: 'Voice' } : { point: pick, label: 'You' }
  const to = reversed ? { point: pick, label: 'You' } : { point: voice, label: 'Voice' }

  // Create and destroy the 3D scene with the component.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const scene = new TripScene(canvas, { reducedMotion: reduced, onTelemetry: setTele })
    sceneRef.current = scene
    scene.setPlaying(!reduced)
    const ro = new ResizeObserver(() => scene.resize())
    ro.observe(canvas)
    closeRef.current?.focus()
    return () => {
      ro.disconnect()
      scene.dispose()
      sceneRef.current = null
    }
  }, [reduced])

  // Push the two points into the scene whenever they change.
  useEffect(() => {
    sceneRef.current?.setPoints(from, to)
    // from/to are rebuilt each render; their values are the real dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick.valence, pick.arousal, voice.valence, voice.arousal, reversed])

  useEffect(() => {
    sceneRef.current?.setPlaying(playing)
  }, [playing])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const a = toneForPoint(from.point)
  const b = toneForPoint(to.point)

  return (
    <div className="trip" role="dialog" aria-modal="true" aria-label="Trip from your pick to your voice">
      <canvas ref={canvasRef} className="trip__canvas" aria-hidden="true" />
      <div className="trip__fx" aria-hidden="true" />

      <p className="trip__sr">
        Trip from {from.label}, {quadrantFor(from.point)}, {a.carrierHz} hertz carrier and {a.beatHz} hertz beat, to{' '}
        {to.label}, {quadrantFor(to.point)}, {b.carrierHz} hertz carrier and {b.beatHz} hertz beat.
      </p>

      <header className="trip__top">
        <div>
          <h2 className="trip__title">The trip</h2>
          <p className="trip__sub">
            {from.label} to {to.label}
          </p>
        </div>
        <div className="trip__read">
          <span className="trip__c">
            <b>{tele?.carrierHz ?? a.carrierHz}</b> Hz carrier
          </span>
          <span className="trip__a">
            <b>{(tele?.beatHz ?? a.beatHz).toFixed(1)}</b> Hz beat
          </span>
          <span>
            {tele?.band ?? bandForBeat(a.beatHz)} band, gap {tele?.gapPct ?? 0}%
          </span>
        </div>
        <button ref={closeRef} type="button" className="trip__btn" onClick={onClose}>
          Close
        </button>
      </header>

      <footer className="trip__bottom">
        <div className="trip__panel">
          <button type="button" className="trip__btn" onClick={() => setPlaying((p) => !p)}>
            {playing ? 'Pause' : 'Play'}
          </button>
          <input
            type="range"
            min={0}
            max={1000}
            value={Math.round((tele?.progress ?? 0) * 1000)}
            onChange={(e) => sceneRef.current?.setProgress(Number(e.target.value) / 1000)}
            aria-label="Trip progress"
          />
          <button type="button" className="trip__btn" onClick={() => setReversed((r) => !r)}>
            Reverse
          </button>
        </div>
        <p className="trip__hint">Drag to look around</p>
      </footer>
    </div>
  )
}
