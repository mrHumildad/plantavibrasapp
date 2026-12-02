/**
 * Scales ("aromas") from lalluvia's engine (Lissajous.js `_scales`), as
 * semitone offsets from the root. Names kept so Alfonsofonso's presets map 1:1.
 */

export const SCALES = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  melodicminor: [0, 2, 3, 5, 7, 9, 11],
  wholetone: [0, 2, 4, 6, 8, 10],
  diminished: [0, 1, 3, 4, 6, 7, 9, 10],
  blues: [0, 3, 5, 6, 7, 10],
  pentatonicmajor: [0, 2, 4, 7, 9],
  pentatonicminor: [0, 3, 5, 7, 10],
  flamenco: [0, 1, 3, 4, 5, 7, 8, 10],
  altered: [0, 1, 3, 4, 6, 8, 10],
  bebopdominant: [0, 2, 4, 5, 7, 9, 10, 11],
  bebopmajor: [0, 2, 4, 5, 7, 8, 9, 11],
  bebopminor: [0, 2, 3, 5, 7, 8, 9, 10],
  major: [0, 4, 7],
  major7: [0, 4, 7, 11],
  major6: [0, 4, 7, 9],
  dominant: [0, 4, 7, 10],
  augmented: [0, 4, 8],
  minor: [0, 3, 7],
  minor7: [0, 3, 7, 10],
  minor6: [0, 3, 7, 9],
  dim: [0, 3, 6, 9],
  sus4: [0, 5, 7, 10],
  sus2: [0, 2, 7],
  fourths: [0, 5, 10],
  fifth: [0, 7],
  tritone: [0, 6],
  hexatonic: [0, 2, 4, 7, 9, 11],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  octaves: [0],
} as const satisfies Record<string, readonly number[]>

export type ScaleName = keyof typeof SCALES
export const SCALE_NAMES = Object.keys(SCALES) as ScaleName[]

/** MIDI notes of a scale from `rootMidi` across `octaves` octaves, ascending. */
export function scaleNotes(name: ScaleName, rootMidi: number, octaves: number): number[] {
  const steps = SCALES[name]
  const out: number[] = []
  const n = Math.max(1, Math.round(octaves))
  for (let o = 0; o < n; o++) {
    for (const s of steps) out.push(rootMidi + o * 12 + s)
  }
  return out
}

export function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12)
}

const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
export function midiName(midi: number): string {
  const m = Math.round(midi)
  return `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`
}
