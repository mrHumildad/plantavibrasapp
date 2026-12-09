import { useEffect, useRef } from 'react'
import type { Quadrant } from '../checkin/scoring'
import { forestRadius, forestSpot, type ForestPlant } from '../forest/forest'
import { createForestScene, type ForestScenePlant } from '../trip/forestScene'
import { formAtAge, sizeAt, spacingFor } from '../forest/growth'

interface ForestCanvasProps {
  plants: ForestPlant[]
  /** A tap on a plant (its index in `plants`), or null on empty ground. */
  onPick: (index: number | null) => void
  /** WebGL unavailable: the caller shows a message instead. */
  onUnavailable: () => void
  /** Play the entrance: the newest plant rises and glows, the others grow to their new age. */
  entrance: boolean
}

/** Average distance between neighbouring plants (a forest plant is about 1 tall). */
const SPACING = 1.1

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

/** Full-bleed 3D forest: every trip's plant on one ground, in one WebGL canvas. */
export function ForestCanvas({ plants, onPick, onUnavailable, entrance }: ForestCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // The latest callbacks, without rebuilding the forest when they change.
  const pickRef = useRef(onPick)
  const unavailableRef = useRef(onUnavailable)
  useEffect(() => {
    pickRef.current = onPick
    unavailableRef.current = onUnavailable
  })

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ink = token('--ink', '#f0f4ed')
    // The wood grows with every trip (growth.ts): size and branch levels from each plant's age.
    const sizes = plants.map((p) => sizeAt(p.age))
    const spacing = spacingFor(SPACING, sizes)
    const last = plants.length - 1
    const drawn: ForestScenePlant[] = plants.map((p, i) => {
      const spot = forestSpot(i, spacing)
      const anim: ForestScenePlant['anim'] = !entrance
        ? undefined
        : i === last
          ? { kind: 'new' }
          : { kind: 'grow', scale0: sizeAt(p.prevAge) / sizes[i], prevForm: formAtAge(p.form, p.prevAge) }
      return {
        anim,
        form: formAtAge(p.form, p.age),
        seed: p.seed,
        branching: p.look.branching,
        open: p.look.open,
        bloom: p.look.bloom,
        leafSize: p.look.leafSize,
        scale: p.scale * sizes[i],
        leafiness: p.leafiness,
        x: spot.x,
        z: spot.z,
        from: token(TOKEN[p.from], '#50808e'),
        to: token(p.palette[0], token(TOKEN[p.to], '#b8fe1e')),
        to2: token(p.palette[1], ink),
        ink,
        stars: p.stars,
      }
    })
    let forest
    try {
      forest = createForestScene(canvas, {
        plants: drawn,
        radius: forestRadius(plants.length, spacing),
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        onPick: (i) => pickRef.current(i),
      })
    } catch {
      unavailableRef.current()
      return
    }
    const ro = new ResizeObserver(() => forest.resize())
    ro.observe(canvas)
    return () => {
      ro.disconnect()
      forest.dispose()
    }
  }, [plants, entrance])

  return <canvas ref={canvasRef} className="forest-canvas" aria-hidden="true" />
}
