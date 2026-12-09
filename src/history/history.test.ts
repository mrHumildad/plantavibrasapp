import { describe, expect, it } from 'vitest'
import { scoreCheckIn, type CheckInAnswers } from '../checkin/scoring'
import { tripEfficiency } from '../checkin/recheck'
import {
  addCheckIn,
  addTrip,
  clearHistory,
  deleteEntry,
  HISTORY_KEY,
  HISTORY_MAX_ENTRIES,
  loadHistory,
  moodChanges,
  resultOf,
  setLastTripAfter,
} from './history'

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
  tight: ['jaw', 'chest', 'head'],
  sleepHours: 5,
  openLoops: 7,
  destination: 'sleep',
  landscape: 'sea',
  minutes: 10,
  noise: 'murmur',
  breaths30s: 8,
}

const at = (iso: string) => scoreCheckIn(answers, new Date(iso))

describe('history', () => {
  it('starts empty', () => {
    expect(loadHistory(memoryStore())).toEqual([])
  })

  it('keeps check-ins newest first and re-scores them', () => {
    const store = memoryStore()
    let h = addCheckIn([], at('2026-12-01T10:00:00.000Z'), store)
    h = addCheckIn(h, scoreCheckIn({ ...answers, destination: 'calm' }, new Date('2026-12-02T10:00:00.000Z')), store)
    const loaded = loadHistory(store)
    expect(loaded).toEqual(h)
    expect(loaded.map((e) => e.answers.destination)).toEqual(['calm', 'sleep'])
    expect(resultOf(loaded[1])).toEqual(at('2026-12-01T10:00:00.000Z'))
  })

  it('keeps the tapped breath rate', () => {
    const store = memoryStore()
    addCheckIn([], scoreCheckIn({ ...answers, breathTapBpm: 11.4 }, new Date('2026-12-01T10:00:00.000Z')), store)
    expect(loadHistory(store)[0].answers.breathTapBpm).toBe(11.4)
  })

  it('drops the recurring-dream text that check-ins saved briefly on 4 Dec 2026', () => {
    const store = memoryStore()
    const r = scoreCheckIn({ ...answers, dreamsWeek: 3 }, new Date('2026-12-01T10:00:00.000Z'))
    addCheckIn([], { ...r, answers: { ...r.answers, recurringDream: 'flying' } as typeof r.answers }, store)
    const loaded = loadHistory(store)[0].answers
    expect(loaded.dreamsWeek).toBe(3)
    expect(loaded).not.toHaveProperty('recurringDream')
  })

  it('still loads check-ins saved with the old listening answer, and drops it', () => {
    const store = memoryStore()
    const r = scoreCheckIn(answers, new Date('2026-12-01T10:00:00.000Z'))
    addCheckIn([], { ...r, answers: { ...r.answers, listening: 'chest' } as typeof r.answers }, store)
    const loaded = loadHistory(store)
    expect(loaded).toHaveLength(1)
    expect(loaded[0].answers).not.toHaveProperty('listening')
  })

  it('records trips and the re-check on the latest trip only', () => {
    const store = memoryStore()
    const id = '2026-12-01T10:00:00.000Z'
    let h = addCheckIn([], at(id), store)
    h = addTrip(h, id, new Date('2026-12-01T10:20:00.000Z'), store)
    h = addTrip(h, id, new Date('2026-12-02T09:00:00.000Z'), store)
    h = setLastTripAfter(h, id, { valence: 0.5, arousal: -0.5 }, store)
    const [entry] = loadHistory(store)
    expect(entry.trips).toEqual([
      { at: '2026-12-01T10:20:00.000Z' },
      { at: '2026-12-02T09:00:00.000Z', after: { valence: 0.5, arousal: -0.5 } },
    ])
    const r = resultOf(entry)
    expect(moodChanges(h)).toEqual([
      {
        at: '2026-12-02T09:00:00.000Z',
        start: r.start,
        goal: r.destination.point,
        after: { valence: 0.5, arousal: -0.5 },
        efficiency: tripEfficiency(r.start, r.destination.point, { valence: 0.5, arousal: -0.5 }),
      },
    ])
  })

  it('keeps a trip\'s own start and goal picked on the map, and scores it from them', () => {
    const store = memoryStore()
    const id = '2026-12-01T10:00:00.000Z'
    const route = { start: { valence: -0.6, arousal: 0.4 }, goal: { valence: 0.4, arousal: -0.7 } }
    let h = addCheckIn([], at(id), store)
    h = addTrip(h, id, new Date('2026-12-02T09:00:00.000Z'), store, route)
    h = setLastTripAfter(h, id, { valence: 0.1, arousal: -0.2 }, store)
    const [entry] = loadHistory(store)
    expect(entry.trips[0]).toEqual({ at: '2026-12-02T09:00:00.000Z', after: { valence: 0.1, arousal: -0.2 }, ...route })
    const [change] = moodChanges(loadHistory(store))
    expect(change.start).toEqual(route.start)
    expect(change.goal).toEqual(route.goal)
    expect(change.efficiency).toEqual(tripEfficiency(route.start, route.goal, { valence: 0.1, arousal: -0.2 }))
  })

  it('ignores a re-check with no trip', () => {
    const id = '2026-12-01T10:00:00.000Z'
    const h = setLastTripAfter(addCheckIn([], at(id), memoryStore()), id, { valence: 0, arousal: 0 }, memoryStore())
    expect(h[0].trips).toEqual([])
  })

  it('deletes one entry or everything', () => {
    const store = memoryStore()
    let h = addCheckIn([], at('2026-12-01T10:00:00.000Z'), store)
    h = addCheckIn(h, at('2026-12-02T10:00:00.000Z'), store)
    h = deleteEntry(h, '2026-12-01T10:00:00.000Z', store)
    expect(loadHistory(store).map((e) => e.id)).toEqual(['2026-12-02T10:00:00.000Z'])
    expect(clearHistory(store)).toEqual([])
    expect(store.data.has(HISTORY_KEY)).toBe(false)
  })

  it('caps the number of entries', () => {
    const store = memoryStore()
    let h: ReturnType<typeof loadHistory> = []
    for (let i = 0; i < HISTORY_MAX_ENTRIES + 5; i++) h = addCheckIn(h, at(new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()), store)
    expect(loadHistory(store)).toHaveLength(HISTORY_MAX_ENTRIES)
    expect(loadHistory(store)[0].id).toBe(new Date(Date.UTC(2026, 0, 1, 0, HISTORY_MAX_ENTRIES + 4)).toISOString())
  })

  it('drops v1 history (mood/energy scales cannot be re-scored)', () => {
    const store = memoryStore()
    store.setItem(HISTORY_KEY, JSON.stringify({ version: 1, entries: [{ id: '2026-12-01T10:00:00.000Z', answers: { mood: 3 }, trips: [] }] }))
    expect(loadHistory(store)).toEqual([])
  })

  it('skips corrupt or out-of-range data', () => {
    const store = memoryStore()
    store.setItem(HISTORY_KEY, '{oops')
    expect(loadHistory(store)).toEqual([])
    store.setItem(HISTORY_KEY, JSON.stringify({ version: 0, entries: [] }))
    expect(loadHistory(store)).toEqual([])
    store.setItem(
      HISTORY_KEY,
      JSON.stringify({
        version: 2,
        entries: [
          { id: '2026-12-01T10:00:00.000Z', answers: { ...answers, sleepHours: 12 }, trips: [] },
          { id: '2026-12-01T11:00:00.000Z', answers: { ...answers, tight: ['jaw', 'jaw'] }, trips: [] },
          { id: '2026-12-01T12:00:00.000Z', answers: { ...answers, landscape: 'moon' }, trips: [] },
          { id: 'not a date', answers, trips: [] },
          {
            id: '2026-12-02T10:00:00.000Z',
            answers,
            trips: [
              { at: 'x' },
              { at: '2026-12-02T10:30:00.000Z', after: { weather: 'hail', tight: [] } },
              { at: '2026-12-02T10:40:00.000Z', after: { valence: 3, arousal: 0 } },
              { at: '2026-12-02T10:50:00.000Z', after: { weather: 'storm', tight: ['jaw'] } },
            ],
          },
        ],
      }),
    )
    expect(loadHistory(store)).toEqual([
      {
        id: '2026-12-02T10:00:00.000Z',
        answers,
        trips: [
          { at: '2026-12-02T10:30:00.000Z' },
          { at: '2026-12-02T10:40:00.000Z' },
          { at: '2026-12-02T10:50:00.000Z', after: { valence: -0.7, arousal: 0.8 } },
        ],
      },
    ])
  })
})
