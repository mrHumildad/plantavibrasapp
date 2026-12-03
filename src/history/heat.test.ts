import { describe, expect, it } from 'vitest'
import { densityGrid } from './heat'

describe('densityGrid', () => {
  it('is all zeros with no points', () => {
    expect(densityGrid([], 4).every((d) => d === 0)).toBe(true)
  })

  it('peaks at 1 in the cell under a single point', () => {
    const n = 8
    const g = densityGrid([{ valence: 0.9, arousal: 0.9 }], n)
    expect(Math.max(...g)).toBe(1)
    expect(g.indexOf(1)).toBe(n - 1) // top row, right column
    expect(g[(n - 1) * n]).toBeLessThan(0.01) // bottom-left
  })
})
