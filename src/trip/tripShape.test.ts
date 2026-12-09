import { describe, expect, it } from 'vitest'
import { LANDSCAPE_PRESETS } from '../scape/personalize'
import { leafiness, parseTripShape, plannedShape, playedScale, shapeForm } from './tripShape'

const form = LANDSCAPE_PRESETS.forest.garden
const calm = { valence: 0, arousal: -0.8 }
const lively = { valence: 0, arousal: 0.8 }
const mid = { valence: 0, arousal: 0 }

describe('the trip writes its plant', () => {
  it('towards energy: upright and spiky; towards calm: open and weeping', () => {
    const up = shapeForm(form, plannedShape(mid, lively, 20))
    const down = shapeForm(form, plannedShape(mid, calm, 20))
    expect(up.angle).toBeLessThan(down.angle)
    expect(up.curve).toBeLessThan(down.curve) // negative curve bends up, positive droops
    expect(up.lengthDecay).toBeLessThan(down.lengthDecay)
  })

  it('a long trip grows taller and deeper than a short one', () => {
    const short = shapeForm(form, plannedShape(mid, mid, 1))
    const long = shapeForm(form, plannedShape(mid, mid, 40))
    expect(long.trunk).toBeGreaterThan(short.trunk)
    expect(long.depth).toBeGreaterThan(short.depth)
  })

  it('towards pleasant: bushier; a slow breath sways more', () => {
    expect(shapeForm(form, plannedShape(mid, { valence: 1, arousal: 0 }, 20)).children).toBeGreaterThan(
      shapeForm(form, plannedShape(mid, { valence: -1, arousal: 0 }, 20)).children,
    )
    expect(shapeForm(form, plannedShape(mid, mid, 20, 5)).swayScale).toBeGreaterThan(shapeForm(form, plannedShape(mid, mid, 20, 18)).swayScale)
  })

  it('a stopped trip stands smaller; busier music, more leaves; older trips unchanged', () => {
    expect(playedScale({ ...plannedShape(mid, mid, 20), played: 0.3 })).toBeLessThan(playedScale({ ...plannedShape(mid, mid, 20), played: 1 }))
    expect(playedScale(undefined)).toBe(1)
    expect(leafiness({ ...plannedShape(mid, mid, 20), notesPerMin: 20 })).toBeGreaterThan(leafiness({ ...plannedShape(mid, mid, 20), notesPerMin: 4 }))
    expect(leafiness(undefined)).toBe(1)
  })

  it('reads a stored shape back, and refuses a broken one', () => {
    const s = { ...plannedShape(mid, lively, 20, 12), played: 0.5, notesPerMin: 9 }
    expect(parseTripShape(JSON.parse(JSON.stringify(s)))).toEqual(s)
    expect(parseTripShape({ moveV: 'x', moveA: 0, minutes: 20 })).toBeUndefined()
    expect(parseTripShape(null)).toBeUndefined()
  })
})
