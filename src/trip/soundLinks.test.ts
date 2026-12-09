/**
 * Sound → picture, end to end: every garden value follows its sound, the
 * garden scene reads every value it is given, notes reach every kind of
 * plant, and what a trip records reaches its plant in My forest.
 */
import { describe, expect, it } from 'vitest'
import gardenSrc from './gardenScene.ts?raw'
import forestSrc from './forestScene.ts?raw'
import gardenCanvasSrc from '../components/GardenCanvas.tsx?raw'
import tunnelCanvasSrc from '../components/TunnelCanvas.tsx?raw'
import tripCanvasSrc from '../components/TripCanvas.tsx?raw'
import listenSrc from '../screens/ListenScreen.tsx?raw'
import { scapeFromPoint, type Scape } from '../scape/scape'
import { PICTURE } from '../wiring/picture'
import { treeLookFrom } from '../forest/trees'
import { LANDSCAPE_PRESETS } from '../scape/personalize'
import { allowed, ARCHETYPES, bloomAt, growPlan, leafBranch, TREE_TYPES, type GardenForm } from './garden'
import { visualFromScape } from './visualMap'
import { leafiness, plannedShape, playedScale } from './tripShape'

const feeds = { tension: 0, rain: 0.3, wind: 0.3, daylight: 0.5 }
const base = scapeFromPoint({ valence: 0, arousal: 0 }, feeds)
const SOURCES: Record<string, string> = {
  './gardenScene.ts': gardenSrc,
  './forestScene.ts': forestSrc,
  '../components/GardenCanvas.tsx': gardenCanvasSrc,
  '../components/TunnelCanvas.tsx': tunnelCanvasSrc,
  '../components/TripCanvas.tsx': tripCanvasSrc,
  '../screens/ListenScreen.tsx': listenSrc,
}
const src = (path: string) => SOURCES[path]

function withSound(s: Scape, from: string, x: number): Scape {
  const [group, key] = from.split('.') as ['pad' | 'rain', string]
  return { ...s, [group]: { ...s[group], [key]: x } }
}

const GARDEN_KEYS = Object.keys(PICTURE).filter((k) => k.startsWith('garden') || k === 'starAlpha') as (keyof typeof PICTURE)[]

describe('sound → garden values', () => {
  it('every garden value moves with the sound its first line reads', () => {
    expect(GARDEN_KEYS.length).toBeGreaterThanOrEqual(17)
    for (const key of GARDEN_KEYS) {
      const line = PICTURE[key]![0]
      if (!line.set || line.set.length < 2) continue
      const lo = line.set[0][0] as number
      const hi = line.set[line.set.length - 1][0] as number
      const a = visualFromScape(withSound(base, line.from, lo))[key]
      const b = visualFromScape(withSound(base, line.from, hi))[key]
      expect(a, `${key} ← ${line.from}`).not.toBeCloseTo(b, 4)
    }
  })

  it('every value the screen passes on is read by the garden scene', () => {
    const scene = src('./gardenScene.ts')
    for (const key of GARDEN_KEYS) {
      expect(scene, `${key} set`).toMatch(new RegExp(`${key}: [^\\n]*v\\.${key}\\b`))
      expect(scene.split(`look.${key}`).length - 1, `${key} used`).toBeGreaterThanOrEqual(1)
    }
  })

  it('each trip view follows the live sound, the notes and the session clock', () => {
    for (const file of ['../components/GardenCanvas.tsx', '../components/TunnelCanvas.tsx', '../components/TripCanvas.tsx']) {
      const c = src(file)
      expect(c, file).toMatch(/setParams\(visualFromScape\(scape\)/)
      expect(c, file).toMatch(/subscribeNotes\(\(e\) => \w+\.note\(e\)\)/)
    }
    expect(src('../components/GardenCanvas.tsx')).toMatch(/setProgress\(progress\)/)
    const listen = src('../screens/ListenScreen.tsx')
    expect(listen.match(/subscribeNotes=\{core\.subscribeNotes\}/g)?.length).toBe(3)
    expect(listen).toMatch(/breathNow=\{core\.breathNow\}/)
    // The recorded trip: share played and notes a minute.
    expect(listen).toMatch(/onSessionEnd\?\.\(last \? visualFromScape\(last\) : null/)
    expect(listen).toMatch(/notesPerMin:/)
  })
})

describe('every kind of plant reads the sound', () => {
  const forms: GardenForm[] = ARCHETYPES.map((kind) => ({ ...LANDSCAPE_PRESETS.forest.garden, depth: 4, kind }))
  forms.push({ ...LANDSCAPE_PRESETS.desert.garden, depth: 4, kind: 'cactus' })

  it('more branching shows more branches; notes always find a branch for their leaf', () => {
    for (const form of forms) {
      const plan = growPlan(form, 42)
      const shown = (br: number) => plan.filter((b) => allowed(b, br)).length
      expect(shown(1), form.kind).toBeGreaterThanOrEqual(shown(0.2))
      expect(shown(0)).toBeGreaterThan(0)
      const heights = plan.filter((b) => allowed(b, 0.2)).map((b) => ({ id: b.id, height: b.depth / 4 }))
      for (const h of [0, 0.5, 1]) expect(leafBranch(heights, h), `${form.kind} ${form.leaf}`).not.toBeNull()
    }
    // Some plant must actually gain branches from the sound.
    expect(forms.some((f) => {
      const plan = growPlan(f, 42)
      return plan.filter((b) => allowed(b, 1)).length > plan.filter((b) => allowed(b, 0.2)).length
    })).toBe(true)
  })

  it('a leafless desert plant still answers notes (spines), not silence', () => {
    const scene = src('./gardenScene.ts')
    expect(scene).not.toMatch(/form\.leaf === 'none' \|\| !allow/)
    expect(scene).toMatch(/form\.leaf === 'none'\) dummy\.scale/)
  })

  it('brighter sound opens flowers further', () => {
    expect(bloomAt(1, 1)).toBeGreaterThan(bloomAt(1, 0.4))
  })

  it('a tree keeps its trip: bloom and spread follow the bush, every branch shows', () => {
    expect(TREE_TYPES.length).toBeGreaterThanOrEqual(10)
    const dull = treeLookFrom({ open: 0.6, bloom: 0.4 })
    const bright = treeLookFrom({ open: 1.5, bloom: 1 })
    expect(bright.bloom).toBeGreaterThan(dull.bloom)
    expect(bright.open).toBeGreaterThan(dull.open)
    expect(dull.branching).toBe(1)
    const scene = src('./forestScene.ts')
    expect(scene).toMatch(/TREES\.leafCap : G\.leafCap\) \* p\.leafiness/)
    expect(scene).toMatch(/TREES\.leafScale \* Math\.sqrt\(p\.leafSize\)/)
  })
})

describe('what a trip records reaches My forest', () => {
  const mid = { valence: 0, arousal: 0 }
  it('busier music, more leaves; a trip played through stands taller', () => {
    expect(leafiness({ ...plannedShape(mid, mid, 20), notesPerMin: 20 })).toBeGreaterThan(leafiness({ ...plannedShape(mid, mid, 20), notesPerMin: 4 }))
    expect(playedScale({ ...plannedShape(mid, mid, 20), played: 1 })).toBeGreaterThan(playedScale({ ...plannedShape(mid, mid, 20), played: 0.2 }))
  })
})
