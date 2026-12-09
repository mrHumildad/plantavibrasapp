/**
 * Plants that become trees (owner's request, 9 Dec 2026: "some of the plants
 * grow as trees after time … keep the bushes, add trees, many tree types").
 * Numbers here; the maths in src/forest/trees.ts, the shapes in
 * src/trip/garden.ts (TREE_TYPES).
 *
 * - Whether a plant ever becomes a tree, which tree, and at what age are
 *   fixed by its seed, its growth type and its destination: same plant, same
 *   fate. Grass never does.
 * - The bush stays as the tree's undergrowth and stops growing; a sapling
 *   rises from it and grows to full size over `ramp` minutes of age.
 */

import type { DestinationId } from '../checkin/scoring'
import type { Archetype, TreeType } from '../trip/garden'

export const TREES = {
  /** Chance that a plant of each growth type becomes a tree one day. */
  chance: { tree: 0.6, weeping: 0.55, vine: 0.45, rosette: 0.3, fern: 0.35, cactus: 0.3, grass: 0 } as Record<Archetype, number>,
  /** Age (minutes) at which it turns: between these, by seed (a year of daily trips: the oldest ~2400). */
  threshold: [120, 300] as const,
  /** The spirit tree only comes to very old plants. */
  spiritThreshold: [700, 1000] as const,
  /** Minutes of age from sapling to full tree; the sapling starts at this share of full size. */
  ramp: 240,
  sapling: 0.2,
  /** A full tree's size × the plant's age size (a tree form is ~2× a bush's height already). */
  scale: 0.65,
  /** Ground a tree takes on the forest spiral, × its size (its crown is wider than a bush). */
  ground: 1.3,
  /** A tree's leaf budget (constant: old leaves fall as new ones open), and per twig. */
  leafCap: 150,
  /** Leaves and flowers larger than a bush's, so a crown reads from afar. */
  leafScale: 1.5,
}

/** Which trees each growth type tends to become (relative weights). */
export const TREE_WEIGHTS: Record<Archetype, Partial<Record<TreeType, number>>> = {
  tree: { oak: 3, birch: 3, ginkgo: 2, cherry: 2, baobab: 1, spirit: 1 },
  weeping: { willow: 4, banyan: 2, cherry: 2, spirit: 1 },
  vine: { banyan: 4, dragon: 1, willow: 1 },
  rosette: { palm: 3, dragon: 3, ginkgo: 1 },
  fern: { conifer: 3, cypress: 3, pine: 3 },
  cactus: { baobab: 3, dragon: 2, palm: 2 },
  grass: {},
}

/** The destination doubles the trees that suit it. */
export const TREE_LEAN: Record<DestinationId, TreeType[]> = {
  calm: ['willow', 'pine', 'cypress'],
  sleep: ['willow', 'banyan', 'spirit'],
  energy: ['cherry', 'palm', 'birch'],
  focus: ['conifer', 'oak', 'cypress'],
  connect: ['banyan', 'oak', 'ginkgo'],
}

/**
 * Each tree's look: leaf shape and size, twig leaves, flowers, and colour
 * shifts within the brand tokens the forest already uses (bark toward ink is
 * pale, like birch; leafHue turns the colour wheel, so the lime turns gold).
 */
export interface TreeLook {
  leaf: 'round' | 'long' | 'needle' | 'fan' | 'frond'
  leafSize: number
  leavesPerBranch: number
  /** Flowers (or fruit) at most, their shape and the share that are fruit. */
  flowers: number
  petals: number
  shape: 'open' | 'bell' | 'spike'
  fruit: number
  /** Bark: toward ink (pale) and darker. */
  barkInk: number
  barkDark: number
  leafHue: number
  leafLight: number
  /** Leaves toward the destination colour (1: all of them, e.g. ginkgo gold). */
  leafTo: number
  /** Petals toward ink (pale) … 0 (the plant's own colour); a hue turn (cherry: toward pink). */
  petalInk: number
  petalHue: number
  /** Petals from the brand's accent (--tense: cherry pink) instead of the plant's own colours. */
  accentPetals?: boolean
  /** A soft light of its own, 0 … 1: the whole tree (spirit), or its bark only (birch's pale bark). */
  glow: number
  barkGlow: number
}

