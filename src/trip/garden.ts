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
}

/** Everything has grown by here; the flowers open from here to the end. */
export const GROWN_BY = 0.8
/** Never more branches than this, whatever the form says. */
export const MAX_BRANCHES = 400

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** The whole plant, ahead of time. Deterministic for a form and a seed. */
export function growPlan(form: GardenForm, seed: number): Branch[] {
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
    }
  }
  // Fit the timeline: the last branch finishes at GROWN_BY.
  const end = Math.max(...branches.map((b) => b.born + b.grow))
  const k = GROWN_BY / end
  for (const b of branches) {
    b.born *= k
    b.grow *= k
  }
  return branches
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
