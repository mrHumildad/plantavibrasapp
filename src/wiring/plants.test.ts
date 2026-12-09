import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { DESTINATION_IDS } from '../checkin/scoring'
import { mulberry32 } from '../scape/random'
import { bearsFruit, DEFAULT_FLOWER, newPlantColors, plantColors, posePetal } from '../trip/gardenParts'
import { FLOWERS, flowerStyle, plantTint, TINT } from './plants'

describe('flowers and colours per plant', () => {
  it('each destination has its flower; one plant in five varies the petals by one', () => {
    for (const d of DESTINATION_IDS) {
      expect(flowerStyle(d, undefined, 0.5)).toEqual({ ...FLOWERS[d], fruit: 0.08 })
      const odd = flowerStyle(d, undefined, 0.05)
      expect(odd.petals).toBeGreaterThanOrEqual(4)
      expect(odd.petals).toBeLessThanOrEqual(6)
    }
    expect(new Set(DESTINATION_IDS.map((d) => JSON.stringify(FLOWERS[d]))).size).toBe(DESTINATION_IDS.length)
  })

  it('a trip that worked bears more fruit, never more than half the tips', () => {
    expect(flowerStyle('calm', 1, 0.5).fruit).toBeGreaterThan(flowerStyle('calm', -1, 0.5).fruit)
    expect(flowerStyle('calm', 5, 0.5).fruit).toBeLessThanOrEqual(0.5)
    const n = Array.from({ length: 2000 }, (_, i) => bearsFruit(i, 7, 0.3)).filter(Boolean).length
    expect(n / 2000).toBeGreaterThan(0.25)
    expect(n / 2000).toBeLessThan(0.35)
    expect(bearsFruit(3, 7, 0.3)).toBe(bearsFruit(3, 7, 0.3))
    expect(bearsFruit(3, 7, 0)).toBe(false)
  })

  it('tints stay in their ranges and are deterministic', () => {
    for (let s = 1; s < 200; s++) {
      const t = plantTint(mulberry32(s), (s % 5) - 2, (s % 3) - 1)
      expect(t).toEqual(plantTint(mulberry32(s), (s % 5) - 2, (s % 3) - 1))
      expect(t.barkReach).toBeGreaterThanOrEqual(TINT.barkReach[0])
      expect(t.barkReach).toBeLessThanOrEqual(TINT.barkReach[1])
      expect(Math.abs(t.leafHue)).toBeLessThanOrEqual(TINT.leafHue)
      expect(t.petalMix).toBeGreaterThanOrEqual(0)
      expect(t.petalMix).toBeLessThanOrEqual(1)
      expect(t.petalLift).toBeGreaterThanOrEqual(TINT.petalLift[0])
    }
  })

  it('no tint keeps the old colours; petals in every shape are finite', () => {
    const from = new THREE.Color(0x50808e), to = new THREE.Color(0xb8fe1e), to2 = new THREE.Color(0x808000), ink = new THREE.Color(0xf0f4ed)
    const c = plantColors(undefined, from, to, to2, ink, newPlantColors())
    expect(c.barkTop.getHex()).toBe(to.getHex())
    expect(c.petal.getHex()).toBe(to2.clone().lerp(ink, 0.45).getHex())
    const o = new THREE.Object3D()
    for (const shape of ['open', 'bell', 'spike'] as const) {
      posePetal(o, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0), { ...DEFAULT_FLOWER, shape }, 2, 0.7, 1, 0.01, 0.05)
      expect(o.matrix.elements.every(Number.isFinite)).toBe(true)
    }
  })
})