export const TREE_LOOKS: Record<TreeType, TreeLook> = {
  oak: { leaf: 'round', leafSize: 1.3, leavesPerBranch: 3, flowers: 12, petals: 4, shape: 'open', fruit: 0.7, barkInk: 0, barkDark: 0.25, leafHue: 0, leafLight: -0.06, petalInk: 0.3, glow: 0, leafTo: 0, petalHue: 0, barkGlow: 0 },
  birch: { leaf: 'round', leafSize: 0.8, leavesPerBranch: 4, flowers: 8, petals: 4, shape: 'spike', fruit: 0, barkInk: 0.85, barkDark: 0, leafHue: 0.02, leafLight: 0.06, petalInk: 0.5, glow: 0, leafTo: 0, petalHue: 0, barkGlow: 0.45 },
  ginkgo: { leaf: 'fan', leafSize: 1.2, leavesPerBranch: 4, flowers: 6, petals: 5, shape: 'open', fruit: 0.8, barkInk: 0.2, barkDark: 0.1, leafHue: -0.08, leafLight: 0.04, petalInk: 0.2, glow: 0, leafTo: 1, petalHue: 0, barkGlow: 0 },
  cherry: { leaf: 'round', leafSize: 0.7, leavesPerBranch: 1, flowers: 48, petals: 5, shape: 'open', fruit: 0.05, barkInk: 0, barkDark: 0.3, leafHue: 0, leafLight: 0, petalInk: 0.45, glow: 0, leafTo: 0, petalHue: 0, barkGlow: 0, accentPetals: true },
  willow: { leaf: 'long', leafSize: 1.1, leavesPerBranch: 5, flowers: 6, petals: 5, shape: 'bell', fruit: 0, barkInk: 0.1, barkDark: 0.15, leafHue: 0.02, leafLight: 0.05, petalInk: 0.4, glow: 0, leafTo: 0, petalHue: 0, barkGlow: 0 },
  banyan: { leaf: 'round', leafSize: 1.4, leavesPerBranch: 3, flowers: 14, petals: 4, shape: 'bell', fruit: 0.6, barkInk: 0.15, barkDark: 0.2, leafHue: -0.02, leafLight: -0.04, petalInk: 0.3, glow: 0, leafTo: 0, petalHue: 0, barkGlow: 0 },
  pine: { leaf: 'needle', leafSize: 1.4, leavesPerBranch: 3, flowers: 10, petals: 6, shape: 'spike', fruit: 0.9, barkInk: 0, barkDark: 0.2, leafHue: 0.03, leafLight: -0.08, petalInk: 0.1, glow: 0, leafTo: 0, petalHue: 0, barkGlow: 0 },
  cypress: { leaf: 'needle', leafSize: 1.2, leavesPerBranch: 2, flowers: 4, petals: 6, shape: 'spike', fruit: 0.9, barkInk: 0, barkDark: 0.25, leafHue: 0.04, leafLight: -0.1, petalInk: 0.1, glow: 0, leafTo: 0, petalHue: 0, barkGlow: 0 },
  conifer: { leaf: 'needle', leafSize: 1.3, leavesPerBranch: 2, flowers: 10, petals: 6, shape: 'spike', fruit: 0.9, barkInk: 0, barkDark: 0.2, leafHue: 0.05, leafLight: -0.08, petalInk: 0.1, glow: 0, leafTo: 0, petalHue: 0, barkGlow: 0 },
  palm: { leaf: 'frond', leafSize: 1.2, leavesPerBranch: 8, flowers: 10, petals: 4, shape: 'bell', fruit: 0.9, barkInk: 0.25, barkDark: 0.05, leafHue: -0.02, leafLight: 0.02, petalInk: 0.2, glow: 0, leafTo: 0, petalHue: 0, barkGlow: 0 },
  dragon: { leaf: 'long', leafSize: 1.5, leavesPerBranch: 6, flowers: 6, petals: 6, shape: 'spike', fruit: 0.5, barkInk: 0.3, barkDark: 0, leafHue: 0.03, leafLight: -0.04, petalInk: 0.3, glow: 0, leafTo: 0, petalHue: 0, barkGlow: 0 },
  baobab: { leaf: 'round', leafSize: 0.9, leavesPerBranch: 2, flowers: 10, petals: 5, shape: 'bell', fruit: 0.3, barkInk: 0.4, barkDark: 0, leafHue: -0.03, leafLight: 0, petalInk: 0.6, glow: 0, leafTo: 0, petalHue: 0, barkGlow: 0.15 },
  spirit: { leaf: 'round', leafSize: 1.1, leavesPerBranch: 3, flowers: 30, petals: 6, shape: 'open', fruit: 0.7, barkInk: 0.9, barkDark: 0, leafHue: 0, leafLight: 0.1, petalInk: 0.7, glow: 0.7, leafTo: 0, petalHue: 0, barkGlow: 0.9 },
}
