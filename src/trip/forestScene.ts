/**
 * My forest in 3D (Three.js): every trip's plant, fully grown, standing
 * together on one ground. One renderer and one scene for the whole forest,
 * so it works on a phone whatever the number of plants (a WebGL context per
 * plant would hit the browser's limit of ~8–16).
 *
 * - The plants: the same shapes as the trip's Garden (garden.ts growPlan +
 *   gardenParts.ts), drawn grown at progress 1 with the trip's sound values
 *   (forest.ts). Leaves are filled in (in the trip they came with the notes),
 *   flowers open as far as the trip's bloom.
 * - Draw calls: one each for all bark, all leaves, all petals and all flower
 *   centres of the whole forest (instancing), one for the ground, one for the
 *   pollen. Geometry is built once; nothing is rebuilt per frame.
 * - Wind, as in the trip: a slow sway plus a small tremble of leaves, petals
 *   and twig tips (≤ 3 a second), done on the GPU (a few lines added to the
 *   materials' vertex shader), stronger toward the tops; no per-frame CPU work.
 * - Light, as in the trip: a sun circling slowly, a sky light that drifts
 *   between the forest's start and destination colours, and a rim light
 *   behind the plants (opposite the camera).
 * - Particles, as in the trip: rain streaks falling through the forest and
 *   pollen drifting up; on a night sky (the newest plant's landscape) no rain
 *   but still stars and fireflies that glow slowly.
 * - Mist: thin layers drifting near the ground, lit from the sun's side
 *   (mist.ts); its values follow the newest trip's sound (picture.ts forestMist…).
 * - Camera: circles the forest slowly; drag to turn, pinch or wheel to come
 *   closer. A tap on a plant reports which one (onPick).
 * - Battery: at most 30 frames a second, nothing drawn while the page is
 *   hidden, lower resolution on weak devices.
 *
 * The forest has no live sound, so the rest of its motion is a fixed, gentle drift
 * (FOREST below). Nothing flashes.
 */

import * as THREE from 'three'
import { TREE_LOOKS, TREES } from '../wiring/trees'
import { mulberry32 } from '../scape/random'
import { FOREST_GROWTH as G } from '../wiring/forestGrowth'
import { leafSlots, leafSwap, sameBranch, showsIn, type LeafSlot } from '../forest/growth'
import { createMist, type ForestAir } from './mist'
import { type TreeType, allowed, bloomAt, growPlan, type GardenForm } from './garden'
import {
  along,
  barkTexture,
  branchRadius,
  groundTexture,
  leafTexture,
  moteTexture,
  newFrame,
  petalTexture,
  placeBranch,
  STEPS,
  tipFraction,
  UP,
  type Frame,
  bearsFruit,
  DEFAULT_FLOWER,
  newPlantColors,
  plantColors,
  posePetal,
} from './gardenParts'

/** One plant, ready to draw (colours already resolved to hex). */
export interface ForestScenePlant {
  form: GardenForm
  seed: number
  branching: number
  open: number
  bloom: number
  leafSize: number
  /** Size × (a trip stopped early stands smaller), leaves × (busier music). */
  scale: number
  leafiness: number
  /** The entrance: the newest plant rises and glows; the others grow from their previous age; a tree rises from its bush. */
  anim?: { kind: 'new' } | { kind: 'grow'; scale0: number; prevForm: GardenForm } | { kind: 'rise' }
  /** A plant grown into a tree (its look: src/wiring/trees.ts); drawn over its bush. */
  tree?: TreeType
  /** A tap on it reports this index (a tree: its plant's). */
  pick?: number
  /** The brand's accent colour (a tree's accent petals). */
  accent?: string
  /** Where it stands on the ground. */
  x: number
  z: number
  /** Trunk colour (the trip's start), tip colour (its goal), second landscape colour, ink. */
  from: string
  to: string
  to2: string
  ink: string
  /** A night-sky landscape (stars, fireflies, no rain). */
  stars: boolean
}

export interface ForestSceneOptions {
  plants: ForestScenePlant[]
  /** Radius of the ground the plants stand on. */
  radius: number
  /** The mist (null: none). */
  air: ForestAir | null
  reducedMotion: boolean
  /** A tap on a plant: its index, or null for a tap on empty ground. */
  onPick?: (index: number | null) => void
}

export interface ForestScene {
  resize(): void
  dispose(): void
}

/** The forest's fixed motion and budgets. */
const FOREST = {
  /** Each plant drawn this much larger than in the trip (a trip plant is ~0.5 tall). */
  plantScale: 1.8,
  /** The trip's middling wind, light and particle values (gardenScene START), without a live sound. */
  flutter: 0.08,
  flutterHz: 1.4,
  light: 1,
  lightTurn: 0.02,
  /** One full sky-colour drift every ~5 minutes. */
  skyDriftHz: 0.0035,
  /** Rain drops per square unit of forest (the trip: 120 in its small air), capped. */
  rainDensity: 20,
  rainMax: 1500,
  rainSpeed: 1.4,
  rainSlant: 0.15,
  stars: 700,
  /** Bark a little thicker, to read from a distance. */
  barkScale: 1.4,
  /** Sway per (height in scene units)², and its speed. */
  sway: 0.012,
  swayHz: 0.09,
  /** Camera turns per second when nobody is touching it. */
  orbitHz: 0.006,
  /** Leaves and flowers a little larger than in the trip, to read from a distance. */
  leafScale: 1.35,
  flowerScale: 1.5,
  /** Camera height over its distance (lower = more among the plants). */
  camLift: 0.25,
  pollen: 260,
  maxFps: 30,
}

