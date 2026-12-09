/**
 * Garden: the third trip visualiser. A plant grows through the trip, from a
 * seed at the start to flowers on arrival. This file is the pure part (the
 * plant's shape and timing, tested in Node); gardenScene.ts draws it in 3D.
 *
 * - The shape comes from the destination's landscape (GardenForm, in
 *   LANDSCAPE_PRESETS) and the visuals seed: same trip, same plant.
 * - Growth follows the trip's progress (session clock): the whole plant has
 *   grown by GROWN_BY, then the tips flower through the arrival.
 * - The sound decides how many side branches grow and how open they are, the
 *   sway, the leaves and the flowers (src/wiring/picture.ts, garden* values).
 */

import { mulberry32 } from '../scape/random'

/** The plant's shape for one landscape (the sound expert's table: LANDSCAPE_PRESETS). */
export interface GardenForm {
  /** Levels of branching: 1 = trunk only … 5 = bushy. */
  depth: number
  /** Branches from each branch, 2 … 4 (one of them carries on upward when odd). */
  children: number
  /** Angle between sister branches, radians. */
  angle: number
  /** Each level is this much shorter, 0.4 … 0.9. */
  lengthDecay: number
  /** Trunk length, share of screen height. */
  trunk: number
  /** Trunk width in px; each level is thinner. */
  thickness: number
  /** Bend along each branch, radians per branch (negative bends upward). */
  curve: number
  /** How much this plant sways in the wind, × the sound's sway. */
  swayScale: number
  leaf: 'round' | 'long' | 'needle' | 'none'
  /** A climber: grows up a faint vertical line. */
  climb: boolean
  /** How it grows (plantForm picks it; absent = 'tree'). */
  kind?: Archetype
  /** Flowers and colours (plantForm picks them; absent = the old white five-petal flower). */
  flower?: FlowerStyle
  tint?: PlantTint
}

/** Growth types beyond the branching tree (owner's request, 9 Dec 2026). */
export const ARCHETYPES = ['tree', 'weeping', 'rosette', 'fern', 'grass', 'cactus', 'vine'] as const
export type Archetype = (typeof ARCHETYPES)[number]

export interface FlowerStyle {
  /** Petals a flower: 4 … 6. */
  petals: number
  /** open: a flat star; bell: a hanging cup; spike: narrow petals pointing up. */
  shape: 'open' | 'bell' | 'spike'
  /** Share of the tips that carry a fruit instead of a flower, 0 … 0.5. */
  fruit: number
}

/** Per-plant colour shifts, all from the brand tokens the scene already uses. */
export interface PlantTint {
  /** How far up the bark turns to the destination colour, 0.3 … 1. */
  barkReach: number
  /** Leaf hue shift (turns of the colour wheel, −0.05 … 0.05) and lightness (−0.08 … 0.08). */
  leafHue: number
  leafLight: number
  /** Petal colour: 0 = the destination colour … 1 = the landscape's second colour. */
  petalMix: number
  /** How far petals are lifted toward ink (paler), 0.15 … 0.6. */
  petalLift: number
}

export interface Branch {
  id: number
  /** −1 for the trunk. */
  parent: number
  depth: number
  /** Direction relative to the parent's end direction, radians. */
  angle: number
  /** 3D: which way around the parent it leans, radians (0 … 2π). */
  azimuth: number
  /** Full length, share of screen height. */
  length: number
  /** Where it leaves the parent, 0 (base) … 1 (tip). */
  start: number
  /** Trip progress when it starts growing, and how much progress it takes. */
  born: number
  grow: number
  /** Side branches show only when rank < the sound's branching (0…1). The trunk and the leading shoot always show. */
  rank: number
  lead: boolean
  width: number
  /** Bend along this branch, radians; absent = the form's curve. */
  curve?: number
}

