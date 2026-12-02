import { useEffect, useRef } from 'react'
import type { NoteEvent } from '../audio/layers/padLayer'
import type { Quadrant } from '../checkin/scoring'
import type { Scape } from '../scape/scape'
import { createTripVisuals, type TripVisuals } from '../trip/tripVisuals'
import { visualFromScape } from '../trip/visualMap'

interface TripCanvasProps {
  scape: Scape | null
  mix: number
  from: Quadrant
  to: Quadrant
  playing: boolean
  seed: number
  subscribeNotes: (listener: (e: NoteEvent) => void) => () => void
}

/** Quadrant → design-system colour token (marks, not fields). */
const TOKEN: Record<Quadrant, string> = {
  calm: '--teal',
  excited: '--lime',
  tense: '--tense',
  fatigued: '--lavender',
}

function token(name: string, fallback: string) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback
}

/** Full-bleed canvas behind the trip screen, driven by the sound. */
export function TripCanvas({ scape, mix, from, to, playing, seed, subscribeNotes }: TripCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const visualsRef = useRef<TripVisuals | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const visuals = createTripVisuals(canvas, { reducedMotion: reduced, seed })
    visualsRef.current = visuals
    const ro = new ResizeObserver(() => visuals.resize())
    ro.observe(canvas)
    const unsubscribe = subscribeNotes((e) => visuals.note(e))
    return () => {
      unsubscribe()
      ro.disconnect()
      visuals.dispose()
      visualsRef.current = null
    }
  }, [seed, subscribeNotes])

  // Colours follow the theme (Night / Day) and the two quadrants.
  useEffect(() => {
    visualsRef.current?.setColors(
      token(TOKEN[from], '#50808e'),
      token(TOKEN[to], '#b8fe1e'),
      token('--ink', '#f0f4ed'),
    )
  })

  useEffect(() => {
    if (scape) visualsRef.current?.setParams(visualFromScape(scape), mix)
  }, [scape, mix])

  useEffect(() => {
    visualsRef.current?.setPlaying(playing)
  }, [playing])

  return <canvas ref={canvasRef} className="trip-canvas" aria-hidden="true" />
}
