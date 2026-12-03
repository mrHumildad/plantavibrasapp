/**
 * Density of points on the feeling map, for the History heatmaps. A Gaussian
 * kernel on an n × n grid over valence/arousal −1 … +1, normalised so the
 * densest cell is 1. Pure.
 */

import type { AffectPoint } from '../audio/tone'

export const HEAT_CELLS = 24
/** Kernel width in map units (the map spans 2). */
export const HEAT_BANDWIDTH = 0.16

/**
 * Row-major grid, row 0 at the top (arousal +1), column 0 at the left
 * (valence −1). Empty input gives all zeros.
 */
export function densityGrid(points: AffectPoint[], n = HEAT_CELLS, bandwidth = HEAT_BANDWIDTH): number[] {
  const grid = new Array<number>(n * n).fill(0)
  if (points.length === 0) return grid
  const k = -1 / (2 * bandwidth * bandwidth)
  let max = 0
  for (let row = 0; row < n; row++) {
    const arousal = 1 - ((row + 0.5) / n) * 2
    for (let col = 0; col < n; col++) {
      const valence = ((col + 0.5) / n) * 2 - 1
      let d = 0
      for (const p of points) {
        const dv = p.valence - valence
        const da = p.arousal - arousal
        d += Math.exp((dv * dv + da * da) * k)
      }
      grid[row * n + col] = d
      if (d > max) max = d
    }
  }
  return max > 0 ? grid.map((d) => d / max) : grid
}