/** Everything has grown by here; the flowers open from here to the end. */
export const GROWN_BY = 0.8
/** Never more branches than this, whatever the form says. */
export const MAX_BRANCHES = 400

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** The whole plant, ahead of time. Deterministic for a form and a seed. */
export function growPlan(form: GardenForm, seed: number): Branch[] {
  const branches = (GROWERS[form.kind ?? 'tree'] ?? growTree)(form, seed)
  // Fit the timeline: the last branch finishes at GROWN_BY.
  const end = Math.max(...branches.map((b) => b.born + b.grow))
  const k = GROWN_BY / end
  for (const b of branches) {
    b.born *= k
    b.grow *= k
  }
  return branches
}

type Grower = (form: GardenForm, seed: number) => Branch[]

function trunkOf(form: GardenForm, rng: () => number, length = clamp(form.trunk, 0.1, 0.8)): Branch {
  return {
    id: 0,
    parent: -1,
    depth: 0,
    angle: (rng() - 0.5) * 0.12,
    azimuth: rng() * Math.PI * 2,
    length,
    start: 0,
    born: 0,
    grow: 1,
    rank: 0,
    lead: true,
    width: Math.max(1, form.thickness),
  }
}

interface Sprout {
  angle: number
  azimuth: number
  length: number
  start: number
  lead?: boolean
  curve?: number
  /** Width × the parent's (default 0.68). */
  widthK?: number
  rank?: number
}

/** Add a branch on `p` (timing follows the parent's growing tip). Null at the cap. */
function sprout(branches: Branch[], p: Branch, s: Sprout, rng: () => number): Branch | null {
  if (branches.length >= MAX_BRANCHES) return null
  const b: Branch = {
    id: branches.length,
    parent: p.id,
    depth: p.depth + 1,
    angle: s.angle,
    azimuth: ((s.azimuth % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2),
    length: s.length,
    start: s.start,
    born: p.born + p.grow * s.start * 0.92,
    grow: p.grow * 0.85,
    rank: s.rank ?? rng(),
    lead: Boolean(s.lead && p.lead),
    width: p.width * (s.widthK ?? 0.68),
  }
  if (s.curve !== undefined) b.curve = s.curve
  branches.push(b)
  return b
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5))

/** The branching tree; `weep` > 0 droops the side branches like a willow. */
function growTree(form: GardenForm, seed: number, weep = 0): Branch[] {
  const rng = mulberry32(seed)
  const depth = Math.round(clamp(form.depth, 1, 6))
  const children = Math.round(clamp(form.children, 2, 4))
  const branches: Branch[] = [
    {
      id: 0,
      parent: -1,
      depth: 0,
      angle: (rng() - 0.5) * 0.12,
      azimuth: rng() * Math.PI * 2,
      length: clamp(form.trunk, 0.1, 0.8),
      start: 0,
      born: 0,
      grow: 1,
      rank: 0,
      lead: true,
      width: Math.max(1, form.thickness),
    },
  ]
  // The side branches (not the leading shoot) share the full circle: with 3
  // children the two sides stand opposite, not 120° apart on one side.
  const sides = children % 2 === 1 ? children - 1 : children
  for (let i = 0; i < branches.length; i++) {
    const p = branches[i]
    if (p.depth + 1 >= depth) continue
    let side = 0
    for (let k = 0; k < children; k++) {
      if (branches.length >= MAX_BRANCHES) break
      const offset = k - (children - 1) / 2
      const lead = Math.abs(offset) < 0.01
      const slot = lead ? 0 : side++
      const start = lead ? 1 : 0.5 + 0.45 * rng()
      branches.push({
        id: branches.length,
        parent: p.id,
        depth: p.depth + 1,
        angle: (lead ? 0.05 : Math.abs(offset) * form.angle) * (0.8 + 0.4 * rng()) + (rng() - 0.5) * 0.15,
        // Side sisters spread evenly around the parent, with a little wobble.
        azimuth: (((slot / sides) * Math.PI * 2 + p.azimuth + 2.4 + (rng() - 0.5) * 0.6) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2),
        length: p.length * clamp(form.lengthDecay, 0.3, 0.95) * (0.8 + 0.35 * rng()) * (lead ? 1 : 0.9),
        start,
        // A branch starts when its parent's growing tip reaches it.
        born: p.born + p.grow * start * 0.92,
        grow: p.grow * 0.85,
        rank: rng(),
        lead: lead && p.lead,
        width: p.width * 0.68,
      })
      // Willow: side branches arch out and hang down, a little longer.
      if (weep > 0 && !lead) {
        const b = branches[branches.length - 1]
        b.curve = weep * (0.8 + 0.4 * rng())
        b.length *= 1.25
        b.angle *= 0.8
      }
    }
  }
  return branches
}

