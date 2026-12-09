/**
 * The growing forest: each plant ages with the trips after it, and the forest
 * shows that growth when you come back to it. Pure (tested in Node).
 *
 * - Age (minutes) = its own trip's played minutes + half of every later
 *   trip's played minutes. Nothing new is stored: it all comes from history.
 * - Age → size (√ of the age, no ceiling) and, for kinds that can, extra branch levels (bounded).
 * - The entrance animates once per new trip: a marker in localStorage holds
 *   the newest plant seen.
 * - Leaves keep a budget per plant: when new tips want leaves and the plant
 *   is full, the oldest (inner) leaves fall to make room.
 */

import { FOREST_GROWTH as G } from '../wiring/forestGrowth'
import type { Branch } from '../trip/garden'

/** Played minutes of a trip's plant: its recorded share × its planned minutes (older trips: all of it). */
export const playedMinutes = (shape: { minutes: number; played?: number }) => shape.minutes * Math.min(1, Math.max(0, shape.played ?? 1))

/** Ages in minutes, for plants oldest first. */
export function forestAges(minutes: number[]): number[] {
  const out = new Array<number>(minutes.length)
  let later = 0
  for (let i = minutes.length - 1; i >= 0; i--) {
    out[i] = minutes[i] + G.laterShare * later
    later += minutes[i]
  }
  return out
}

/** Size factor for an age: sizeMin, then √ of the age, never stopping. */
export const sizeAt = (age: number) => G.sizeMin + G.sizeRate * Math.sqrt(Math.max(0, age))

/** Whole extra branch levels for an age: one per doubling past levelsStep, bounded (0 for kinds that cannot add levels). */
export const extraLevels = (age: number, kind = 'tree') =>
  G.levelKinds.includes(kind) ? Math.min(G.extraLevelsMax, Math.max(0, Math.floor(Math.log2(Math.max(0, age) / G.levelsStep) + 1))) : 0

/** A plant's form at an age: extra branch levels where its kind allows. */
export const formAtAge = <F extends { depth: number; kind?: string }>(form: F, age: number): F => {
  const extra = extraLevels(age, form.kind)
  return extra > 0 ? { ...form, depth: Math.min(6, form.depth + extra) } : form
}

/** Golden angle: neighbours on the spiral never line up in rows. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5))

/**
 * Where each plant stands, oldest in the middle: a sunflower spiral whose
 * every plant takes ground in proportion to its size (not size²: the old
 * giants' crowns meet over the middle, a canopy, and the wood stays compact
 * enough for its height to read), the young ones close together at the edge.
 * Returns the spots and the forest's radius.
 */
export function forestLayout(sizes: number[], spacing: number) {
  let area = 0.35 * (sizes[0] ?? 1)
  const spots = sizes.map((s, i) => {
    const r = spacing * Math.sqrt(area)
    area += s
    return { x: Math.cos(i * GOLDEN) * r, z: Math.sin(i * GOLDEN) * r }
  })
  return { spots, radius: spacing * Math.sqrt(Math.max(1, area)) }
}

export const SEEN_KEY = 'pv.forestSeen'

/** Play the entrance? Only when the newest plant is one not seen yet (and there was a forest before it). */
export function shouldAnimate(newestId: string | undefined, seenId: string | null, count: number): boolean {
  return newestId !== undefined && newestId !== seenId && count > 0
}

export function readSeen(store: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): string | null {
  try {
    return store?.getItem(SEEN_KEY) ?? null
  } catch {
    return null
  }
}

export function markSeen(id: string, store: Pick<Storage, 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage) {
  try {
    store?.setItem(SEEN_KEY, id)
  } catch {
    // private mode: the entrance may play again
  }
}

export interface LeafSlot {
  branch: number
  k: number
}

/**
 * Which leaves a plant carries: tips first (deepest branches, newest first),
 * `perBranch` on each side branch, until the cap. A leaf is (branch, k), so
 * the same leaf sits in the same place before and after the plant grows.
 */
export function leafSlots(plan: Branch[], shows: (id: number) => boolean, cap: number, perBranch: number): LeafSlot[] {
  const order = plan.filter((b) => b.depth > 0 && shows(b.id)).sort((a, b) => b.depth - a.depth || b.id - a.id)
  const out: LeafSlot[] = []
  for (const b of order) {
    for (let k = 0; k < perBranch && out.length < cap; k++) out.push({ branch: b.id, k })
    if (out.length >= cap) break
  }
  return out
}

/** Leaves before → after: some stay, some fall, some sprout. */
export function leafSwap(before: LeafSlot[], after: LeafSlot[]) {
  const key = (s: LeafSlot) => `${s.branch}:${s.k}`
  const was = new Set(before.map(key))
  const will = new Set(after.map(key))
  return {
    stay: after.filter((s) => was.has(key(s))),
    fall: before.filter((s) => !will.has(key(s))),
    sprout: after.filter((s) => !was.has(key(s))),
  }
}

/** Is branch `id` drawn (it and all its ancestors let in by the sound)? */
export function showsIn(plan: Branch[], branching: number, allowed: (b: Branch, branching: number) => boolean) {
  return (id: number) => {
    for (let i = id; i >= 0; i = plan[i].parent) if (!allowed(plan[i], branching)) return false
    return true
  }
}

/** The same branch in an older plan (same parent, place and turn): ids match when the plan only grew. */
export function sameBranch(a: Branch | undefined, b: Branch | undefined) {
  return Boolean(a && b && a.parent === b.parent && a.start === b.start && a.azimuth === b.azimuth && a.angle === b.angle)
}
