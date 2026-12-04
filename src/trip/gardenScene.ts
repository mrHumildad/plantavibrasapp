/**
 * Garden view in 3D (Three.js): the plant of garden.ts grows through the trip
 * while the camera slowly circles it.
 *
 * - Branches: tapered tubes with a procedural bark texture, tinted from the
 *   start colour at the ground to the destination colour at the tips.
 * - Leaves: textured (veins, soft edge), one per pad note at the height that
 *   matches the note; they unfurl over gardenLeafFade (≥ 0.4 s), at most
 *   maxEventsPerSecond (≤ 3) a second.
 * - Flowers: five soft petals per tip, opening through the arrival.
 * - Wind: a slow sway (gardenSway) plus a small tremble of leaves, petals and
 *   twig tips (gardenFlutter, ≤ 3 a second: motion, never a flash).
 * - Light: a sun that circles slowly, a sky light tinted from the start colour
 *   to the destination colour along the trip, and a rim light behind the
 *   plant in the destination colour. Strength from gardenLight.
 * - Rain: streaks falling past the plant (gardenRain, speed, slant). On a
 *   night sky no rain: still stars instead.
 * - Pollen: soft motes drifting up (gardenPollen); fireflies on a night sky.
 * - Ground: a mossy disc; a guide line for climbers.
 * - Camera: orbits at gardenOrbitHz and keeps the whole plant in view.
 *
 * Performance: one draw call each for branches, leaves, petals, flower
 * centres, rain and pollen (instancing / single buffers); no allocation per
 * frame (pooled vectors); fewer particles on weak devices; and if frames get
 * slow the resolution and particle counts step down on their own.
 *
 * Every size, speed and colour shift comes from VisualParams (src/wiring/picture.ts).
 * Nothing follows the binaural beat; nothing flashes.
 */

import * as THREE from 'three'
import type { NoteEvent } from '../audio/layers/padLayer'
import { mulberry32, type Rng } from '../scape/random'
import { allowed, bloomAt, grownAt, growPlan, leafBranch, type Branch, type GardenForm } from './garden'
import { createRateLimiter, MAX_EVENTS_PER_SECOND, MIN_FADE_IN_SECONDS, type VisualParams } from './visualMap'

export interface GardenScene {
  setParams(v: VisualParams): void
  /** 0…1 along the whole trip (session clock). */
  setProgress(progress: number): void
  setColors(from: string, to: string, ink: string, to2?: string): void
  setPlaying(playing: boolean): void
  note(e: NoteEvent): void
  resize(): void
  dispose(): void
}

export interface GardenOptions {
  form: GardenForm
  seed: number
  reducedMotion: boolean
  maxEventsPerSecond?: number
  glowCap?: number
  stars?: boolean
}

type GardenKey = Extract<keyof VisualParams, `garden${string}`> | 'starAlpha'
type Look = Pick<VisualParams, GardenKey>

/** Until the first sound arrives: middling values. */
const START: Look = {
  gardenBranching: 0.5,
  gardenOpen: 1,
  gardenSway: 0.03,
  gardenSwayHz: 0.08,
  gardenLeafSize: 1,
  gardenLeafFade: 1,
  gardenBloom: 0.7,
  gardenOrbitHz: 0.02,
  gardenFlutter: 0.08,
  gardenFlutterHz: 1.4,
  gardenRain: 120,
  gardenRainSpeed: 1.4,
  gardenRainSlant: 0.15,
  gardenPollen: 60,
  gardenPollenDrift: 0.02,
  gardenLight: 1,
  gardenLightTurn: 0.02,
  starAlpha: 0.4,
}

const STEPS = 4
const MAX_LEAVES = 220
const MAX_FLOWERS = 60
const PETALS = 5
const LEAF_FADE_OUT = 3
/** Trunk radius per px of the form's thickness (plant height ≈ 1). */
const RADIUS_PER_PX = 0.002
/** Rain and pollen live in a cylinder around the plant. */
const AIR_RADIUS = 1.4
const AIR_HEIGHT = 1.8

interface Leaf {
  branch: number
  t: number
  az: number
  size: number
  born: number
  fade: number
  color: THREE.Color
  dying?: number
}

