/**
 * The growing forest (owner's request, 9 Dec 2026): while a new plant grows,
 * the whole wood grows too. Numbers here; the maths in src/forest/growth.ts.
 */

export const FOREST_GROWTH = {
  /** Every later trip adds this share of its played minutes to each older plant. */
  laterShare: 0.5,
  /** Size × the trip's own size: from `sizeMin` (a 0-minute plant) toward `sizeMax`, saturating. */
  sizeMin: 0.7,
  sizeMax: 1.5,
  /** Minutes of age for 63 % of the way to sizeMax (20: a 20-minute trip visibly grows the wood). */
  sizeTau: 20,
  /** Extra branch levels: up to this many (floor of it × the saturation), slower than size. */
  extraLevelsMax: 2.4,
  levelsTau: 40,
  /** Kinds that can add levels without moving their old branches (others only grow in size). */
  levelKinds: ['tree', 'weeping', 'grass', 'vine'] as readonly string[],
  /** The entrance, seconds: the new plant rises and glows, then the others grow. */
  newIn: [0.2, 1.8] as const,
  glowUp: 0.6,
  glowFade: [2.5, 5] as const,
  othersGrow: [1.2, 4.2] as const,
  sproutIn: [2.0, 4.2] as const,
  leafFall: [1.4, 4.4] as const,
  leafSprout: [2.4, 4.4] as const,
  /** Leaves on a plant at most (× its leafiness), and per branch. */
  leafCap: 60,
  leavesPerBranch: 5,
  flowerCap: 14,
}
