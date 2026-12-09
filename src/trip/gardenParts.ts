/**
 * The plant's parts, shared by the trip's Garden (gardenScene.ts) and My
 * forest (forestScene.ts): procedural textures, branch geometry, and how a
 * branch is placed on its parent. The two scenes are the "stages": renderer,
 * camera, lights, sky and the frame loop.
 */

import * as THREE from 'three'
import type { Rng } from '../scape/random'
import type { Branch, FlowerStyle, GardenForm, PlantTint } from './garden'

/** Tube segments per branch. */
export const STEPS = 4
/** Trunk radius per px of the form's thickness (plant height ≈ 1). */
export const RADIUS_PER_PX = 0.002

export const UP = new THREE.Vector3(0, 1, 0)
export const X = new THREE.Vector3(1, 0, 0)
export const WIND_AXIS = new THREE.Vector3(0, 0, 1)

export const ease = (t: number) => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

/** One branch's placement (pooled: one per branch, reused every frame). */
export interface Frame {
  live: boolean
  base: THREE.Vector3
  dir: THREE.Vector3
  axis: THREE.Vector3
  curve: number
  length: number
}

export const newFrame = (): Frame => ({
  live: false,
  base: new THREE.Vector3(),
  dir: new THREE.Vector3(),
  axis: new THREE.Vector3(),
  curve: 0,
  length: 0,
})

// Scratch vectors (no allocation per frame).
const step = new THREE.Vector3()
const e1 = new THREE.Vector3()
const e2 = new THREE.Vector3()
const pd = new THREE.Vector3()

/** Point and direction at fraction f (0…1 of full length) along a branch. */
export function along(fr: Frame, f: number, outPos: THREE.Vector3, outDir: THREE.Vector3) {
  outPos.copy(fr.base)
  const seg = fr.length / STEPS
  for (let j = 0; j < STEPS; j++) {
    const a0 = j / STEPS
    if (a0 >= f) break
    const piece = Math.min(1, (f - a0) * STEPS)
    step.copy(fr.dir).applyAxisAngle(fr.axis, fr.curve * (a0 + 0.5 / STEPS))
    outPos.addScaledVector(step, seg * piece)
  }
  outDir.copy(fr.dir).applyAxisAngle(fr.axis, fr.curve * f).normalize()
}

const tilt = new THREE.Quaternion()

/**
 * A unit vector perpendicular to d, turned by `az` around it. Continuous in d:
 * the horizontal direction at `az` is carried by the shortest turn from UP to
 * d. (It used to switch reference vectors at |d.y| = 0.9, so a branch whose
 * parent swayed across that tilt jumped to another side and back: a flicker.)
 */
export function sideAxis(d: THREE.Vector3, az: number, out: THREE.Vector3) {
  e1.set(Math.cos(az), 0, Math.sin(az))
  e2.copy(d).normalize()
  tilt.setFromUnitVectors(UP, e2)
  out.copy(e1).applyQuaternion(tilt)
  // Remove any rounding left along d.
  return out.addScaledVector(e2, -out.dot(e2)).normalize()
}

/**
 * Place branch `b` on its parent (already placed in `frames`): base, direction
 * (opened by `open`, bent by `sway` around the wind axis), curve and length.
 */
export function placeBranch(b: Branch, frames: Frame[], form: GardenForm, open: number, sway: number) {
  const fr = frames[b.id]
  const straight = form.climb && b.depth === 0
  if (b.parent < 0) {
    fr.base.set(0, 0, 0)
    sideAxis(UP, b.azimuth, fr.axis)
    fr.dir.copy(UP).applyAxisAngle(fr.axis, straight ? 0 : b.angle)
  } else {
    along(frames[b.parent], b.start, fr.base, pd)
    sideAxis(pd, b.azimuth, fr.axis)
    fr.dir.copy(pd).applyAxisAngle(fr.axis, b.angle * open)
  }
  fr.dir.applyAxisAngle(WIND_AXIS, sway).normalize()
  fr.curve = straight ? 0 : (b.curve ?? form.curve)
  fr.length = b.length
}

/** A branch's radius at its base (scene units). */
export const branchRadius = (b: Branch) => Math.max(0.0012, b.width * RADIUS_PER_PX)

/** How thin the tip gets: the last level tapers more. */
export const tipFraction = (b: Branch, form: GardenForm) => (b.depth + 1 >= form.depth ? 0.35 : 0.7)

/* ── Procedural textures (seeded, no image files) ──────────────────────── */

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  if (g) draw(g)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** Light bark: vertical streaks and knots, tinted per branch by the instance colour. */
export function barkTexture(rng: Rng) {
  const tex = canvasTexture(64, 256, (g) => {
    g.fillStyle = '#e6e6e6'
    g.fillRect(0, 0, 64, 256)
    for (let i = 0; i < 70; i++) {
      const x = rng() * 64
      const shade = 150 + Math.floor(rng() * 80)
      g.strokeStyle = `rgba(${shade},${shade},${shade},0.55)`
      g.lineWidth = 0.6 + rng() * 1.8
      g.beginPath()
      g.moveTo(x, 0)
      g.bezierCurveTo(x + (rng() - 0.5) * 8, 85, x + (rng() - 0.5) * 8, 170, x + (rng() - 0.5) * 6, 256)
      g.stroke()
    }
    for (let i = 0; i < 6; i++) {
      g.fillStyle = 'rgba(120,120,120,0.45)'
      g.beginPath()
      g.ellipse(rng() * 64, rng() * 256, 2 + rng() * 3, 4 + rng() * 5, 0, 0, Math.PI * 2)
      g.fill()
    }
  })
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 2)
  return tex
}

