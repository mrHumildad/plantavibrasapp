import { describe, expect, it } from 'vitest'
import { createTripPlan, ease, positionAt } from './tripPlan'

const start = { valence: -0.25, arousal: 0.375 }
const destination = { valence: 0.5, arousal: -0.5 }

describe('createTripPlan', () => {
  it('splits 20 / 60 / 20 at neutral or high control', () => {
    const plan = createTripPlan({ start, destination, minutes: 20, control: 0.5 })
    expect(plan.durationSeconds).toBe(1200)
    expect(plan.meetSeconds).toBeCloseTo(240)
    expect(plan.glideSeconds).toBeCloseTo(720)
    expect(plan.arriveSeconds).toBeCloseTo(240)
    expect(plan.gentle).toBe(false)
  })

  it('gives low control a longer meet and a gentler curve', () => {
    const plan = createTripPlan({ start, destination, minutes: 10, control: -1 })
    expect(plan.meetSeconds).toBeCloseTo(180) // 30 %
    expect(plan.glideSeconds).toBeCloseTo(300) // 50 %
    expect(plan.arriveSeconds).toBeCloseTo(120)
    expect(plan.gentle).toBe(true)
  })

  it('supports a 1-minute trip', () => {
    const plan = createTripPlan({ start, destination, minutes: 1, control: 0 })
    expect(plan.meetSeconds + plan.glideSeconds + plan.arriveSeconds).toBeCloseTo(60)
  })
})

describe('positionAt', () => {
  const plan = createTripPlan({ start, destination, minutes: 10, control: 0 })

  it('holds the start during the meet', () => {
    const p = positionAt(plan, 60)
    expect(p.phase).toBe('meet')
    expect(p.point).toEqual(start)
  })

  it('is halfway at the middle of the glide', () => {
    const p = positionAt(plan, plan.meetSeconds + plan.glideSeconds / 2)
    expect(p.phase).toBe('glide')
    expect(p.point.valence).toBeCloseTo((start.valence + destination.valence) / 2)
    expect(p.point.arousal).toBeCloseTo((start.arousal + destination.arousal) / 2)
  })

  it('holds the destination during the arrive and after the end', () => {
    expect(positionAt(plan, 590).phase).toBe('arrive')
    expect(positionAt(plan, 590).point).toEqual(destination)
    expect(positionAt(plan, 99999).progress).toBe(1)
  })

  it('moves monotonically toward the destination', () => {
    let last = start.valence
    for (let s = 0; s <= plan.durationSeconds; s += 5) {
      const v = positionAt(plan, s).point.valence
      expect(v).toBeGreaterThanOrEqual(last - 1e-12)
      last = v
    }
  })
})

describe('ease', () => {
  it('starts at 0, ends at 1 and is symmetric', () => {
    for (const gentle of [false, true]) {
      expect(ease(0, gentle)).toBe(0)
      expect(ease(1, gentle)).toBe(1)
      expect(ease(0.5, gentle)).toBeCloseTo(0.5)
    }
  })
})