/** A colour that disappears on the dark ground falls back to ink. */
function visible(c: THREE.Color, ink: THREE.Color) {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 0.24 ? c.copy(ink) : c
}

/** Adds the forest wind to a material: sway grows with height², phase drifts across the ground. */
interface Wind {
  uTime: { value: number }
  uSway: { value: number }
  uFlutterT: { value: number }
  uFlutter: { value: number }
  /** Seconds since the entrance began (large: everything at rest, fully grown). */
  uGrowT: { value: number }
  uGlowColor: { value: THREE.Color }
}

/**
 * The entrance on the GPU (no per-frame rebuild): every instance carries its
 * plant's base and start scale, and time windows to appear in or fall in.
 */
const GROW_VERTEX = `
float growWin( vec2 w, float t ) { return w.y <= w.x ? 1.0 : smoothstep( w.x, w.y, t ); }
`

function addWind(mat: THREE.Material, uniforms: Wind) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader =
      'uniform float uTime;\nuniform float uSway;\nuniform float uFlutterT;\nuniform float uFlutter;\nuniform float uGrowT;\n' +
      'attribute vec4 aGrowBase;\nattribute vec2 aGrowWin;\nattribute vec2 aAppear;\nattribute vec2 aFall;\nattribute float aGlow;\nvarying float vGlow;\nvarying float vOwnGlow;\n' +
      GROW_VERTEX +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  vec3 inst = ( instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
  // Appear: grow out of its own point.
  mvPosition.xyz = inst + ( mvPosition.xyz - inst ) * growWin( aAppear, uGrowT );
  // Fall: drift down to the ground, shrinking away at the end.
  float fallT = aFall.y <= aFall.x ? 0.0 : smoothstep( aFall.x, aFall.y, uGrowT );
  mvPosition.xyz = inst + ( mvPosition.xyz - inst ) * ( 1.0 - 0.5 * fallT ) * ( 1.0 - smoothstep( 0.85, 1.0, fallT ) );
  mvPosition.y -= inst.y * fallT * fallT;
  mvPosition.x += 0.06 * sin( fallT * 7.0 + inst.z * 13.0 ) * fallT;
  // The plant: from its previous size to now, about its base.
  float plantS = mix( aGrowBase.w, 1.0, growWin( aGrowWin, uGrowT ) );
  mvPosition.xyz = aGrowBase.xyz + ( mvPosition.xyz - aGrowBase.xyz ) * plantS;
  // One soft rise and fade of light on the newest plant (never a flash).
  // aGlow > 1: a light of its own (the spirit tree), always on.
  vOwnGlow = max( aGlow - 1.0, 0.0 );
  vGlow = min( aGlow, 1.0 ) * step( aGlow, 1.0 ) * smoothstep( 0.0, ${G.glowUp.toFixed(2)}, uGrowT ) * ( 1.0 - smoothstep( ${G.glowFade[0].toFixed(2)}, ${G.glowFade[1].toFixed(2)}, uGrowT ) );
#else
  vGlow = 0.0;
  vOwnGlow = 0.0;
#endif
float windH = max( mvPosition.y, 0.0 );
float windP = uTime + dot( mvPosition.xz, vec2( 0.9, 0.6 ) );
// Sway ∝ height² for a small plant, ∝ height for a giant (old trees bend little).
float windB = windH * min( windH, 2.0 );
mvPosition.x += uSway * windB * sin( windP );
mvPosition.z += 0.4 * uSway * windB * sin( windP * 1.3 + 1.7 );
float tremble = uFlutter * 0.012 * windH * sin( uFlutterT + dot( mvPosition.xyz, vec3( 23.0, 17.0, 19.0 ) ) );
mvPosition.x += tremble;
mvPosition.y += 0.5 * tremble;
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`,
      )
    shader.fragmentShader =
      'uniform vec3 uGlowColor;\nvarying float vGlow;\nvarying float vOwnGlow;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * 0.45 * uGlowColor + vOwnGlow * diffuseColor.rgb;',
      )
  }
}

/** Per-instance growth for the entrance (see growShader). */
interface Grow {
  /** The plant's base on the ground (it scales about it), and its start scale ÷ final scale. */
  base: THREE.Vector3
  s0: number
  /** Seconds: the plant's scale-up; this instance's appearing; its falling (a leaf or petal). */
  grow: readonly [number, number]
  appear: readonly [number, number]
  fall: readonly [number, number]
  glow: number
}

interface Item {
  m: THREE.Matrix4
  c: THREE.Color
  g: Grow
}

interface Built {
  segments: Item[]
  leaves: Item[]
  petals: Item[]
  centres: Item[]
  /** Pick point: the middle of each plant, in world space. */
  mids: THREE.Vector3[]
  tallest: number
}

const NONE = [0, 0] as const

/** Every plant's instances, in world space, at their current age (and how they got there). */
function buildForest(plants: ForestScenePlant[]): Built {
  const out: Built = { segments: [], leaves: [], petals: [], centres: [], mids: [], tallest: 0.3 }
  const dummy = new THREE.Object3D()
  const place = new THREE.Matrix4()
  const pa = new THREE.Vector3()
  const pb = new THREE.Vector3()
  const pd = new THREE.Vector3()
  const tmp = new THREE.Vector3()
  const from = new THREE.Color()
  const colors = newPlantColors()
  const to = new THREE.Color()
  const to2 = new THREE.Color()
  const ink = new THREE.Color()
  const world = (local: THREE.Matrix4) => new THREE.Matrix4().multiplyMatrices(place, local)

  for (const p of plants) {
    const plan = growPlan(p.form, p.seed)
    const rng = mulberry32(p.seed ^ 0x5bd1e995)
    ink.set(p.ink)
    visible(from.set(p.from), ink)
    visible(to.set(p.to), ink)
    visible(to2.set(p.to2), ink)
    plantColors(p.form.tint, from, to, to2, ink, colors)
    // A tree: its own bark, leaves and petals, shifted from the plant's colours.
    const look = p.tree ? TREE_LOOKS[p.tree] : null
    if (look) {
      from.lerp(ink, look.barkInk).multiplyScalar(1 - look.barkDark)
      colors.barkTop.lerp(ink, look.barkInk).multiplyScalar(1 - look.barkDark)
      colors.leafA.lerp(colors.leafB, look.leafTo).offsetHSL(look.leafHue, 0, look.leafLight)
      colors.leafB.offsetHSL(look.leafHue, 0, look.leafLight)
      if (look.accentPetals && p.accent) colors.petal.set(p.accent)
      else colors.petal.copy(to).lerp(to2, 0.4).offsetHSL(look.petalHue, 0.1, 0)
      colors.petal.lerp(ink, look.petalInk)
    }
    // aGlow > 1: a light of its own (see the shader).
    const ownGlow = look && look.glow > 0 ? 1 + look.glow : 0
    const barkGlow = look && look.barkGlow > 0 ? 1 + look.barkGlow : ownGlow
    const base = new THREE.Vector3(p.x, 0, p.z)
    place.compose(base, new THREE.Quaternion().setFromAxisAngle(UP, rng() * Math.PI * 2), new THREE.Vector3().setScalar(FOREST.plantScale * p.scale))

    // The entrance: the newest plant rises and glows; the others grow from their previous age.
    const anim = p.anim
    const isNew = anim?.kind === 'new'
    const isRise = anim?.kind === 'rise'
    const prevPlan = anim?.kind === 'grow' ? growPlan(anim.prevForm, p.seed) : null
    const shows = showsIn(plan, p.branching, allowed)
    const prevShows = prevPlan ? showsIn(prevPlan, p.branching, allowed) : shows
    /** Was this branch there before the newest trip? */
    const was = (id: number) => !prevPlan || (sameBranch(prevPlan[id], plan[id]) && prevShows(id))
    const grow = (appear: readonly [number, number] = NONE, fall: readonly [number, number] = NONE, glow = isNew ? 1 : ownGlow): Grow => ({
      base,
      s0: anim?.kind === 'grow' ? anim.scale0 : 1,
      grow: anim?.kind === 'grow' ? G.othersGrow : NONE,
      appear,
      fall,
      glow,
    })
    let top = 0.05
    // The newest plant rises in newIn; a tree rises from its bush while the others grow.
    const [w0, w1, wLen] = isRise ? [G.othersGrow[0], G.othersGrow[1] - 0.5, 1.2] : [G.newIn[0], G.newIn[1], 0.45]
    const risesAt = (y: number) => {
      const t0 = w0 + (w1 - w0 - wLen) * Math.min(1, y / Math.max(0.2, top))
      return [t0, t0 + wLen] as const
    }
    const rises = isNew || isRise

    // Branches: the grown plant, with only the branches the trip's sound let in.
    const frames: Frame[] = plan.map(newFrame)
    const hasChild = new Uint8Array(plan.length)
    const hadChild = new Uint8Array(plan.length)
    for (const b of plan) {
      if (b.parent >= 0 && !frames[b.parent].live) continue
      if (!allowed(b, p.branching)) continue
      placeBranch(b, frames, p.form, p.open, 0)
      frames[b.id].live = true
      if (b.parent >= 0) {
        hasChild[b.parent] = 1
        if (was(b.id)) hadChild[b.parent] = 1
      }
      along(frames[b.id], 1, pa, tmp)
      if (pa.y > top) top = pa.y
    }
    const segStart = out.segments.length
    for (const b of plan) {
      const fr = frames[b.id]
      if (!fr.live) continue
      const r0 = branchRadius(b) * FOREST.barkScale
      const tipFrac = tipFraction(b, p.form)
      const sprouts = !was(b.id)
      along(fr, 0, pa, tmp)
      // Fewer pieces for twigs (a year's wood is ~300 plants: the bark is most of the vertices).
      // A tree's limbs too: its trunk carries the curve, its crown is read as a whole.
      const steps = b.depth === 0 || (b.depth === 1 && !look) ? STEPS : b.depth === 1 || (b.depth === 2 && b.length > 0.12) ? 2 : 1
      for (let j = 0; j < steps; j++) {
        along(fr, (j + 1) / steps, pb, tmp)
        const r = r0 * (1 - (1 - tipFrac) * ((j + 0.5) / steps))
        dummy.position.copy(pa).add(pb).multiplyScalar(0.5)
        dummy.quaternion.setFromUnitVectors(UP, tmp.copy(pb).sub(pa).normalize())
        dummy.scale.set(r, Math.max(1e-4, pa.distanceTo(pb)), r)
        dummy.updateMatrix()
        // A new branch level grows out piece by piece, never pops in.
        const step = (G.sproutIn[1] - G.sproutIn[0] - 0.6) / steps
        const appear = rises ? risesAt(dummy.position.y) : sprouts ? ([G.sproutIn[0] + j * step, G.sproutIn[0] + j * step + 0.6] as const) : NONE
        out.segments.push({ m: world(dummy.matrix), c: from.clone().lerp(colors.barkTop, Math.min(1, dummy.position.y / Math.max(0.2, top))), g: grow(appear, NONE, isNew ? 1 : barkGlow) })
        pa.copy(pb)
      }
    }
    const height = top * FOREST.plantScale * p.scale
    out.mids.push(new THREE.Vector3(p.x, height * 0.5, p.z))
    if (height > out.tallest) out.tallest = height
    if (out.segments.length === segStart) continue

    // Leaves: a budget per plant, tips first. When the plant grows past it,
    // inner leaves fall while new ones open at the new tips (same count).
    if (p.form.leaf !== 'none') {
      const cap = Math.round((look ? TREES.leafCap : G.leafCap) * p.leafiness)
      const perBranch = look ? look.leavesPerBranch : G.leavesPerBranch
      const now = leafSlots(plan, (id) => frames[id].live, cap, perBranch)
      const before = prevPlan ? leafSlots(prevPlan, (id) => was(id) && frames[id].live, cap, perBranch) : now
      const swap = leafSwap(before, now)
      const put = (slot: LeafSlot, g: Grow) => {
        const lr = mulberry32((p.seed ^ Math.imul(slot.branch + 1, 0x9e3779b1) ^ Math.imul(slot.k + 1, 0x85ebca6b)) >>> 0)
        along(frames[slot.branch], 0.3 + 0.7 * lr(), pa, pd)
        dummy.position.copy(pa)
        dummy.quaternion.setFromUnitVectors(UP, pd)
        dummy.rotateY(lr() * Math.PI * 2)
        dummy.rotateZ(0.55)
        dummy.rotateX(0.5)
        const s = 0.03 * FOREST.leafScale * (0.7 + 0.5 * lr()) * (look ? look.leafSize * TREES.leafScale * Math.sqrt(p.leafSize) : p.leafSize)
        if (p.form.leaf === 'long') dummy.scale.set(s * 3.4, s * 0.6, 1)
        else if (p.form.leaf === 'needle') dummy.scale.set(s * 2, s * 0.18, 1)
        else if (p.form.leaf === 'fan') dummy.scale.set(s * 1.5, s * 1.4, 1)
        else if (p.form.leaf === 'frond') dummy.scale.set(s * 3, s * 0.3, 1)
        else dummy.scale.set(s * 1.7, s, 1)
        dummy.updateMatrix()
        out.leaves.push({ m: world(dummy.matrix), c: lr() < 0.35 ? colors.leafA.clone() : colors.leafB.clone().lerp(to2, lr()), g })
      }
      for (const slot of swap.stay) put(slot, grow(rises ? risesAt(0.8 * top) : NONE))
      for (const slot of swap.fall) put(slot, grow(NONE, G.leafFall))
      for (const slot of swap.sprout) put(slot, grow(G.leafSprout))
    }

    // Flowers (or fruit) at the tips, open as far as the trip's bloom. Tips that
    // grew a new level drop their petals; the new tips flower.
    const open = bloomAt(1, p.bloom)
    if (open > 0.02) {
      const flower = p.form.flower ?? DEFAULT_FLOWER
      const petal = colors.petal.clone()
      const flowerCap = look ? look.flowers : G.flowerCap
      const tipsNow = plan.filter((b) => frames[b.id].live && !hasChild[b.id]).slice(0, flowerCap)
      const tipsBefore = prevPlan ? plan.filter((b) => frames[b.id].live && was(b.id) && !hadChild[b.id]).slice(0, flowerCap) : tipsNow
      const nowIds = new Set(tipsNow.map((b) => b.id))
      const beforeIds = new Set(tipsBefore.map((b) => b.id))
      const tips = [...tipsNow, ...tipsBefore.filter((b) => !nowIds.has(b.id))]
      for (const b of tips) {
        const g = !nowIds.has(b.id) ? grow(NONE, G.leafFall) : !beforeIds.has(b.id) ? grow(G.leafSprout) : grow(rises ? risesAt(top) : NONE)
        along(frames[b.id], 1, pa, pd)
        const r = 0.05 * FOREST.flowerScale * open * (look ? TREES.leafScale : 1)
        const turn = (b.id * 1.7) % (Math.PI * 2)
        const fruit = bearsFruit(b.id, p.seed, flower.fruit)
        if (!fruit) {
          for (let k = 0; k < flower.petals; k++) {
            posePetal(dummy, pa, pd, flower, k, open, turn, 0, r)
            out.petals.push({ m: world(dummy.matrix), c: petal, g })
          }
        }
        dummy.position.copy(pa)
        dummy.quaternion.identity()
        dummy.scale.setScalar(Math.max(0.002, r * (fruit ? (look ? 0.25 : 0.45) : 0.22)))
        dummy.updateMatrix()
        out.centres.push({ m: world(dummy.matrix), c: fruit ? colors.fruit.clone() : ink.clone(), g })
      }
    }
  }
  return out
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, items: Item[]) {
  const n = Math.max(1, items.length)
  const baseA = new Float32Array(n * 4)
  const growA = new Float32Array(n * 2)
  const appearA = new Float32Array(n * 2)
  const fallA = new Float32Array(n * 2)
  const glowA = new Float32Array(n)
  const mesh = new THREE.InstancedMesh(geo, mat, n)
  items.forEach((it, i) => {
    mesh.setMatrixAt(i, it.m)
    mesh.setColorAt(i, it.c)
    baseA.set([it.g.base.x, it.g.base.y, it.g.base.z, it.g.s0], i * 4)
    growA.set(it.g.grow, i * 2)
    appearA.set(it.g.appear, i * 2)
    fallA.set(it.g.fall, i * 2)
    glowA[i] = it.g.glow
  })
  geo.setAttribute('aGrowBase', new THREE.InstancedBufferAttribute(baseA, 4))
  geo.setAttribute('aGrowWin', new THREE.InstancedBufferAttribute(growA, 2))
  geo.setAttribute('aAppear', new THREE.InstancedBufferAttribute(appearA, 2))
  geo.setAttribute('aFall', new THREE.InstancedBufferAttribute(fallA, 2))
  geo.setAttribute('aGlow', new THREE.InstancedBufferAttribute(glowA, 1))
  mesh.count = items.length
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  // Bounds come from the base geometry, not the spread-out instances: never cull.
  mesh.frustumCulled = false
  return mesh
}

export function createForestScene(canvas: HTMLCanvasElement, options: ForestSceneOptions): ForestScene {
  const { plants, radius } = options
  const lowPower = (navigator.hardwareConcurrency ?? 8) <= 4
  const motion = options.reducedMotion ? 0.35 : 1
  const rng = mulberry32(0xf0e57)

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, alpha: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 1.5))
  renderer.setClearColor(0x000000, 0)
  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0x032201, 0.6 / Math.max(3, radius * 2.2))
  const camera = new THREE.PerspectiveCamera(40, 1, 0.02, 80)
  // far is set once the plants are built (a year's wood is far larger than a week's).

  const ink = new THREE.Color(plants[0]?.ink ?? '#f0f4ed')
  const night = Boolean(plants[plants.length - 1]?.stars)
  // The forest's two sky colours: the mean of its start colours and of its destination colours.
  const skyFrom = new THREE.Color(0, 0, 0)
  const skyTo = new THREE.Color(0, 0, 0)
  for (const p of plants) {
    skyFrom.add(visible(new THREE.Color(p.from), ink))
    skyTo.add(visible(new THREE.Color(p.to), ink))
  }
  if (plants.length > 0) {
    skyFrom.multiplyScalar(1 / plants.length)
    skyTo.multiplyScalar(1 / plants.length)
  } else {
    skyFrom.set(0x50808e)
    skyTo.set(0xb8fe1e)
  }
  const tint = new THREE.Color()
  // Lights: sky + circling sun + rim behind the plants.
  const hemi = new THREE.HemisphereLight(0xf0f4ed, 0x183516, 1.7)
  const sun = new THREE.DirectionalLight(0xf0f4ed, 1.3)
  const rim = new THREE.DirectionalLight(skyTo.clone().lerp(ink, 0.3), 0.9)
  scene.add(hemi, sun, rim)

  const wind: Wind = {
    uTime: { value: 0 },
    uSway: { value: FOREST.sway * motion },
    uFlutterT: { value: 0 },
    uFlutter: { value: FOREST.flutter * motion },
    // The entrance plays once, and not with reduced motion.
    uGrowT: { value: !options.reducedMotion && plants.some((p) => p.anim) ? 0 : 1e4 },
    uGlowColor: { value: ink.clone() },
  }
  const barkTex = barkTexture(rng)
  const leafTex = leafTexture()
  const petalTex = petalTexture()
  const moteTex = moteTexture()
  const groundTex = groundTexture(rng)
  const barkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.95, metalness: 0 })
  const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.7 })
  const petalMat = new THREE.MeshStandardMaterial({
    map: petalTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    roughness: 0.5,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.18,
  })
  const centreMat = new THREE.MeshStandardMaterial({ roughness: 0.6 })
  for (const m of [barkMat, leafMat, petalMat, centreMat]) addWind(m, wind)

  const built = buildForest(plants)
  const barkGeo = new THREE.CylinderGeometry(0.82, 1, 1, 6, 1, true)
  const leafGeo = new THREE.PlaneGeometry(1, 1)
  leafGeo.translate(0.5, 0, 0)
  const petalGeo = new THREE.PlaneGeometry(1, 0.5)
  petalGeo.translate(0.5, 0, 0)
  scene.add(
    instanced(barkGeo, barkMat, built.segments),
    instanced(leafGeo, leafMat, built.leaves),
    instanced(petalGeo, petalMat, built.petals),
    instanced(new THREE.IcosahedronGeometry(1, 0), centreMat, built.centres),
  )

  // Ground: one mossy disc under the whole forest.
  groundTex.wrapS = groundTex.wrapT = THREE.ClampToEdgeWrapping
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(radius + 0.8, 64),
    new THREE.MeshStandardMaterial({ map: groundTex, transparent: true, depthWrite: false, roughness: 1 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.renderOrder = -2 // under the mist
  scene.add(ground)

  // Its own random numbers: the rain and pollen stay where they were.
  const mist = options.air && options.air.forestMist > 0
    ? createMist({ air: options.air, radius, tallest: built.tallest, motion, layers: lowPower ? 3 : 5, rng: mulberry32(0x3157) })
    : null
  const mistColor = new THREE.Color()
  if (mist) scene.add(mist.mesh)

  const particleScale = lowPower ? 0.5 : 1
  const height = built.tallest * 1.6 + 0.4
  const airRadius = radius + 0.5

  // Night sky: still stars around and above.
  if (night) {
    const pts = new Float32Array(FOREST.stars * 3)
    for (let i = 0; i < FOREST.stars; i++) {
      const th = rng() * Math.PI * 2
      const ph = Math.acos(rng() * 0.9)
      const r = radius * 2.6 + 6 + rng() * 4
      pts[i * 3] = r * Math.sin(ph) * Math.cos(th)
      pts[i * 3 + 1] = r * Math.cos(ph)
      pts[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3))
    scene.add(new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.05, color: ink, fog: false, transparent: true, opacity: 0.45 })))
  }

  // Rain: one line buffer, two points per drop, through the whole forest (none on a night sky).
  const drops = night ? 0 : Math.min(FOREST.rainMax, Math.round(Math.PI * airRadius * airRadius * FOREST.rainDensity * particleScale))
  const rainPos = new Float32Array(Math.max(1, drops) * 6)
  const rainX = new Float32Array(drops)
  const rainY = new Float32Array(drops)
  const rainZ = new Float32Array(drops)
  const rainV = new Float32Array(drops)
  for (let i = 0; i < drops; i++) {
    const a = rng() * Math.PI * 2
    const r = Math.sqrt(rng()) * airRadius
    rainX[i] = Math.cos(a) * r
    rainZ[i] = Math.sin(a) * r
    rainY[i] = rng() * height
    rainV[i] = 0.75 + 0.5 * rng()
  }
  const rainGeo = new THREE.BufferGeometry()
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3).setUsage(THREE.DynamicDrawUsage))
  rainGeo.setDrawRange(0, drops * 2)
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: ink, transparent: true, opacity: 0.28, depthWrite: false }))
  rain.frustumCulled = false
  scene.add(rain)

  // Pollen drifting up through the forest; fireflies on a night sky.
  const motes = Math.round(FOREST.pollen * particleScale)
  const pollenBase = new Float32Array(motes * 3)
  const pollenPhase = new Float32Array(motes)
  for (let i = 0; i < motes; i++) {
    const a = rng() * Math.PI * 2
    const r = Math.sqrt(rng()) * (radius + 0.5)
    pollenBase[i * 3] = Math.cos(a) * r
    pollenBase[i * 3 + 1] = rng() * height
    pollenBase[i * 3 + 2] = Math.sin(a) * r
    pollenPhase[i] = rng() * Math.PI * 2
  }
  const pollenPos = new Float32Array(motes * 3)
  const pollenGeo = new THREE.BufferGeometry()
  pollenGeo.setAttribute('position', new THREE.BufferAttribute(pollenPos, 3).setUsage(THREE.DynamicDrawUsage))
  const pollenMat = new THREE.PointsMaterial({
    map: moteTex,
    size: night ? 0.05 : 0.03,
    transparent: true,
    opacity: night ? 0.9 : 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    // Pollen: pale destination colour; fireflies: the destination colour itself.
    color: night ? skyTo.clone() : skyTo.clone().lerp(ink, 0.5),
  })
  const pollen = new THREE.Points(pollenGeo, pollenMat)
  pollen.frustumCulled = false
  scene.add(pollen)

  // Camera: orbit (auto, or dragged), zoom between a close look and the whole forest.
  const far = Math.max(2.2, radius * 2.1 + built.tallest)
  camera.far = Math.max(80, far * 2 + radius * 2 + built.tallest * 3)
  camera.near = Math.max(0.02, camera.far / 20000)
  camera.updateProjectionMatrix()
  const near = Math.max(0.9, built.tallest * 1.2)
  // The entrance starts facing the newest plant (it stands on the forest's edge).
  const newest = plants.find((p) => p.anim?.kind === 'new')
  const facing = Boolean(newest) && !options.reducedMotion
  // Seen from outside the forest, looking in past the new plant (the wood behind it).
  let orbit = newest && facing ? Math.atan2(newest.z, newest.x) : 0.6
  let dist = Math.min(far, Math.max(near, radius * 0.5 + 1.2))
  // After the entrance the camera stays outside the new plant, so it ends in view, the wood behind it.
  if (newest && facing) dist = Math.min(far, Math.max(dist, Math.hypot(newest.x, newest.z) + 2.2))
  // The entrance camera: framed on the new plant, then easing back to the whole wood while it grows.
  const newMid = newest ? built.mids[plants.indexOf(newest)] : undefined
  const focus = new THREE.Vector3()
  let lastTouch = -Infinity
  let release = 0
  let time = 0
  let rise = 0
  let sunAngle = rng() * Math.PI * 2
  let last = performance.now()
  let acc = 0
  let raf = 0
  let disposed = false

  // Pointers: one finger turns, two pinch; a short tap picks a plant.
  const pointers = new Map<number, { x: number; y: number }>()
  let downAt = { x: 0, y: 0, t: 0 }
  let moved = 0
  let pinch = 0
  function onDown(e: PointerEvent) {
    canvas.setPointerCapture?.(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.size === 1) {
      downAt = { x: e.clientX, y: e.clientY, t: performance.now() }
      moved = 0
    }
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()]
      pinch = Math.hypot(a.x - b.x, a.y - b.y)
    }
    lastTouch = time
  }
  function onMove(e: PointerEvent) {
    const prev = pointers.get(e.pointerId)
    if (!prev) return
    const next = { x: e.clientX, y: e.clientY }
    pointers.set(e.pointerId, next)
    lastTouch = time
    if (pointers.size === 1) {
      const dx = next.x - prev.x
      moved += Math.abs(dx) + Math.abs(next.y - prev.y)
      orbit += (dx / Math.max(200, canvas.clientWidth)) * Math.PI
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      if (pinch > 0) dist = Math.min(far, Math.max(near, dist * (pinch / Math.max(1, d))))
      pinch = d
      moved += 100
    }
  }
  function onUp(e: PointerEvent) {
    const was = pointers.size
    pointers.delete(e.pointerId)
    if (was === 1 && moved < 10 && performance.now() - downAt.t < 500) pick(e.clientX, e.clientY)
  }
  function onWheel(e: WheelEvent) {
    e.preventDefault()
    dist = Math.min(far, Math.max(near, dist * (1 + Math.sign(e.deltaY) * 0.1)))
    lastTouch = time
  }
  const projected = new THREE.Vector3()
  function pick(clientX: number, clientY: number) {
    if (!options.onPick) return
    const rect = canvas.getBoundingClientRect()
    let best: number | null = null
    let bestD = Math.max(36, rect.width * 0.08)
    built.mids.forEach((m, i) => {
      projected.copy(m).project(camera)
      if (projected.z > 1) return
      const x = rect.left + ((projected.x + 1) / 2) * rect.width
      const y = rect.top + ((1 - projected.y) / 2) * rect.height
      const d = Math.hypot(x - clientX, y - clientY)
      if (d < bestD) {
        bestD = d
        best = i
      }
    })
    options.onPick(best === null ? null : (plants[best].pick ?? best))
  }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onUp)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.style.touchAction = 'none'

  function draw(dt: number) {
    time += dt
    if (wind.uGrowT.value < 60) wind.uGrowT.value += dt
    wind.uTime.value += dt * motion * FOREST.swayHz * Math.PI * 2
    wind.uFlutterT.value += dt * motion * Math.min(3, FOREST.flutterHz) * Math.PI * 2
    sunAngle += dt * motion * FOREST.lightTurn
    // Auto-orbit, resuming gently a few seconds after the last touch.
    const idle = Math.min(1, Math.max(0, (time - lastTouch - 4) / 3))
    orbit += dt * motion * FOREST.orbitHz * Math.PI * 2 * idle
    rise += dt * motion * 0.03
    for (let i = 0; i < motes; i++) {
      const o = i * 3
      const ph = pollenPhase[i]
      pollenPos[o] = pollenBase[o] + 0.08 * Math.sin(time * 0.3 + ph)
      pollenPos[o + 1] = (pollenBase[o + 1] + rise * (0.6 + 0.4 * Math.sin(ph))) % height
      pollenPos[o + 2] = pollenBase[o + 2] + 0.08 * Math.cos(time * 0.27 + ph * 1.3)
    }
    ;(pollenGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true
    if (night) pollenMat.opacity = 0.55 + 0.35 * (0.5 + 0.5 * Math.sin(time * 0.6)) // slow glow, ~0.1 Hz

    // Rain falling through the forest.
    if (drops > 0) {
      const fall = FOREST.rainSpeed * motion * dt
      const slant = Math.tan(FOREST.rainSlant)
      const len = 0.04 + 0.03 * FOREST.rainSpeed
      for (let i = 0; i < drops; i++) {
        rainY[i] -= fall * rainV[i]
        rainX[i] += fall * rainV[i] * slant
        if (rainY[i] < 0) {
          rainY[i] += height
          rainX[i] -= slant * height
        }
        if (rainX[i] > airRadius) rainX[i] -= airRadius * 2
        const o = i * 6
        rainPos[o] = rainX[i]
        rainPos[o + 1] = rainY[i]
        rainPos[o + 2] = rainZ[i]
        rainPos[o + 3] = rainX[i] - slant * len
        rainPos[o + 4] = rainY[i] + len
        rainPos[o + 5] = rainZ[i]
      }
      ;(rainGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true
    }

    // Light: a circling sun; the sky drifts slowly between the forest's start and destination colours.
    tint.copy(skyFrom).lerp(skyTo, 0.5 + 0.5 * Math.sin(time * FOREST.skyDriftHz * Math.PI * 2))
    hemi.color.copy(ink).lerp(tint, 0.35)
    hemi.intensity = 1.6 * FOREST.light
    sun.color.copy(ink).lerp(tint, 0.2)
    sun.intensity = 1.3 * FOREST.light
    sun.position.set(Math.cos(sunAngle) * 6, 6 + Math.sin(sunAngle * 0.7), Math.sin(sunAngle) * 6)
    mist?.update(dt, sun.position, mistColor.copy(ink).lerp(tint, 0.45))
    rim.intensity = 0.9 * FOREST.light
    rim.position.set(-Math.cos(orbit) * 6, built.tallest + 1.5, -Math.sin(orbit) * 6)

    const lookY = built.tallest * 0.45
    // 1 while the new plant rises, easing to 0 (the whole forest) as the others grow.
    const t = wind.uGrowT.value
    // It stays at 0.35 after an entrance (the new plant in the picture, the wood behind it)
    // until the first touch, which hands the whole forest to the person within a second or so.
    if (lastTouch > -Infinity) release = Math.min(1, release + dt * 0.8)
    const w = facing && newMid ? (1 - release) * Math.max(0.35, 1 - THREE.MathUtils.smoothstep(t, G.othersGrow[0], G.othersGrow[1])) : 0
    const d = w > 0 ? THREE.MathUtils.lerp(dist, Math.max(0.9, (newMid?.y ?? 0.4) * 4 + 0.8), w) : dist
    focus.set((newMid?.x ?? 0) * w, THREE.MathUtils.lerp(lookY, newMid?.y ?? lookY, w), (newMid?.z ?? 0) * w)
    // Zoomed out, the camera rises to look over the young edge into the old giants.
    const lift = FOREST.camLift + 0.3 * THREE.MathUtils.clamp((d - near) / Math.max(1e-3, far - near), 0, 1)
    camera.position.set(focus.x + Math.cos(orbit) * d, focus.y + d * lift, focus.z + Math.sin(orbit) * d)
    camera.lookAt(focus)
    renderer.render(scene, camera)
  }

  function frame() {
    if (disposed) return
    raf = requestAnimationFrame(frame)
    const now = performance.now()
    const dt = Math.min((now - last) / 1000, 0.1)
    last = now
    if (document.hidden) return
    acc += dt
    if (acc < 1 / FOREST.maxFps - 0.002) return
    draw(Math.min(acc, 0.1))
    acc = 0
  }

  const api: ForestScene = {
    resize() {
      const w = canvas.clientWidth || window.innerWidth
      const h = canvas.clientHeight || window.innerHeight
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      canvas.removeEventListener('wheel', onWheel)
      scene.traverse((o) => {
        const obj = o as THREE.Mesh
        obj.geometry?.dispose()
        const mat = obj.material as THREE.Material | THREE.Material[] | undefined
        for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) m.dispose()
      })
      mist?.dispose()
      for (const t of [barkTex, leafTex, petalTex, moteTex, groundTex]) t.dispose()
      renderer.dispose()
    },
  }

  api.resize()
  frame()
  return api
}
