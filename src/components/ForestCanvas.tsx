import { useEffect, useRef } from 'react'
import type { Quadrant } from '../checkin/scoring'
import type { ForestPlant } from '../forest/forest'
import { createForestScene, type ForestScenePlant } from '../trip/forestScene'
import type { ForestAir } from '../trip/mist'
import { forestLayout, formAtAge } from '../forest/growth'
import { bushSizeAt, groundSizeAt, isTreeAt, treeFate, treeForm, treeLookFrom, treeSizeAt } from '../forest/trees'

interface ForestCanvasProps {
  plants: ForestPlant[]
  /** The mist, from the newest trip's sound (null: none). */
  air: ForestAir | null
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
export function ForestCanvas({ plants, air, onPick, onUnavailable, entrance }: ForestCanvasProps) {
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
    const last = plants.length - 1
    // Some plants become trees with age (trees.ts): the bush stops growing and stays as undergrowth.
    const fates = plants.map((p) => treeFate(p.seed, p.form.kind, p.destination))
    const layout = forestLayout(plants.map((p, i) => groundSizeAt(fates[i], p.age)), SPACING)
    const bushSizes = plants.map((p, i) => bushSizeAt(fates[i], p.age))
    // Under a tree the bush stops at the age it turned (no new levels either).
    const bushAge = (i: number, age: number) => Math.min(age, fates[i]?.at ?? Infinity)
    const drawn: ForestScenePlant[] = plants.map((p, i) => {
      const spot = layout.spots[i]
      const anim: ForestScenePlant['anim'] = !entrance
        ? undefined
        : i === last
          ? { kind: 'new' }
          : { kind: 'grow', scale0: bushSizeAt(fates[i], p.prevAge) / bushSizes[i], prevForm: formAtAge(p.form, bushAge(i, p.prevAge)) }
      return {
        anim,
        form: formAtAge(p.form, bushAge(i, p.age)),
        seed: p.seed,
        branching: p.look.branching,
        open: p.look.open,
        bloom: p.look.bloom,
        leafSize: p.look.leafSize,
        scale: p.scale * bushSizes[i],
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
    plants.forEach((p, i) => {
      const fate = fates[i]
      if (!fate || !isTreeAt(fate, p.age)) return
      const size = treeSizeAt(fate, p.age)
      const was = isTreeAt(fate, p.prevAge) && i !== last
      const form = treeForm(fate.type, p.form)
      drawn.push({
        ...drawn[i],
        form,
        tree: fate.type,
        accent: token('--tense', '#e0566a'),
        pick: i,
        seed: (p.seed ^ 0x7ee) >>> 0,
        // Every branch shows; flowers, spread, leaf size and count follow the plant's music.
        ...treeLookFrom(drawn[i]),
        scale: p.scale * size,
        anim: !entrance ? undefined : was ? { kind: 'grow', scale0: treeSizeAt(fate, p.prevAge) / size, prevForm: form } : { kind: 'rise' },
      })
    })
    let forest
    try {
      forest = createForestScene(canvas, {
        plants: drawn,
        radius: layout.radius,
        air,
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
  }, [plants, air, entrance])

  return <canvas ref={canvasRef} className="forest-canvas" aria-hidden="true" />
}