/** A leaf lying along +x: pointed tip, midrib and side veins, soft alpha edge. */
export function leafTexture() {
  return canvasTexture(128, 64, (g) => {
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.moveTo(2, 32)
    g.quadraticCurveTo(48, -6, 126, 32)
    g.quadraticCurveTo(48, 70, 2, 32)
    g.fill()
    g.strokeStyle = 'rgba(110,110,110,0.8)'
    g.lineWidth = 1.6
    g.beginPath()
    g.moveTo(2, 32)
    g.lineTo(120, 32)
    g.stroke()
    g.lineWidth = 0.8
    for (let x = 18; x < 110; x += 14) {
      g.beginPath()
      g.moveTo(x, 32)
      g.lineTo(x + 12, 32 - 12 * (1 - x / 140))
      g.moveTo(x, 32)
      g.lineTo(x + 12, 32 + 12 * (1 - x / 140))
      g.stroke()
    }
  })
}

/** A soft petal along +x. */
export function petalTexture() {
  return canvasTexture(64, 32, (g) => {
    const grad = g.createLinearGradient(0, 0, 64, 0)
    grad.addColorStop(0, 'rgba(255,255,255,0.65)')
    grad.addColorStop(1, 'rgba(255,255,255,1)')
    g.fillStyle = grad
    g.beginPath()
    g.moveTo(1, 16)
    g.bezierCurveTo(20, -4, 62, 0, 63, 16)
    g.bezierCurveTo(62, 32, 20, 36, 1, 16)
    g.fill()
  })
}

/** A soft round mote for pollen and fireflies. */
export function moteTexture() {
  return canvasTexture(32, 32, (g) => {
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16)
    grad.addColorStop(0, 'rgba(255,255,255,1)')
    grad.addColorStop(0.4, 'rgba(255,255,255,0.45)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 32, 32)
  })
}

/** Moss and soil: fine speckles fading out at the rim. */
export function groundTexture(rng: Rng) {
  return canvasTexture(256, 256, (g) => {
    for (let i = 0; i < 2600; i++) {
      const a = rng() * Math.PI * 2
      const r = Math.sqrt(rng()) * 126
      const shade = 90 + Math.floor(rng() * 120)
      g.fillStyle = `rgba(${shade},${shade},${shade},${0.22 * (1 - r / 128)})`
      g.fillRect(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 0.6 + rng() * 1.2, 0.6 + rng() * 1.2)
    }
  })
}

/* ── Flowers and colours per plant (src/wiring/plants.ts) ───────────────── */

/** The flower every plant had before 9 Dec 2026. */
export const DEFAULT_FLOWER: FlowerStyle = { petals: 5, shape: 'open', fruit: 0 }
export const MAX_PETALS = 6

/**
 * Pose petal `k` of a flower at `pos`, facing along `dir`, into `o`.
 * open: a star that opens flat; bell: hangs down as a cup; spike: narrow
 * petals that stay pointing up. `tremble` is the wind's small turn.
 */
export function posePetal(o: THREE.Object3D, pos: THREE.Vector3, dir: THREE.Vector3, flower: FlowerStyle, k: number, open: number, turn: number, tremble: number, r: number) {
  o.position.copy(pos)
  o.quaternion.setFromUnitVectors(UP, dir)
  if (flower.shape === 'bell') o.rotateX(Math.PI)
  o.rotateY(turn + (k / flower.petals) * Math.PI * 2)
  if (flower.shape === 'bell') {
    o.rotateZ(Math.PI / 2 - 0.55 * open + tremble)
    o.scale.set(r * 1.1, r * 0.8, 1)
  } else if (flower.shape === 'spike') {
    o.rotateZ(Math.PI / 2 - 0.4 * open + tremble)
    o.scale.set(r * 1.6, r * 0.35, 1)
  } else {
    o.rotateZ((Math.PI / 2) * (1 - open) + 0.25 + tremble)
    o.scale.set(r, r, 1)
  }
  o.updateMatrix()
}

/** Does this tip bear a fruit instead of a flower? Deterministic per branch. */
export function bearsFruit(branchId: number, seed: number, share: number) {
  if (share <= 0) return false
  let h = (seed ^ Math.imul(branchId + 1, 0x9e3779b1)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0
  return (h >>> 8) / 0x1000000 < share
}

export interface PlantColors {
  /** Bark at the top (the base is `from`). */
  barkTop: THREE.Color
  /** Leaves: near the start colour, and toward the destination. */
  leafA: THREE.Color
  leafB: THREE.Color
  petal: THREE.Color
  fruit: THREE.Color
}

export const newPlantColors = (): PlantColors => ({
  barkTop: new THREE.Color(),
  leafA: new THREE.Color(),
  leafB: new THREE.Color(),
  petal: new THREE.Color(),
  fruit: new THREE.Color(),
})

/** A plant's colours from the scene's tokens and its tint (no tint: the old look). */
export function plantColors(tint: PlantTint | undefined, from: THREE.Color, to: THREE.Color, to2: THREE.Color, ink: THREE.Color, out: PlantColors) {
  const t = tint ?? { barkReach: 1, leafHue: 0, leafLight: 0, petalMix: 1, petalLift: 0.45 }
  out.barkTop.copy(from).lerp(to, t.barkReach)
  out.leafA.copy(from).offsetHSL(t.leafHue, 0, t.leafLight)
  out.leafB.copy(to).offsetHSL(t.leafHue, 0, t.leafLight)
  out.petal.copy(to).lerp(to2, t.petalMix).lerp(ink, t.petalLift)
  out.fruit.copy(to2).lerp(to, 0.5).offsetHSL(0, 0.05, -0.08)
  return out
}
