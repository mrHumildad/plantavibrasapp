import { describe, expect, it } from 'vitest'
import { isAnswers, moodChanges } from './history'
import { makeMockHistory } from './mockHistory'

describe('makeMockHistory', () => {
  it('makes 50 valid, unique, newest-first entries with re-checks', () => {
    const h = makeMockHistory(50, new Date('2026-12-03T12:00:00Z'))
    expect(h).toHaveLength(50)
    expect(h.every((e) => isAnswers(e.answers))).toBe(true)
    expect(new Set(h.map((e) => e.id)).size).toBe(50)
    expect([...h].sort((a, b) => b.id.localeCompare(a.id))).toEqual(h)
    expect(moodChanges(h).length).toBeGreaterThan(30)
  })
})
