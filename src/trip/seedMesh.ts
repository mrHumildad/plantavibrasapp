/**
 * The seed of the trip intro: a small stretched sphere with the Plantavibras
 * mark engraved (bump map), a soft light of its own, and the soil ripple
 * where it lands. Poses come from seedIntro.ts; numbers from src/wiring/seedIntro.ts.
 */

import * as THREE from 'three'
import { SEED_INTRO as S } from '../wiring/seedIntro'
import { engravingCanvas } from './seedMark'
import type { SeedPose } from './seedIntro'

export interface SeedMesh {
  /** null: hidden. */
  pose(p: SeedPose | null): void
  /** Seed shell and light colours. */
  setColors(shell: THREE.Color, light: THREE.Color): void
  dispose(): void
}

export function createSeedMesh(scene: THREE.Scene, glowTexture: THREE.Texture): SeedMesh {
  const engraving = new THREE.CanvasTexture(engravingCanvas())
  engraving.colorSpace = THREE.NoColorSpace
  engraving.wrapS = THREE.RepeatWrapping
  const shade = new THREE.CanvasTexture(engravingCanvas())
  shade.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.MeshStandardMaterial({
    color: 0x8a6a42,
    map: shade,
    bumpMap: engraving,
    bumpScale: S.engraveBump,
    roughness: 0.55,
    metalness: 0.05,
    emissive: 0xb8fe1e,
    emissiveIntensity: 0,
  })
  const seed = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat)
  // A seed: a little pointed at the top.
  const pos = seed.geometry.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i)
    const taper = y > 0 ? 1 - 0.28 * y * y : 1 - 0.08 * y * y
    pos.setX(i, pos.getX(i) * taper)
    pos.setZ(i, pos.getZ(i) * taper)
  }
  seed.geometry.computeVertexNormals()
  seed.visible = false
  scene.add(seed)

  const glowMat = new THREE.SpriteMaterial({ map: glowTexture, color: 0xb8fe1e, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })
  const glow = new THREE.Sprite(glowMat)
  glow.visible = false
  scene.add(glow)

  const rippleMat = new THREE.MeshBasicMaterial({ color: 0xf0f4ed, transparent: true, depthWrite: false, opacity: 0 })
  const ripple = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 64), rippleMat)
  ripple.rotation.x = -Math.PI / 2
  ripple.position.y = 0.003
  ripple.visible = false
  scene.add(ripple)

  // The engraving's grooves shade a little darker; the rest of the map stays near white.
  const greys = shade.image as HTMLCanvasElement
  const g = greys.getContext('2d')
  if (g) {
    const img = g.getImageData(0, 0, greys.width, greys.height)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 255 - (0xc8 - Math.min(0xc8, img.data[i])) * (255 / 0xc8) * S.engraveShade * 2.2
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, v))
    }
    g.putImageData(img, 0, 0)
    shade.needsUpdate = true
  }

  return {
    pose(p) {
      const on = p !== null && p.phase !== 'done'
      seed.visible = on && p.scale > 0.001
      glow.visible = on && p.glow > 0.001
      ripple.visible = p !== null && p.rippleAlpha > 0.001
      if (!p) return
      const r = S.size * p.scale
      seed.position.set(p.x, p.y, p.z)
      seed.scale.set(r, r * S.stretch, r)
      seed.rotation.set(0.12 * Math.sin(p.spin * 0.5), p.spin, 0.08 * Math.cos(p.spin * 0.5))
      mat.emissiveIntensity = 0.12 * p.glow
      glow.position.set(p.x, Math.max(0.01, p.y), p.z)
      glow.scale.setScalar(S.size * 6 * (0.6 + 0.4 * p.glow))
      glowMat.opacity = p.glow
      ripple.scale.setScalar(Math.max(0.001, p.ripple))
      rippleMat.opacity = p.rippleAlpha
    },
    setColors(shell, light) {
      mat.color.copy(shell)
      mat.emissive.copy(light)
      glowMat.color.copy(light)
      rippleMat.color.copy(light).lerp(shell, 0.5)
    },
    dispose() {
      for (const o of [seed, glow, ripple]) scene.remove(o)
      seed.geometry.dispose()
      ripple.geometry.dispose()
      mat.dispose()
      glowMat.dispose()
      rippleMat.dispose()
      engraving.dispose()
      shade.dispose()
    },
  }
}
