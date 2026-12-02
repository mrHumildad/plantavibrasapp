import { describe, expect, it } from 'vitest'
import { answer, cannotTell, makePlan, startTest, toneFinished } from './headphoneTest'

describe('headphone test (AS-8)', () => {
  it('passes only when every round is answered correctly', () => {
    let state = startTest(['left', 'right'])
    state = answer(toneFinished(state), 'left')
    expect(state.status).toBe('playing')
    state = answer(toneFinished(state), 'right')
    expect(state.status).toBe('passed')
  })

  it('fails on the first wrong answer', () => {
    const state = answer(toneFinished(startTest(['left', 'right'])), 'right')
    expect(state.status).toBe('failed')
  })

  it('treats "cannot tell" as a failure', () => {
    expect(cannotTell(toneFinished(startTest(['left']))).status).toBe('failed')
  })

  it('ignores answers before the tone has finished', () => {
    const playing = startTest(['left'])
    expect(answer(playing, 'left')).toBe(playing)
  })

  it('builds a random plan of the requested length', () => {
    expect(makePlan(() => 0.1, 3)).toEqual(['left', 'left', 'left'])
    expect(makePlan(() => 0.9, 2)).toEqual(['right', 'right'])
  })

  it('refuses an empty plan', () => {
    expect(() => startTest([])).toThrow()
  })
})
