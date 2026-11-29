import * as THREE from 'three'

/** Affect coordinate in the circumplex plane, both axes in [-1, 1]. */
export interface TripPoint {
  valence: number
  arousal: number
}
export interface TripEndpoint {
  point: TripPoint
  label: string
}
export interface TripTelemetry {
  progress: number
  carrierHz: number
  beatHz: number
  band: string
  gapPct: number
}
export interface TripSceneOptions {
  reducedMotion?: boolean
  durationSec?: number
  onTelemetry?: (t: TripTelemetry) => void
}

const CYAN = new THREE.Color(0x35e0d0)
const AMBER = new THREE.Color(0xffb454)
const UP = new THREE.Vector3(0, 1, 0)
const SAMPLES = 300
const RINGS = 70
const LENGTH = 150

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const vec = (arr: THREE.Vector3[], i: number) => arr[i] as THREE.Vector3

function sample(arr: THREE.Vector3[], u: number, out: THREE.Vector3) {
  const x = Math.min(Math.max(u, 0), 0.9999) * SAMPLES
  const i = Math.floor(x)
  return out.copy(vec(arr, i)).lerp(vec(arr, i + 1), x - i)
}

/**
 * Same mapping as toneForPoint() in App.tsx. Replace with an import from
 * there once it is exported, so the visual and the audio can never disagree.
 */
export function toneForPoint(p: TripPoint) {
  return {
    carrierHz: Math.round(80 + ((p.valence + 1) / 2) * (500 - 80)),
    beatHz: Math.round((1 + ((p.arousal + 1) / 2) * (30 - 1)) * 2) / 2,
  }
}
export function bandForBeat(b: number) {
  return b < 4 ? 'Delta' : b < 8 ? 'Theta' : b < 13 ? 'Alpha' : b < 30 ? 'Beta' : 'Gamma'
}
export function quadrantFor(p: TripPoint) {
  return p.valence >= 0 ? (p.arousal >= 0 ? 'Excited' : 'Calm') : p.arousal >= 0 ? 'Tense' : 'Fatigued'
}

interface Beacon {
  group: THREE.Group
  ico: THREE.Mesh
  core: THREE.Mesh
  canvas: HTMLCanvasElement
  tex: THREE.CanvasTexture
  color: string
}

export class TripScene {
  private readonly canvas: HTMLCanvasElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(72, 1, 0.1, 700)
  private readonly clock = new THREE.Clock()
  private readonly reduced: boolean
  private readonly duration: number
  private readonly onTelemetry?: (t: TripTelemetry) => void

  private from: TripEndpoint = { point: { valence: -0.5, arousal: -0.5 }, label: 'Start' }
  private to: TripEndpoint = { point: { valence: 0.5, arousal: 0.5 }, label: 'End' }

  private readonly sp: THREE.Vector3[] = []
  private readonly st: THREE.Vector3[] = []
  private readonly sn: THREE.Vector3[] = []
  private readonly sb: THREE.Vector3[] = []
  private readonly rings: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>[] = []
  private readonly ringGeo = new THREE.TorusGeometry(1, 0.018, 6, 6)
  private readonly lineGeo = new THREE.BufferGeometry()
  private readonly grid: THREE.GridHelper
  private readonly beaconA: Beacon
  private readonly beaconB: Beacon

  private readonly pCount: number
  private readonly pPos: Float32Array
  private readonly pCol: Float32Array
  private readonly pGeo = new THREE.BufferGeometry()
  private readonly pT: number[] = []
  private readonly pAng: number[] = []
  private readonly pRad: number[] = []

  private raf = 0
  private disposed = false
  private playing = true
  private progress = 0
  private dir = 1
  private look = 1
  private yaw = 0
  private pitch = 0
  private dragging = false
  private lastX = 0
  private lastY = 0
  private time = 0
  private beatPhase = 0
  private teleClock = 0
  private readonly v1 = new THREE.Vector3()
  private readonly v2 = new THREE.Vector3()
  private readonly v3 = new THREE.Vector3()
  private readonly v4 = new THREE.Vector3()
  private readonly col = new THREE.Color()

