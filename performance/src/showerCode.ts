/**
 * The shower code: six letters that carry one vibration from a test to a
 * shower. A test runs from the person's start point to their goal; the code
 * holds the point halfway between them, plus enough of the test (inner
 * weather, landscape, a seed) for the shower to rebuild the same sound.
 *
 * 30 bits, written as 6 Crockford base-32 characters ("7KQ-2MX"):
 *   valence  0…20  (−1…+1 in steps of 0.1)   } 9 bits: 21 × 21 = 441 points
 *   arousal  0…20                             }
 *   weather  0…6                                3 bits
 *   landscape 0…5                               3 bits
 *   seed     0…1023                            10 bits
 *   check    0…31                               5 bits (catches a mistyped letter)
 *
 * Pure: no React, no audio, tested in Node.
 */

import type { AffectPoint } from '../../src/audio/tone'
import { INNER_WEATHERS, LANDSCAPES, type InnerWeather, type Landscape } from '../../src/checkin/scoring'

export interface ShowerSeed {
  /** Halfway between the test's start and goal, on the 0.1 grid. */
  point: AffectPoint
  weather: InnerWeather
  landscape: Landscape
  /** 0 … 1023: the musical and visual choices of the shower. */
  seed: number
}

/** Crockford base 32: no I, L, O or U, so it reads aloud and types cleanly. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
export const CODE_LENGTH = 6
const STEPS = 20
const SEED_MAX = 1023

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const toStep = (x: number) => Math.round((clamp(x, -1, 1) + 1) * (STEPS / 2))
const fromStep = (n: number) => Math.round((n / (STEPS / 2) - 1) * 10) / 10

/** The point halfway along the route from start to goal. */
export function midpoint(start: AffectPoint, goal: AffectPoint): AffectPoint {
  return { valence: (start.valence + goal.valence) / 2, arousal: (start.arousal + goal.arousal) / 2 }
}

/** 5-bit check over the 25 payload bits. */
function check(payload: number): number {
  let h = 0x811c9dc5
  for (let i = 0; i < 4; i++) {
    h ^= (payload >>> (i * 8)) & 0xff
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0) & 31
}

export function encodeShowerCode(s: ShowerSeed): string {
  const point = toStep(s.point.valence) * (STEPS + 1) + toStep(s.point.arousal)
  const weather = Math.max(0, INNER_WEATHERS.indexOf(s.weather))
  const landscape = Math.max(0, LANDSCAPES.indexOf(s.landscape))
  const seed = clamp(Math.round(s.seed), 0, SEED_MAX)
  // 9 + 3 + 3 + 10 = 25 bits; plain arithmetic keeps it clear of sign bits.
  const payload = ((point * 8 + weather) * 8 + landscape) * 1024 + seed
  let n = payload * 32 + check(payload)
  let out = ''
  for (let i = 0; i < CODE_LENGTH; i++) {
    out = ALPHABET[n % 32] + out
    n = Math.floor(n / 32)
  }
  return out
}

/** Upper-case, drop spaces and dashes, read O as 0 and I or L as 1. */
export function normalizeCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
}

/** The code as people read it: "7KQ-2MX". */
export function formatCode(code: string): string {
  const c = normalizeCode(code)
  return c.length > 3 ? `${c.slice(0, 3)}-${c.slice(3)}` : c
}

/** The shower behind a code, or null when the code is incomplete or mistyped. */
export function decodeShowerCode(raw: string): ShowerSeed | null {
  const code = normalizeCode(raw)
  if (code.length !== CODE_LENGTH) return null
  let n = 0
  for (const ch of code) {
    const d = ALPHABET.indexOf(ch)
    if (d < 0) return null
    n = n * 32 + d
  }
  const payload = Math.floor(n / 32)
  if (check(payload) !== n % 32) return null
  const seed = payload % 1024
  let rest = Math.floor(payload / 1024)
  const landscape = rest % 8
  rest = Math.floor(rest / 8)
  const weather = rest % 8
  const point = Math.floor(rest / 8)
  if (landscape >= LANDSCAPES.length || weather >= INNER_WEATHERS.length || point >= (STEPS + 1) ** 2) return null
  return {
    point: { valence: fromStep(Math.floor(point / (STEPS + 1))), arousal: fromStep(point % (STEPS + 1)) },
    weather: INNER_WEATHERS[weather],
    landscape: LANDSCAPES[landscape],
    seed,
  }
}