/** One branch's placement this frame (pooled: one per branch, reused). */
interface Frame {
  live: boolean
  base: THREE.Vector3
  dir: THREE.Vector3
  axis: THREE.Vector3
  curve: number
  length: number
}

const UP = new THREE.Vector3(0, 1, 0)
const X = new THREE.Vector3(1, 0, 0)
const WIND_AXIS = new THREE.Vector3(0, 0, 1)
const ease = (t: number) => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

/* ── Procedural textures (seeded, no image files) ──────────────────────── */

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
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
function barkTexture(rng: Rng) {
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
function leafTexture() {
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
function petalTexture() {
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
function moteTexture() {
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
function groundTexture(rng: Rng) {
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

/* ── The scene ──────────────────────────────────────────────────────────── */

export function createGardenScene(canvas: HTMLCanvasElement, options: GardenOptions): GardenScene {
  const form = options.form
  const plan = growPlan(form, options.seed)
  const rng = mulberry32(options.seed ^ 0x9e3779b9)
  const allow = createRateLimiter(Math.min(MAX_EVENTS_PER_SECOND, options.maxEventsPerSecond ?? MAX_EVENTS_PER_SECOND))
  const glowCap = Math.min(1, Math.max(0, options.glowCap ?? 1))
  const motion = options.reducedMotion ? 0.35 : 1
  const night = Boolean(options.stars)
  const lowPower = (navigator.hardwareConcurrency ?? 8) <= 4

  // Quality: weak devices start lower; slow frames step it down further (never up again this trip).
  const maxRatio = Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 1.75)
  let pixelRatio = maxRatio
  let particleScale = lowPower ? 0.5 : 1
  let slowFor = 0
  let frameEma = 1 / 60

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, alpha: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(pixelRatio)
  renderer.setClearColor(0x000000, 0)
  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0x032201, 0.18)
  const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 50)

  // Lights: sky + circling sun + rim behind the plant.
  const hemi = new THREE.HemisphereLight(0xf0f4ed, 0x183516, 2.1)
  const sun = new THREE.DirectionalLight(0xf0f4ed, 1.4)
  const rim = new THREE.DirectionalLight(0xb8fe1e, 0.8)
  scene.add(hemi, sun, rim)

  // Textures and materials.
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
    emissiveIntensity: 0.18 * glowCap,
  })
  const centreMat = new THREE.MeshStandardMaterial({ roughness: 0.6 })

  // Branches: one instanced tube segment per step of every branch.
  const segments = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.82, 1, 1, 8, 1), barkMat, plan.length * STEPS)
  segments.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  scene.add(segments)

  const leafGeo = new THREE.PlaneGeometry(1, 1)
  leafGeo.translate(0.5, 0, 0)
  const leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, MAX_LEAVES)
  leafMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  scene.add(leafMesh)

  const petalGeo = new THREE.PlaneGeometry(1, 0.5)
  petalGeo.translate(0.5, 0, 0)
  const petalMesh = new THREE.InstancedMesh(petalGeo, petalMat, MAX_FLOWERS * PETALS)
  petalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  scene.add(petalMesh)
  const centreMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), centreMat, MAX_FLOWERS)
  centreMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  scene.add(centreMesh)
  // Instanced bounds are computed once (possibly while empty) and would cull a
  // growing plant: skip culling, it is always in front of the camera anyway.
  for (const m of [segments, leafMesh, petalMesh, centreMesh]) m.frustumCulled = false

  // Ground disc.
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(0.9, 48),
    new THREE.MeshStandardMaterial({ map: groundTex, transparent: true, depthWrite: false, roughness: 1 }),
  )
  ground.rotation.x = -Math.PI / 2
  scene.add(ground)

  // A climber's guide line.
  const guideMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.18 })
  if (form.climb) {
    const guide = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 1.1, 4), guideMat)
    guide.position.set(0.02, 0.55, 0)
    scene.add(guide)
  }

  // Night sky: still stars around and above.
  const starMat = new THREE.PointsMaterial({ size: 0.012, color: 0xf0f4ed, fog: false, transparent: true, opacity: START.starAlpha })
  if (night) {
    const pts = new Float32Array(500 * 3)
    for (let i = 0; i < 500; i++) {
      const th = rng() * Math.PI * 2
      const ph = Math.acos(rng() * 0.9)
      const r = 4 + rng() * 3
      pts[i * 3] = r * Math.sin(ph) * Math.cos(th)
      pts[i * 3 + 1] = r * Math.cos(ph)
      pts[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3))
    scene.add(new THREE.Points(geo, starMat))
  }

  // Rain: one line buffer, two points per drop (no rain on a night sky).
  const RAIN_MAX = night ? 0 : 600
  const rainPos = new Float32Array(Math.max(1, RAIN_MAX) * 6)
  const rainX = new Float32Array(RAIN_MAX)
  const rainY = new Float32Array(RAIN_MAX)
  const rainZ = new Float32Array(RAIN_MAX)
  const rainV = new Float32Array(RAIN_MAX)
  for (let i = 0; i < RAIN_MAX; i++) {
    const a = rng() * Math.PI * 2
    const r = Math.sqrt(rng()) * AIR_RADIUS
    rainX[i] = Math.cos(a) * r
    rainZ[i] = Math.sin(a) * r
    rainY[i] = rng() * AIR_HEIGHT
    rainV[i] = 0.75 + 0.5 * rng()
  }
  const rainGeo = new THREE.BufferGeometry()
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3).setUsage(THREE.DynamicDrawUsage))
  rainGeo.setDrawRange(0, 0)
  const rainMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.32, depthWrite: false })
  const rain = new THREE.LineSegments(rainGeo, rainMat)
  rain.frustumCulled = false
  scene.add(rain)

  // Pollen / fireflies: one point buffer drifting up through the air.
  const POLLEN_MAX = 200
  const pollenPos = new Float32Array(POLLEN_MAX * 3)
  const pollenBase = new Float32Array(POLLEN_MAX * 3)
  const pollenPhase = new Float32Array(POLLEN_MAX)
  for (let i = 0; i < POLLEN_MAX; i++) {
    const a = rng() * Math.PI * 2
    const r = 0.15 + Math.sqrt(rng()) * (AIR_RADIUS - 0.3)
    pollenBase[i * 3] = Math.cos(a) * r
    pollenBase[i * 3 + 1] = rng() * AIR_HEIGHT * 0.8
    pollenBase[i * 3 + 2] = Math.sin(a) * r
    pollenPhase[i] = rng() * Math.PI * 2
  }
  const pollenGeo = new THREE.BufferGeometry()
  pollenGeo.setAttribute('position', new THREE.BufferAttribute(pollenPos, 3).setUsage(THREE.DynamicDrawUsage))
  pollenGeo.setDrawRange(0, 0)
  const pollenMat = new THREE.PointsMaterial({
    map: moteTex,
    size: night ? 0.035 : 0.022,
    transparent: true,
    opacity: night ? 0.9 : 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const pollen = new THREE.Points(pollenGeo, pollenMat)
  pollen.frustumCulled = false
  scene.add(pollen)

  let look: Look = { ...START }
  let progress = 0
  let shown = 0
  let playing = false
  let swayPhase = 0
  let flutterPhase = 0
  let pollenRise = 0
  let sunAngle = rng() * Math.PI * 2
  let orbit = rng() * Math.PI * 2
  let camRadius = 1.2
  let camTargetY = 0.25
  let time = 0
  let last = performance.now()
  let raf = 0
  let disposed = false
  const from = new THREE.Color(0x50808e)
  const to = new THREE.Color(0xb8fe1e)
  const to2 = new THREE.Color(0xb8fe1e)
  const ink = new THREE.Color(0xf0f4ed)
  const petalColor = new THREE.Color()
  const leaves: Leaf[] = []
  const startedAt = new Map<number, number>()
  // Pools: one frame per branch, reused every frame.
  const frames: Frame[] = plan.map(() => ({
    live: false,
    base: new THREE.Vector3(),
    dir: new THREE.Vector3(),
    axis: new THREE.Vector3(),
    curve: 0,
    length: 0,
  }))
  const grown = new Float32Array(plan.length)
  const hasChild = new Uint8Array(plan.length)
  const heights: { id: number; height: number }[] = plan.map((b) => ({ id: b.id, height: 0 }))
  let heightCount = 0
  let plantTop = 0.3

  const dummy = new THREE.Object3D()
  const zero = new THREE.Matrix4().makeScale(0, 0, 0)
  const col = new THREE.Color()
  const tint = new THREE.Color()
  const pa = new THREE.Vector3()
  const pb = new THREE.Vector3()
  const pd = new THREE.Vector3()
  const tmp = new THREE.Vector3()
  const step = new THREE.Vector3()
  const e1 = new THREE.Vector3()
  const e2 = new THREE.Vector3()

  /** Point and direction at fraction f (0…1 of full length) along a branch. */
  function along(fr: Frame, f: number, outPos: THREE.Vector3, outDir: THREE.Vector3) {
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

  /** A unit vector perpendicular to d, turned by `az` around it. */
  function sideAxis(d: THREE.Vector3, az: number, out: THREE.Vector3) {
    e1.crossVectors(d, Math.abs(d.y) < 0.9 ? UP : X).normalize()
    e2.crossVectors(d, e1).normalize()
    return out.copy(e1).multiplyScalar(Math.cos(az)).addScaledVector(e2, Math.sin(az)).normalize()
  }

  function growth(b: Branch, parentGrown: number) {
    let started = startedAt.get(b.id)
    if (started === undefined) {
      const ready = shown >= b.born && allowed(b, look.gardenBranching) && (b.parent < 0 || parentGrown >= b.start)
      if (!ready) return 0
      started = Math.max(b.born, shown)
      startedAt.set(b.id, started)
    }
    return grownAt(b, shown, started)
  }

  /**
   * Under ~24 fps for 3 s: lower the resolution, then the particles. (30 fps is
   * fine: phones in low-power mode cap there, and that must not cost quality.)
   */
  function adaptQuality(dt: number) {
    frameEma += (dt - frameEma) * 0.05
    slowFor = frameEma > 1 / 24 ? slowFor + dt : 0
    if (slowFor < 3) return
    slowFor = 0
    if (pixelRatio > 1) {
      pixelRatio = Math.max(1, pixelRatio * 0.8)
      renderer.setPixelRatio(pixelRatio)
      api.resize()
    } else if (particleScale > 0.25) {
      particleScale *= 0.5
    }
  }

  function frame() {
    if (disposed) return
    raf = requestAnimationFrame(frame)
    const now = performance.now()
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now
    time += dt
    adaptQuality(dt)
    const pace = motion * (playing ? 1 : 0.25)
    swayPhase += dt * pace * look.gardenSwayHz * Math.PI * 2
    flutterPhase += dt * pace * Math.min(3, look.gardenFlutterHz) * Math.PI * 2
    orbit += dt * pace * look.gardenOrbitHz * Math.PI * 2
    sunAngle += dt * pace * look.gardenLightTurn
    pollenRise += dt * pace * look.gardenPollenDrift
    shown += (progress - shown) * Math.min(dt * 2, 1)
    const flutter = look.gardenFlutter * motion

    // Branches, parents first (growPlan's order).
    const depthMax = Math.max(1, form.depth - 1)
    let top = 0.05
    let reach = 0.05
    let seg = 0
    heightCount = 0
    hasChild.fill(0)
    for (const b of plan) {
      const fr = frames[b.id]
      const parentLive = b.parent < 0 || frames[b.parent].live
      const g = parentLive ? growth(b, b.parent < 0 ? 1 : grown[b.parent]) : 0
      grown[b.id] = g
      fr.live = g > 0
      if (!fr.live) {
        for (let j = 0; j < STEPS; j++) segments.setMatrixAt(seg++, zero)
        continue
      }
      if (b.parent >= 0) hasChild[b.parent] = 1
      const depthK = (b.depth + 1) / (depthMax + 1)
      // Slow sway, plus a small tremble that grows toward the thin tips.
      const sway =
        look.gardenSway * form.swayScale * Math.sin(swayPhase + b.depth * 0.7 + b.id * 0.3) * depthK +
        flutter * 0.12 * depthK * depthK * Math.sin(flutterPhase + b.id * 1.9)
      const straight = form.climb && b.depth === 0
      if (b.parent < 0) {
        fr.base.set(0, 0, 0)
        sideAxis(UP, b.azimuth, fr.axis)
        fr.dir.copy(UP).applyAxisAngle(fr.axis, straight ? 0 : b.angle)
      } else {
        along(frames[b.parent], b.start, fr.base, pd)
        sideAxis(pd, b.azimuth, fr.axis)
        fr.dir.copy(pd).applyAxisAngle(fr.axis, b.angle * look.gardenOpen)
      }
      fr.dir.applyAxisAngle(WIND_AXIS, sway).normalize()
      fr.curve = straight ? 0 : form.curve
      fr.length = b.length

      // Tube segments with a taper along the branch.
      const r0 = Math.max(0.0012, b.width * RADIUS_PER_PX)
      const tipFrac = b.depth + 1 >= form.depth ? 0.35 : 0.7
      along(fr, 0, pa, tmp)
      for (let j = 0; j < STEPS; j++) {
        along(fr, (g * (j + 1)) / STEPS, pb, tmp)
        const len = pa.distanceTo(pb)
        const r = r0 * (1 - (1 - tipFrac) * ((j + 0.5) / STEPS)) * (0.5 + 0.5 * g)
        dummy.position.copy(pa).add(pb).multiplyScalar(0.5)
        dummy.quaternion.setFromUnitVectors(UP, tmp.copy(pb).sub(pa).normalize())
        dummy.scale.set(r, Math.max(1e-4, len), r)
        dummy.updateMatrix()
        segments.setMatrixAt(seg, dummy.matrix)
        col.copy(from).lerp(to, Math.min(1, dummy.position.y / 0.8))
        segments.setColorAt(seg, col)
        seg++
        if (pb.y > top) top = pb.y
        const h = Math.hypot(pb.x, pb.z)
        if (h > reach) reach = h
        pa.copy(pb)
      }
      along(fr, g * 0.5, pa, tmp)
      heights[heightCount].id = b.id
      heights[heightCount].height = pa.y
      heightCount++
    }
    segments.instanceMatrix.needsUpdate = true
    if (segments.instanceColor) segments.instanceColor.needsUpdate = true
    plantTop = top
    for (let i = 0; i < heightCount; i++) heights[i].height = Math.min(1, heights[i].height / Math.max(0.05, plantTop))

    // Leaves: unfurl in, tremble in the wind, shrink away when there are too many.
    for (let i = leaves.length - 1; i >= 0; i--) {
      const l = leaves[i]
      if (l.dying !== undefined && time - l.dying > LEAF_FADE_OUT) leaves.splice(i, 1)
    }
    let li = 0
    if (form.leaf !== 'none') {
      for (const l of leaves) {
        const fr = frames[l.branch]
        if (!fr.live || li >= MAX_LEAVES) continue
        along(fr, Math.min(l.t, grown[l.branch]), pa, pd)
        const inT = ease((time - l.born) / l.fade)
        const outT = l.dying === undefined ? 1 : 1 - ease((time - l.dying) / LEAF_FADE_OUT)
        const s = l.size * look.gardenLeafSize * inT * outT
        dummy.position.copy(pa)
        dummy.quaternion.setFromUnitVectors(UP, pd)
        dummy.rotateY(l.az)
        dummy.rotateZ(0.55 + flutter * 0.4 * Math.sin(flutterPhase * 1.3 + l.az * 5))
        dummy.rotateX(0.5 + flutter * Math.sin(flutterPhase + l.az * 7))
        if (form.leaf === 'long') dummy.scale.set(s * 3.4, s * 0.6, 1)
        else if (form.leaf === 'needle') dummy.scale.set(s * 2, s * 0.18, 1)
        else dummy.scale.set(s * 1.7, s, 1)
        dummy.updateMatrix()
        leafMesh.setMatrixAt(li, dummy.matrix)
        leafMesh.setColorAt(li, l.color)
        li++
      }
    }
    leafMesh.count = li
    leafMesh.instanceMatrix.needsUpdate = true
    if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true

    // Flowers at the grown tips (petals tremble a little too).
    const open = bloomAt(shown, look.gardenBloom)
    let fi = 0
    if (open > 0) {
      for (const b of plan) {
        if (fi >= MAX_FLOWERS) break
        if (!frames[b.id].live || hasChild[b.id] || grown[b.id] < 0.99) continue
        along(frames[b.id], 1, pa, pd)
        const r = 0.05 * open
        const turn = (b.id * 1.7) % (Math.PI * 2)
        for (let p = 0; p < PETALS; p++) {
          dummy.position.copy(pa)
          dummy.quaternion.setFromUnitVectors(UP, pd)
          dummy.rotateY(turn + (p / PETALS) * Math.PI * 2)
          // Closed: petals point along the stem; open: they spread out.
          dummy.rotateZ((Math.PI / 2) * (1 - open) + 0.25 + flutter * 0.3 * Math.sin(flutterPhase + b.id + p))
          dummy.scale.set(r, r, 1)
          dummy.updateMatrix()
          petalMesh.setMatrixAt(fi * PETALS + p, dummy.matrix)
          petalMesh.setColorAt(fi * PETALS + p, petalColor)
        }
        dummy.position.copy(pa)
        dummy.quaternion.identity()
        dummy.scale.setScalar(Math.max(0.002, r * 0.22))
        dummy.updateMatrix()
        centreMesh.setMatrixAt(fi, dummy.matrix)
        centreMesh.setColorAt(fi, ink)
        fi++
      }
    }
    petalMesh.count = fi * PETALS
    centreMesh.count = fi
    petalMesh.instanceMatrix.needsUpdate = true
    centreMesh.instanceMatrix.needsUpdate = true
    if (petalMesh.instanceColor) petalMesh.instanceColor.needsUpdate = true
    if (centreMesh.instanceColor) centreMesh.instanceColor.needsUpdate = true

    // Rain past the plant.
    const drops = Math.min(RAIN_MAX, Math.round(look.gardenRain * particleScale))
    if (drops > 0) {
      const fall = look.gardenRainSpeed * pace * dt
      const slant = Math.tan(look.gardenRainSlant)
      const len = 0.04 + 0.03 * look.gardenRainSpeed
      for (let i = 0; i < drops; i++) {
        rainY[i] -= fall * rainV[i]
        rainX[i] += fall * rainV[i] * slant
        if (rainY[i] < 0) {
          rainY[i] += AIR_HEIGHT
          rainX[i] -= slant * AIR_HEIGHT
        }
        if (rainX[i] > AIR_RADIUS) rainX[i] -= AIR_RADIUS * 2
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
    rainGeo.setDrawRange(0, drops * 2)

    // Pollen drifting up and around (fireflies at night).
    const motes = Math.min(POLLEN_MAX, Math.round(look.gardenPollen * particleScale))
    for (let i = 0; i < motes; i++) {
      const o = i * 3
      const ph = pollenPhase[i]
      pollenPos[o] = pollenBase[o] + 0.06 * Math.sin(time * 0.3 + ph)
      pollenPos[o + 1] = (pollenBase[o + 1] + pollenRise * (0.6 + 0.4 * Math.sin(ph))) % (AIR_HEIGHT * 0.8)
      pollenPos[o + 2] = pollenBase[o + 2] + 0.06 * Math.cos(time * 0.27 + ph * 1.3)
    }
    ;(pollenGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true
    pollenGeo.setDrawRange(0, motes)
    if (night) pollenMat.opacity = 0.55 + 0.35 * (0.5 + 0.5 * Math.sin(time * 0.6)) // slow glow, ~0.1 Hz

    // Light: a circling sun; sky tinted from the start colour to the destination colour along the trip.
    const light = look.gardenLight
    tint.copy(from).lerp(to, shown)
    hemi.color.copy(ink).lerp(tint, 0.35)
    hemi.intensity = 1.6 * light
    sun.color.copy(ink).lerp(tint, 0.2)
    sun.intensity = 1.3 * light
    sun.position.set(Math.cos(sunAngle) * 2, 2.2 + 0.4 * Math.sin(sunAngle * 0.7), Math.sin(sunAngle) * 2)
    rim.intensity = 0.9 * light * (0.6 + 0.4 * glowCap)
    rim.position.set(-Math.cos(orbit) * 2, plantTop + 0.6, -Math.sin(orbit) * 2)

    // Camera: circles the plant and keeps it all in view (38° lens) as it grows.
    const size = Math.max(plantTop, reach * 1.6, 0.2)
    camRadius += (0.5 + 2.2 * size - camRadius) * Math.min(1, dt * 0.8)
    camTargetY += (plantTop * 0.48 - camTargetY) * Math.min(1, dt * 0.8)
    camera.position.set(
      Math.cos(orbit) * camRadius,
      camTargetY + camRadius * 0.22 + 0.03 * Math.sin(time * 0.05),
      Math.sin(orbit) * camRadius,
    )
    camera.lookAt(0, camTargetY, 0)
    renderer.render(scene, camera)
  }

  /** A colour that disappears on the dark ground (night sky's palette) falls back to ink. */
  const visible = (c: THREE.Color) => (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 0.24 ? c.copy(ink) : c)

  const api: GardenScene = {
    setParams(v) {
      look = {
        gardenBranching: v.gardenBranching,
        gardenOpen: v.gardenOpen,
        gardenSway: v.gardenSway,
        gardenSwayHz: v.gardenSwayHz,
        gardenLeafSize: v.gardenLeafSize,
        gardenLeafFade: Math.max(MIN_FADE_IN_SECONDS, v.gardenLeafFade),
        gardenBloom: v.gardenBloom,
        gardenOrbitHz: v.gardenOrbitHz,
        gardenFlutter: v.gardenFlutter,
        gardenFlutterHz: Math.min(3, v.gardenFlutterHz),
        gardenRain: v.gardenRain,
        gardenRainSpeed: v.gardenRainSpeed,
        gardenRainSlant: v.gardenRainSlant,
        gardenPollen: v.gardenPollen,
        gardenPollenDrift: v.gardenPollenDrift,
        gardenLight: v.gardenLight,
        gardenLightTurn: v.gardenLightTurn,
        starAlpha: v.starAlpha,
      }
      starMat.opacity = look.starAlpha
    },
    setProgress(p) {
      progress = Math.min(Math.max(p, 0), 1)
    },
    setColors(fromHex, toHex, inkHex, to2Hex) {
      ink.set(inkHex)
      visible(from.set(fromHex))
      visible(to.set(toHex))
      visible(to2.set(to2Hex ?? toHex))
      // Petals: the landscape's second colour lifted toward ink, so dark tokens (olive) still read.
      petalColor.copy(to2).lerp(ink, 0.45)
      centreMat.color.copy(ink)
      guideMat.color.copy(ink)
      starMat.color.copy(ink)
      rainMat.color.copy(ink)
      rim.color.copy(to).lerp(ink, 0.3)
      // Pollen: pale destination colour; fireflies: the destination colour itself.
      pollenMat.color.copy(night ? to : tint.copy(to).lerp(ink, 0.5))
    },
    setPlaying(p) {
      playing = p
    },
    note(e) {
      if (!playing || form.leaf === 'none' || !allow(time)) return
      const range = Math.max(1, e.high - e.low)
      const id = leafBranch(heights.slice(0, heightCount), Math.min(1, Math.max(0, (e.midi - e.low) / range)))
      if (id === null) return
      leaves.push({
        branch: id,
        t: 0.25 + 0.75 * rng(),
        az: rng() * Math.PI * 2,
        size: 0.03 * (0.6 + 0.6 * e.velocity),
        born: time,
        fade: look.gardenLeafFade,
        color: e.layer === 'a' ? from.clone() : to.clone().lerp(to2, rng()),
      })
      let alive = 0
      for (const l of leaves) if (l.dying === undefined) alive++
      if (alive > MAX_LEAVES - 20) {
        const oldest = leaves.find((l) => l.dying === undefined)
        if (oldest) oldest.dying = time
      }
    },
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
      scene.traverse((o) => {
        const obj = o as THREE.Mesh
        obj.geometry?.dispose()
        const mat = obj.material as THREE.Material | THREE.Material[] | undefined
        for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) m.dispose()
      })
      for (const t of [barkTex, leafTex, petalTex, moteTex, groundTex]) t.dispose()
      renderer.dispose()
    },
  }

  api.resize()
  frame()
  return api
}