/** Spiral rosette: a short stem, leaves of branches round it at the golden angle. */
const growRosette: Grower = (form, seed) => {
  const rng = mulberry32(seed)
  const trunk = trunkOf(form, rng, clamp(form.trunk * 0.55, 0.08, 0.5))
  const branches = [trunk]
  const n = Math.round(clamp(8 + form.depth * 3, 10, 26))
  for (let i = 0; i < n; i++) {
    const f = i / n
    const s = sprout(branches, trunk, {
      angle: 1.35 - 0.8 * f,
      azimuth: trunk.azimuth + i * GOLDEN,
      length: trunk.length * (1.2 - 0.7 * f) * (0.85 + 0.3 * rng()),
      start: 0.12 + 0.86 * f,
      curve: 0.3 + 0.2 * rng(),
      rank: f * 0.8 * rng(),
    }, rng)
    if (s && form.depth > 2.5) {
      for (const side of [-1, 1]) sprout(branches, s, { angle: 0.5, azimuth: s.azimuth + side * 1.2, length: s.length * 0.35, start: 0.75 }, rng)
    }
  }
  return branches
}

/** Fern frond: an arching stem, pinnae in pairs on two sides, shorter toward the tip. */
const growFern: Grower = (form, seed) => {
  const rng = mulberry32(seed)
  const trunk = trunkOf(form, rng, clamp(form.trunk * 1.2, 0.15, 0.8))
  trunk.curve = 0.35 + 0.2 * rng()
  const branches = [trunk]
  const n = Math.round(clamp(6 + form.depth * 2, 8, 16))
  const plane = trunk.azimuth + Math.PI / 2
  for (let i = 0; i < n; i++) {
    const f = i / n
    for (const side of [0, Math.PI]) {
      const pinna = sprout(branches, trunk, {
        angle: 1.15 + 0.15 * rng(),
        azimuth: plane + side + (rng() - 0.5) * 0.2,
        length: trunk.length * 0.42 * (1 - 0.75 * f),
        start: 0.12 + 0.86 * f,
        curve: 0.25,
        rank: f * rng(),
      }, rng)
      if (!pinna || form.depth < 2.5) continue
      for (let j = 1; j <= 3; j++) {
        for (const s2 of [-1, 1]) sprout(branches, pinna, { angle: 0.9, azimuth: pinna.azimuth + s2 * 1.4, length: pinna.length * 0.28, start: j / 4 }, rng)
      }
    }
  }
  return branches
}

/** Grass tuft: a stub, then long thin blades from the ground that bow over. */
const growGrass: Grower = (form, seed) => {
  const rng = mulberry32(seed)
  const trunk = trunkOf(form, rng, 0.02)
  trunk.width = Math.max(1, form.thickness * 0.7)
  const branches = [trunk]
  const n = Math.round(clamp(10 + form.depth * 2, 10, 22))
  for (let i = 0; i < n; i++) {
    sprout(branches, trunk, {
      angle: 0.08 + 0.55 * rng() ** 1.5,
      azimuth: rng() * Math.PI * 2,
      length: clamp(form.trunk, 0.15, 0.7) * (0.9 + 0.9 * rng()),
      start: 1,
      curve: 0.25 + 0.5 * rng(),
      widthK: 0.45,
      rank: rng() * 0.7,
    }, rng)
  }
  return branches
}

