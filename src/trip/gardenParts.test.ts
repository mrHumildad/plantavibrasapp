import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { growPlan } from './garden'
import { sideAxis } from './gardenParts'
import { LANDSCAPE_PRESETS } from '../scape/personalize'

const gap = (a: number, b: number) => {
  const d = Math.abs(a - b) % (Math.PI * 2)
  return Math.min(d, Math.PI * 2 - d)
}

describe('branch placement', () => {
  it('stands side sisters on opposite sides with three children (not 120° apart on one side)', () => {
    for (const [, preset] of Object.entries(LANDSCAPE_PRESETS)) {
      if (preset.garden.children !== 3) continue
      for (let seed = 1; seed < 40; seed++) {
        const plan = growPlan(preset.garden, seed)
        const parents = new Set(plan.filter((b) => b.parent >= 0).map((b) => b.parent))
        for (const p of parents) {
          // Side branches leave below the tip (start < 1); the leading shoot at the tip.
          const az = plan.filter((b) => b.parent === p && b.start < 1).map((b) => b.azimuth)
          if (az.length === 2) expect(gap(az[0], az[1])).toBeGreaterThan(Math.PI - 0.61)
        }
      }
    }
  })

  it('turns the side axis smoothly as the parent tilts (no jump at any tilt)', () => {
    const d = new THREE.Vector3()
    const prev = new THREE.Vector3()
    const out = new THREE.Vector3()
    for (const az of [0, 1, 2.5, 4]) {
      for (let i = 0; i <= 400; i++) {
        const tilt = (i / 400) * 1.4 // 0 … 80°, across the old switch at 25.8°
        d.set(Math.sin(tilt) * 0.6, Math.cos(tilt), Math.sin(tilt) * 0.8).normalize()
        sideAxis(d, az, out)
        expect(Math.abs(out.dot(d))).toBeLessThan(1e-6)
        if (i > 0) expect(out.distanceTo(prev)).toBeLessThan(0.02)
        prev.copy(out)
      }
    }
  })
})
