/**
 * How each pad voice picks its next note. lalluvia had one behaviour (a random
 * choice from the scale every `duracion`); these add more shapes to play with.
 */

import type { Rng } from './random'

export const PATTERNS = ['cloud', 'walk', 'arp', 'drone'] as const
export type Pattern = (typeof PATTERNS)[number]

export const PATTERN_HINT: Record<Pattern, string> = {
  cloud: 'lalluvia: any note of the scale',
  walk: 'steps of 1–2 scale degrees',
  arp: 'up and down the scale',
  drone: 'each voice holds its own note',
}

export interface VoiceState {
  /** Index into the note list, or −1 before the first note. */
  index: number
  /** Notes played so far by this voice. */
  step: number
}

/** Next note index for a voice. Pure: all randomness comes from `rng`. */
export function nextNoteIndex(
  pattern: Pattern,
  noteCount: number,
  voice: number,
  voices: number,
  state: VoiceState,
  rng: Rng,
): number {
  const n = Math.max(1, noteCount)
  if (n === 1) return 0
  switch (pattern) {
    case 'cloud':
      return Math.floor(rng() * n)
    case 'walk': {
      if (state.index < 0) return Math.floor(((voice + 0.5) / Math.max(1, voices)) * n)
      const size = rng() < 0.6 ? 1 : 2
      const dir = rng() < 0.5 ? -1 : 1
      let next = state.index + dir * size
      if (next < 0) next = -next
      if (next > n - 1) next = 2 * (n - 1) - next
      return Math.min(n - 1, Math.max(0, next))
    }
    case 'arp': {
      const period = 2 * (n - 1)
      const pos = (voice * 2 + state.step) % period
      return pos < n ? pos : period - pos
    }
    case 'drone':
      return Math.min(n - 1, Math.floor((voice / Math.max(1, voices)) * n))
  }
}