/** Cactus: a thick column, one to three arms that leave sideways and turn up. */
const growCactus: Grower = (form, seed) => {
  const rng = mulberry32(seed)
  const trunk = trunkOf(form, rng, clamp(form.trunk * 1.4, 0.2, 0.7))
  trunk.curve = 0
  trunk.width = Math.max(6, form.thickness)
  const branches = [trunk]
  const arms = 1 + Math.floor(rng() * 3)
  for (let i = 0; i < arms; i++) {
    sprout(branches, trunk, {
      angle: 1.45,
      azimuth: trunk.azimuth + (i * Math.PI * 2) / arms + (rng() - 0.5) * 0.8,
      length: trunk.length * (0.4 + 0.25 * rng()),
      start: 0.3 + 0.45 * rng(),
      curve: -1.5,
      widthK: 0.72,
      rank: i * 0.3 * rng(),
    }, rng)
  }
  return branches
}

/** Vine: a zig-zag chain of shoots, each with a curling tendril. */
const growVine: Grower = (form, seed) => {
  const rng = mulberry32(seed)
  const segments = Math.round(clamp(form.depth * 2, 4, 10))
  const total = clamp(form.trunk * 1.5, 0.3, 0.9)
  const trunk = trunkOf(form, rng, total / segments)
  const branches = [trunk]
  let tip = trunk
  for (let i = 1; i < segments; i++) {
    const next = sprout(branches, tip, {
      angle: 0.3 + 0.15 * rng(),
      azimuth: tip.azimuth + Math.PI + (rng() - 0.5) * 0.5,
      length: (total / segments) * (0.85 + 0.3 * rng()),
      start: 1,
      lead: true,
      // The azimuth flips each step, so one sign of curve already zig-zags in
      // the world (alternating signs added up and the vine fell over).
      curve: -0.2,
      widthK: 0.9,
    }, rng)
    if (!next) break
    next.depth = 1
    const tendril = sprout(branches, next, { angle: 0.9, azimuth: next.azimuth + Math.PI / 2, length: next.length * 0.6, start: 0.5, curve: 1.6, widthK: 0.5 }, rng)
    if (tendril) tendril.depth = 2
    tip = next
  }
  return branches
}

const GROWERS: Record<Archetype, Grower> = {
  tree: (f, s) => growTree(f, s),
  weeping: (f, s) => growTree(f, s, 0.7),
  rosette: growRosette,
  fern: growFern,
  grass: growGrass,
  cactus: growCactus,
  vine: growVine,
}

/** Smooth 0 → 1 growth of a branch that started at `from` (its born, or later if the sound let it in later). */
export function grownAt(b: Branch, progress: number, from: number = b.born): number {
  const t = clamp((progress - from) / Math.max(1e-6, b.grow), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Does the sound let this branch grow? (The trunk and the leading shoot always.) */
export const allowed = (b: Branch, branching: number) => b.depth === 0 || b.lead || b.rank < branching

/** How open the flowers are, 0 … 1: they open through the arrival. */
export function bloomAt(progress: number, bloom: number): number {
  const t = clamp((progress - GROWN_BY) / (1 - GROWN_BY - 0.05), 0, 1)
  return clamp(bloom, 0, 1) * t * t * (3 - 2 * t)
}

/** Where a note's leaf goes: the visible branch whose height best matches the note (low notes low). */
export function leafBranch(heights: { id: number; height: number }[], noteHeight: number): number | null {
  let best: number | null = null
  let bestD = Infinity
  for (const h of heights) {
    const d = Math.abs(h.height - noteHeight)
    if (d < bestD) {
      bestD = d
      best = h.id
    }
  }
  return best
}
