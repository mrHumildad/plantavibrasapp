/**
 * The growing forest (owner's request, 9 Dec 2026): while a new plant grows,
 * the whole wood grows too. Numbers here; the maths in src/forest/growth.ts.
 */

export const FOREST_GROWTH = {
  /** Every later trip adds this share of its played minutes to each older plant. */
  laterShare: 0.5,
  /**
   * Size × the trip's own size: sizeMin + sizeRate × √(age in minutes), with no
   * ceiling (owner, 9 Dec: "I want the wood to be enormous after months").
   * 20 min ≈ 1.15×, 1 day of trips ≈ 1.5×, a month ≈ 2.5×, a year ≈ 6×.
   */
  sizeMin: 0.7,
  sizeRate: 0.1,
  /**
   * Extra branch levels: one more each time the age doubles past levelsStep,
   * at most extraLevelsMax (a structural limit: branches, so instances, stay
   * bounded on the phone; the size keeps growing).
   */
  extraLevelsMax: 2,
  levelsStep: 40,
  /** Kinds that can add levels without moving their old branches (others only grow in size). */
  levelKinds: ['tree', 'weeping', 'grass', 'vine'] as readonly string[],
  /** The entrance, seconds: the new plant rises and glows, then the others grow. */
  newIn: [0.2, 1.8] as const,
  glowUp: 0.6,
  glowFade: [2.5, 5] as const,
  /** The others grow slowly, about 7 s (owner, 9 Dec: "make other plants growth slower"). */
  othersGrow: [1.5, 8.5] as const,
  sproutIn: [3.0, 8.5] as const,
  leafFall: [2.0, 8.8] as const,
  leafSprout: [3.5, 8.8] as const,
  /** Leaves on a plant at most (× its leafiness), and per branch. */
  leafCap: 60,
  leavesPerBranch: 5,
  flowerCap: 14,
}
