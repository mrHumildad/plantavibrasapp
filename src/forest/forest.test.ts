import { describe, expect, it } from 'vitest'
import { scoreCheckIn, type CheckInAnswers } from '../checkin/scoring'
import { addCheckIn, addTrip, HISTORY_KEY, loadHistory, parsePlant, type HistoryEntry } from '../history/history'
import { makeMockHistory } from '../history/mockHistory'
import { VISUALS } from '../wiring/visuals'
import { forestAir, forestPlants, forestRadius, forestSpot } from './forest'

function memoryStore() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}

const answers: CheckInAnswers = {
  weather: 'storm',
  tight: ['jaw'],
  sleepHours: 6,
  openLoops: 3,
  destination: 'calm',
  landscape: 'forest',
  minutes: 10,
  noise: 'murmur',
}

const plant = { seed: 42, branching: 0.6, open: 1.1, bloom: 0.8, leafSize: 1.2 }

describe('trip plant storage', () => {
  it('keeps the plant a trip grew, and reads it back', () => {
    const store = memoryStore()
    let h = addCheckIn([], scoreCheckIn(answers, new Date('2026-12-01T10:00:00.000Z')), store)
    h = addTrip(h, h[0].id, new Date('2026-12-01T10:12:00.000Z'), store, undefined, plant)
    expect(loadHistory(store)[0].trips[0].plant).toEqual(plant)
  })

  it('reads older trips without a plant, and drops a malformed one without losing the trip', () => {
    const store = memoryStore()
    const entry = { id: '2026-12-01T10:00:00.000Z', answers, trips: [{ at: '2026-12-01T10:12:00.000Z' }, { at: '2026-12-01T11:00:00.000Z', plant: { seed: 'x' } }] }
    store.setItem(HISTORY_KEY, JSON.stringify({ version: 2, entries: [entry] }))
    const trips = loadHistory(store)[0].trips
    expect(trips).toHaveLength(2)
    expect(trips.every((t) => t.plant === undefined)).toBe(true)
  })

  it('rejects out-of-range plant values', () => {
    expect(parsePlant({ ...plant, branching: 2 })).toBeNull()
    expect(parsePlant({ ...plant, seed: 1.5 })).toBeNull()
    expect(parsePlant(plant)).toEqual(plant)
  })
})

describe('forest', () => {
  const entry = (trips: HistoryEntry['trips']): HistoryEntry => ({ id: '2026-12-01T10:00:00.000Z', answers, trips })

  it('grows one plant per trip and none for a check-in without trips', () => {
    expect(forestPlants([entry([])], null)).toEqual([])
    const plants = forestPlants([entry([{ at: '2026-12-01T10:12:00.000Z' }, { at: '2026-12-01T11:00:00.000Z', plant }])], null)
    expect(plants).toHaveLength(2)
    expect(plants.map((p) => p.rebuilt)).toEqual([true, false])
    expect(plants[1].seed).toBe(42)
    expect(plants[1].look).toEqual({ branching: 0.6, open: 1.1, bloom: 0.8, leafSize: 1.2 })
  })

  it('rebuilds an old trip the same way every time, with values in their safe ranges', () => {
    const a = forestPlants([entry([{ at: '2026-12-01T10:12:00.000Z' }])], null)[0]
    const b = forestPlants([entry([{ at: '2026-12-01T10:12:00.000Z' }])], null)[0]
    expect(a).toEqual(b)
    const within = (v: number, k: keyof typeof VISUALS) => v >= VISUALS[k].min - 1e-9 && v <= VISUALS[k].max + 1e-9
    expect(within(a.look.branching, 'gardenBranching')).toBe(true)
    expect(within(a.look.open, 'gardenOpen')).toBe(true)
    expect(within(a.look.bloom, 'gardenBloom')).toBe(true)
    expect(within(a.look.leafSize, 'gardenLeafSize')).toBe(true)
  })

  it('takes its mist from the newest trip, in the safe ranges', () => {
    expect(forestAir([entry([])], null)).toBeNull()
    const older = entry([{ at: '2026-12-01T10:12:00.000Z' }])
    const newer: HistoryEntry = { id: '2026-12-02T10:00:00.000Z', answers: { ...answers, destination: 'sleep' }, trips: [{ at: '2026-12-02T10:12:00.000Z' }] }
    const air = forestAir([older, newer], null)!
    expect(forestAir([newer, older], null)).toEqual(air)
    expect(forestAir([newer], null)).toEqual(air)
    for (const [k, v] of Object.entries(air)) {
      const { min, max } = VISUALS[k as keyof typeof VISUALS]
      expect(v, k).toBeGreaterThanOrEqual(min)
      expect(v, k).toBeLessThanOrEqual(max)
    }
  })

  it('makes a forest from Mock 50, oldest first', () => {
    const plants = forestPlants(makeMockHistory(50, new Date('2026-12-07T12:00:00.000Z')), null)
    expect(plants.length).toBeGreaterThan(30)
    const times = plants.map((p) => p.at)
    expect([...times].sort()).toEqual(times)
    expect(new Set(plants.map((p) => p.id)).size).toBe(plants.length)
  })

  it('stands the plants on a stable spiral, apart from each other, inside the radius', () => {
    const spacing = 1
    const spots = Array.from({ length: 60 }, (_, i) => forestSpot(i, spacing))
    expect(forestSpot(7, spacing)).toEqual(spots[7])
    for (let i = 0; i < spots.length; i++) {
      expect(Math.hypot(spots[i].x, spots[i].z)).toBeLessThanOrEqual(forestRadius(spots.length, spacing))
      for (let j = 0; j < i; j++) expect(Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z)).toBeGreaterThan(0.5 * spacing)
    }
  })
})

describe('forest seeds', () => {
  it('never grows two plants from the same seed, even for one person with a plants count', () => {
    const entries = makeMockHistory(50)
    for (const profile of [null, { plants: 3 }]) {
      const plants = forestPlants(entries, profile)
      expect(new Set(plants.map((p) => p.seed)).size).toBe(plants.length)
    }
  })
})

describe('forest: the trip writes its plant', () => {
  it('a stored trip shape changes the plant and its size', () => {
    const [entry] = makeMockHistory(1)
    const with1 = addTrip([{ ...entry, trips: [] }], entry.id, new Date('2026-12-09T10:00:00Z'), undefined, undefined, {
      seed: 5, branching: 0.8, open: 1, bloom: 0.6, leafSize: 1,
      shape: { moveV: 0, moveA: 1.2, minutes: 40, played: 0.4, notesPerMin: 18 },
    })
    const with2 = addTrip([{ ...entry, trips: [] }], entry.id, new Date('2026-12-09T10:00:00Z'), undefined, undefined, {
      seed: 5, branching: 0.8, open: 1, bloom: 0.6, leafSize: 1,
      shape: { moveV: 0, moveA: -1.2, minutes: 5, played: 1, notesPerMin: 4 },
    })
    const [a] = forestPlants(with1, null)
    const [b] = forestPlants(with2, null)
    expect(a.form.angle).toBeLessThan(b.form.angle)
    expect(a.scale).toBeLessThan(b.scale)
    expect(a.leafiness).toBeGreaterThan(b.leafiness)
    expect(parsePlant(with1[0].trips[0].plant)?.shape?.played).toBe(0.4)
  })
})