  constructor(canvas: HTMLCanvasElement, opts: TripSceneOptions = {}) {
    this.canvas = canvas
    this.reduced = !!opts.reducedMotion
    this.duration = opts.durationSec ?? 34
    this.onTelemetry = opts.onTelemetry
    const lowPower = (navigator.hardwareConcurrency ?? 8) <= 4
    this.pCount = lowPower ? 800 : 1600
    this.pPos = new Float32Array(this.pCount * 3)
    this.pCol = new Float32Array(this.pCount * 3)

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    this.scene.background = new THREE.Color(0x05080f)
    this.scene.fog = new THREE.FogExp2(0x05080f, 0.011)

    for (let i = 0; i <= SAMPLES; i++) {
      this.sp.push(new THREE.Vector3())
      this.st.push(new THREE.Vector3())
      this.sn.push(new THREE.Vector3())
      this.sb.push(new THREE.Vector3())
    }

    // Floor grid and faint ceiling
    this.grid = new THREE.GridHelper(420, 70, 0x35e0d0, 0x16324a)
    this.grid.position.set(0, -13, -LENGTH / 2)
    const gm = this.grid.material as THREE.LineBasicMaterial
    gm.transparent = true
    gm.opacity = 0.28
    this.scene.add(this.grid)
    const roof = new THREE.GridHelper(420, 70, 0x35e0d0, 0x16324a)
    roof.position.set(0, 19, -LENGTH / 2)
    const rm = roof.material as THREE.LineBasicMaterial
    rm.transparent = true
    rm.opacity = 0.1
    this.scene.add(roof)

    // Starfield
    const stars = new Float32Array(900 * 3)
    for (let i = 0; i < 900; i++) {
      const r = 220 + Math.random() * 260
      const th = Math.random() * Math.PI * 2
      const ph = Math.acos(2 * Math.random() - 1)
      stars[i * 3] = r * Math.sin(ph) * Math.cos(th)
      stars[i * 3 + 1] = r * Math.cos(ph) * 0.6
      stars[i * 3 + 2] = -LENGTH / 2 + r * Math.sin(ph) * Math.sin(th)
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(stars, 3))
    this.scene.add(
      new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({ size: 1.4, color: 0x9fb4d6, fog: false, transparent: true, opacity: 0.7 }),
      ),
    )

    // Hexagonal rings
    for (let i = 0; i < RINGS; i++) {
      const m = new THREE.Mesh(
        this.ringGeo,
        new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
      )
      this.scene.add(m)
      this.rings.push(m)
    }

