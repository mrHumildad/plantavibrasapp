/**
 * Ground mist for My forest (Three.js): a few thin see-through layers near the
 * ground, one draw call. The noise is one small tiling texture made once, read
 * twice per pixel, so it stays cheap on a phone.
 *
 * How thick, how fast and how lit it is come from the sound (picture.ts:
 * forestMist, forestMistDrift, forestMistGlow). Here is only its structure.
 */

import * as THREE from 'three'
import type { VisualParams } from '../wiring/visuals'

/** The sound's values for the forest's air. */
export type ForestAir = Pick<VisualParams, 'forestMist' | 'forestMistDrift' | 'forestMistGlow'>

export interface Mist {
  mesh: THREE.Mesh
  /** Advance by dt seconds, lit from the sun's side. */
  update(dt: number, sun: THREE.Vector3, color: THREE.Color): void
  dispose(): void
}

const NOISE_SIZE = 128

/** Soft tiling noise, 0 … 1: four octaves of smoothed random grids that wrap around. */
export function mistNoise(rng: () => number, size = NOISE_SIZE): Float32Array {
  const out = new Float32Array(size * size)
  let total = 0
  for (let octave = 0; octave < 4; octave++) {
    const cells = 4 << octave
    const weight = 0.5 ** octave
    total += weight
    const grid = Float32Array.from({ length: cells * cells }, () => rng())
    const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)]
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * cells
        const gy = (y / size) * cells
        const ix = Math.floor(gx)
        const iy = Math.floor(gy)
        const fx = (gx - ix) ** 2 * (3 - 2 * (gx - ix))
        const fy = (gy - iy) ** 2 * (3 - 2 * (gy - iy))
        const low = at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx
        const high = at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx
        out[y * size + x] += weight * (low * (1 - fy) + high * fy)
      }
    }
  }
  return out.map((v) => v / total)
}

function noiseTexture(rng: () => number) {
  const data = Uint8Array.from(mistNoise(rng), (v) => Math.round(v * 255))
  const tex = new THREE.DataTexture(data, NOISE_SIZE, NOISE_SIZE, THREE.RedFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

const VERTEX = `
attribute float aLayer;
varying vec3 vWorld;
varying vec2 vDisc;
varying float vLayer;
void main() {
  vDisc = position.xz;
  vLayer = aLayer;
  vWorld = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4( vWorld, 1.0 );
}`

const FRAGMENT = `
uniform sampler2D uNoise;
uniform vec3 uColor;
uniform vec2 uSun;
uniform float uScale;
uniform float uDrift;
uniform float uMist;
uniform float uGlow;
uniform float uGap;
uniform mat4 uViewProjection;
varying vec3 vWorld;
varying vec2 vDisc;
varying float vLayer;
void main() {
  vec2 p = vWorld.xz * uScale + vLayer * vec2( 0.37, 0.61 );
  // Two noises sliding past each other: the banks change shape as they drift.
  float a = texture2D( uNoise, p + uDrift * vec2( 1.0, 0.25 ) ).r;
  float b = texture2D( uNoise, p * 1.7 + uDrift * vec2( -0.4, 0.8 ) ).r;
  float bank = smoothstep( 0.36, 0.68, 0.6 * a + 0.4 * b );
  float edge = 1.0 - smoothstep( 0.55, 1.0, length( vDisc ) );
  // A layer seen edge-on, or right at the camera, fades out instead of showing as a line.
  vec3 toEye = cameraPosition - vWorld;
  float away = length( toEye );
  float flatOn = smoothstep( 0.02, 0.25, abs( toEye.y ) / away ) * smoothstep( 0.2, 1.2, away );
  float lit = 0.5 + 0.5 * dot( vDisc, uSun );
  float alpha = uMist * bank * edge * flatOn * ( 1.0 - 0.7 * vLayer );
  gl_FragColor = vec4( uColor * ( 0.45 + uGlow * lit ), alpha );
  #include <colorspace_fragment>
  // Each pixel stands at its own height within the gap to the next layer, so a
  // trunk sinks into the mist softly instead of being cut by a line per layer.
  float grain = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) + vLayer * 2.7 );
  float slope = toEye.y / away;
  float rise = ( grain - 0.5 ) * uGap / ( slope < 0.0 ? min( slope, -0.1 ) : max( slope, 0.1 ) );
  vec4 clip = uViewProjection * vec4( vWorld + toEye / away * min( rise, away * 0.5 ), 1.0 );
  gl_FragDepth = clamp( 0.5 + 0.5 * clip.z / clip.w, 0.0, 1.0 );
}`

export function createMist(o: { air: ForestAir; radius: number; tallest: number; motion: number; layers: number; rng: () => number }): Mist {
  const { air, layers } = o
  const top = 0.15 + 0.2 * o.tallest
  // Unit discs stacked from the ground up (drawn in that order: the camera looks from above).
  const disc = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2)
  const points = disc.attributes.position
  const index = disc.index!
  const pos = new Float32Array(points.count * layers * 3)
  const layer = new Float32Array(points.count * layers)
  const order: number[] = []
  for (let l = 0; l < layers; l++) {
    const h = layers > 1 ? l / (layers - 1) : 0
    for (let i = 0; i < points.count; i++) {
      const k = l * points.count + i
      pos.set([points.getX(i), 0.04 + h * top, points.getZ(i)], k * 3)
      layer[k] = h
    }
    for (let i = 0; i < index.count; i++) order.push(index.getX(i) + l * points.count)
  }
  disc.dispose()
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aLayer', new THREE.BufferAttribute(layer, 1))
  geo.setIndex(order)

  const noise = noiseTexture(o.rng)
  const uniforms = {
    uNoise: { value: noise },
    uColor: { value: new THREE.Color() },
    uSun: { value: new THREE.Vector2(1, 0) },
    // Banks grow with the wood, so a year's forest is not covered in small spots.
    uScale: { value: 0.16 / Math.sqrt(Math.max(1, o.radius / 2)) },
    uDrift: { value: 0 },
    // The layers add up: each one carries its share.
    uMist: { value: 1 - (1 - air.forestMist) ** (1 / Math.max(1, layers * 0.6)) },
    uGlow: { value: air.forestMistGlow },
    uGap: { value: top / Math.max(1, layers - 1) },
    uViewProjection: { value: new THREE.Matrix4() },
  }
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.scale.set(o.radius + 1.5, 1, o.radius + 1.5)
  mesh.frustumCulled = false
  // Over the ground, under petals, rain and pollen.
  mesh.renderOrder = -1
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    uniforms.uViewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  }

  return {
    mesh,
    update(dt, sun, color) {
      // Accumulated, so it never jumps.
      uniforms.uDrift.value += dt * o.motion * air.forestMistDrift
      uniforms.uSun.value.set(sun.x, sun.z).normalize()
      uniforms.uColor.value.copy(color)
    },
    dispose() {
      geo.dispose()
      mat.dispose()
      noise.dispose()
    },
  }
}