    // Trip line
    this.lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SAMPLES + 1) * 3), 3))
    this.lineGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array((SAMPLES + 1) * 3), 3))
    this.scene.add(
      new THREE.Line(
        this.lineGeo,
        new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
        }),
      ),
    )

    // Particles
    for (let i = 0; i < this.pCount; i++) {
      this.pT.push(Math.random())
      this.pAng.push(Math.random() * Math.PI * 2)
      this.pRad.push(0.25 + Math.random() * 0.75)
    }
    this.pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3))
    this.pGeo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3))
    this.scene.add(
      new THREE.Points(
        this.pGeo,
        new THREE.PointsMaterial({
          size: 0.32,
          vertexColors: true,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    )

    this.beaconA = this.makeBeacon(0x35e0d0)
    this.beaconB = this.makeBeacon(0xffb454)

    canvas.addEventListener('pointerdown', this.onDown)
    canvas.addEventListener('pointermove', this.onMove)
    canvas.addEventListener('pointerup', this.onUp)
    canvas.addEventListener('pointercancel', this.onUp)

    this.resize()
    this.setPoints(this.from, this.to)
    this.frame()
    void document.fonts?.ready.then(() => {
      if (!this.disposed) this.redrawLabels()
    })
  }

  // ---- public API
  setPoints(from: TripEndpoint, to: TripEndpoint) {
    this.from = from
    this.to = to
    this.buildPath()
    this.redrawLabels()
  }
  setPlaying(p: boolean) {
    this.playing = p
  }
  setProgress(p: number) {
    this.progress = Math.min(Math.max(p, 0), 1)
  }
  resize() {
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }
  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.canvas.removeEventListener('pointerdown', this.onDown)
    this.canvas.removeEventListener('pointermove', this.onMove)
    this.canvas.removeEventListener('pointerup', this.onUp)
    this.canvas.removeEventListener('pointercancel', this.onUp)
    this.scene.traverse((o) => {
      const obj = o as THREE.Mesh
      obj.geometry?.dispose()
      const mat = obj.material as THREE.Material | THREE.Material[] | undefined
      const mats = Array.isArray(mat) ? mat : mat ? [mat] : []
      for (const m of mats) {
        ;(m as THREE.SpriteMaterial).map?.dispose()
        m.dispose()
      }
    })
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }

  // ---- input
  private onDown = (e: PointerEvent) => {
    this.dragging = true
    this.lastX = e.clientX
    this.lastY = e.clientY
    this.canvas.setPointerCapture(e.pointerId)
  }
  private onMove = (e: PointerEvent) => {
    if (!this.dragging) return
    this.yaw -= (e.clientX - this.lastX) * 0.004
    this.pitch = Math.max(-1, Math.min(1, this.pitch - (e.clientY - this.lastY) * 0.004))
    this.lastX = e.clientX
    this.lastY = e.clientY
  }
  private onUp = () => {
    this.dragging = false
  }

  // ---- construction helpers
  private makeBeacon(color: number): Beacon {
    const group = new THREE.Group()
    const ico = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.2, 1),
      new THREE.MeshBasicMaterial({
        color,
        wireframe: true,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
      }),
    )
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.9, 16, 16),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending }),
    )
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 70, 6, 1, true),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 128
    const tex = new THREE.CanvasTexture(canvas)
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false }))
    sprite.scale.set(11, 2.75, 1)
    sprite.position.y = 4.6
    group.add(ico, core, beam, sprite)
    this.scene.add(group)
    return { group, ico, core, canvas, tex, color: '#' + new THREE.Color(color).getHexString() }
  }

  private drawLabel(b: Beacon, title: string, detail: string) {
    const x = b.canvas.getContext('2d')
    if (!x) return
    x.clearRect(0, 0, 512, 128)
    x.textAlign = 'center'
    x.fillStyle = b.color
    x.font = '600 46px "Space Grotesk", system-ui, sans-serif'
    x.fillText(title, 256, 58)
    x.fillStyle = '#e6edf7'
    x.font = '400 28px Inter, system-ui, sans-serif'
    x.fillText(detail, 256, 102)
    b.tex.needsUpdate = true
  }
  private redrawLabels() {
    for (const [b, e] of [
      [this.beaconA, this.from],
      [this.beaconB, this.to],
    ] as const) {
      const t = toneForPoint(e.point)
      this.drawLabel(b, `${e.label} · ${quadrantFor(e.point)}`, `${t.carrierHz} Hz carrier · ${t.beatHz} Hz beat`)
    }
  }

  private buildPath() {
    const A = this.from.point
    const B = this.to.point
    const gap = Math.hypot(A.valence - B.valence, A.arousal - B.arousal)
    const a = new THREE.Vector3(A.valence * 14, A.arousal * 8, 0)
    const b = new THREE.Vector3(B.valence * 14, B.arousal * 8, -LENGTH)
    const m1 = new THREE.Vector3(
      mix(a.x, b.x, 0.33) + Math.sin(1.3) * gap * 6,
      mix(a.y, b.y, 0.33) + Math.cos(0.7) * gap * 4,
      -LENGTH * 0.33,
    )
    const m2 = new THREE.Vector3(
      mix(a.x, b.x, 0.66) - Math.sin(0.9) * gap * 6,
      mix(a.y, b.y, 0.66) - Math.cos(1.1) * gap * 4,
      -LENGTH * 0.66,
    )
    const curve = new THREE.CatmullRomCurve3([a, m1, m2, b])
    const lp = this.lineGeo.attributes.position as THREE.BufferAttribute
    const lc = this.lineGeo.attributes.color as THREE.BufferAttribute
    for (let i = 0; i <= SAMPLES; i++) {
      const p = vec(this.sp, i).copy(curve.getPointAt(i / SAMPLES))
      const t = vec(this.st, i).copy(curve.getTangentAt(i / SAMPLES)).normalize()
      const n = vec(this.sn, i).crossVectors(t, UP).normalize()
      vec(this.sb, i).crossVectors(n, t)
      lp.setXYZ(i, p.x, p.y, p.z)
      this.col.copy(CYAN).lerp(AMBER, i / SAMPLES)
      lc.setXYZ(i, this.col.r, this.col.g, this.col.b)
    }
    lp.needsUpdate = true
    lc.needsUpdate = true
    this.rings.forEach((r, j) => {
      const t = 0.01 + (j / (RINGS - 1)) * 0.98
      const i = Math.round(t * SAMPLES)
      r.position.copy(vec(this.sp, i))
      r.lookAt(this.v1.copy(vec(this.sp, i)).add(vec(this.st, i)))
      r.userData.t = t
      r.material.color.copy(CYAN).lerp(AMBER, t)
    })
    this.beaconA.group.position.copy(vec(this.sp, 0))
    this.beaconB.group.position.copy(vec(this.sp, SAMPLES))
  }

  private tunnelRadius(u: number) {
    return 8 - 3 * ((mix(this.from.point.arousal, this.to.point.arousal, u) + 1) / 2)
  }

  // ---- loop
  private frame = () => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.frame)
    const dt = Math.min(this.clock.getDelta(), 0.05)
    this.time += dt
    const motion = this.reduced ? 0.35 : 1

    if (this.playing) {
      this.progress += (this.dir * dt) / this.duration
      if (this.progress >= 1) {
        this.progress = 1
        this.dir = -1
      } else if (this.progress <= 0) {
        this.progress = 0
        this.dir = 1
      }
    }
    this.look += (this.dir - this.look) * Math.min(dt * 2.5, 1)
    if (!this.dragging) {
      const k = 1 - Math.min(dt * 1.5, 1)
      this.yaw *= k
      this.pitch *= k
    }

    const p = this.progress
    const u = 0.02 + p * 0.9
    const tA = toneForPoint(this.from.point)
    const tB = toneForPoint(this.to.point)
    const carrier = mix(tA.carrierHz, tB.carrierHz, p)
    const beat = mix(tA.beatHz, tB.beatHz, p)
    this.beatPhase += dt * (0.4 + (beat / 30) * 2.6) * motion

    this.teleClock += dt
    if (this.teleClock > 0.1 && this.onTelemetry) {
      this.teleClock = 0
      this.onTelemetry({
        progress: p,
        carrierHz: Math.round(carrier),
        beatHz: Math.round(beat * 2) / 2,
        band: bandForBeat(beat),
        gapPct: Math.round(
          (Math.hypot(
            this.from.point.valence - this.to.point.valence,
            this.from.point.arousal - this.to.point.arousal,
          ) /
            2.83) *
            100,
        ),
      })
    }

    // Rings: a pulse wave travelling down the tunnel at the beat rate
    this.rings.forEach((r, j) => {
      const w = Math.sin(this.beatPhase * Math.PI * 2 - j * 0.42)
      r.scale.setScalar(this.tunnelRadius(r.userData.t as number) * (1 + 0.13 * w))
      r.material.opacity = 0.32 + 0.3 * (0.5 + 0.5 * w)
      r.rotateZ(dt * motion * (j % 2 ? 0.25 : -0.25))
    })

    // Particles stream along the tunnel
    const speed = (0.035 + 0.02 * ((mix(this.from.point.arousal, this.to.point.arousal, p) + 1) / 2)) * motion
    for (let q = 0; q < this.pCount; q++) {
      const uu = ((this.pT[q] as number) + this.time * speed) % 1
      sample(this.sp, uu, this.v1)
      sample(this.sn, uu, this.v2)
      sample(this.sb, uu, this.v3)
      const rad = this.tunnelRadius(uu) * (this.pRad[q] as number) * 0.95
      const ang = (this.pAng[q] as number) + this.time * 0.1 * motion
      const ca = Math.cos(ang) * rad
      const sa = Math.sin(ang) * rad
      this.pPos[q * 3] = this.v1.x + this.v2.x * ca + this.v3.x * sa
      this.pPos[q * 3 + 1] = this.v1.y + this.v2.y * ca + this.v3.y * sa
      this.pPos[q * 3 + 2] = this.v1.z + this.v2.z * ca + this.v3.z * sa
      this.col.copy(CYAN).lerp(AMBER, uu)
      this.pCol[q * 3] = this.col.r
      this.pCol[q * 3 + 1] = this.col.g
      this.pCol[q * 3 + 2] = this.col.b
    }
    ;(this.pGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true
    ;(this.pGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true

    ;[this.beaconA, this.beaconB].forEach((b, i) => {
      b.ico.rotation.x += dt * 0.5 * motion
      b.ico.rotation.y += dt * (i ? -0.7 : 0.7) * motion
      b.core.scale.setScalar(1 + 0.25 * Math.sin(this.beatPhase * Math.PI * 2 + i * 2))
    })
    if (!this.reduced) this.grid.position.z = -LENGTH / 2 + ((this.time * 6) % 6)

    // Camera rides the line, looking along the direction of travel
    sample(this.sp, u, this.v1)
    sample(this.st, u, this.v2).multiplyScalar(this.look)
    sample(this.sb, u, this.v3)
    this.camera.position.copy(this.v1).addScaledVector(this.v2, -5).addScaledVector(this.v3, 0.7)
    this.v4.copy(this.v1).addScaledVector(this.v2, 12)
    this.camera.up.set(0, 1, 0)
    this.camera.lookAt(this.v4)
    this.camera.rotateY(this.yaw)
    this.camera.rotateX(this.pitch)
    const fov = this.reduced ? 72 : 72 + beat * 0.15
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov
      this.camera.updateProjectionMatrix()
    }
    this.renderer.render(this.scene, this.camera)
  }
}
