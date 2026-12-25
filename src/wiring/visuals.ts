/**
 * THE PICTURE VALUES: everything in the trip animation that the sound drives
 * (read this, edit picture.ts).
 *
 * Each value has a safe range: whatever picture.ts says, the result is
 * clamped to it. The ranges keep the visuals calm (nothing flashes more than
 * 3 times a second, slow waves only).
 *
 * Four views share these values: Planets (2D), Tunnel (3D), Garden (3D) and
 * My forest (3D; only its mist).
 */

export const VISUALS = {
  /* ── Planets view ─────────────────────────────────────────────────────── */
  planetTravelSeconds: { min: 4, max: 40, what: 'Planets: seconds to travel from the centre to the edge.' },
  planetEndSize: { min: 0.02, max: 0.12, what: 'Planets: final size, share of the short screen side.' },
  planetEase: { min: 1, max: 3, what: 'Planets: how slowly they leave the centre (1 steady … 3 slow start, fast end).' },
  lineSeconds: { min: 1, max: 20, what: 'Planets: seconds a note’s vertical line stays.' },
  lineAlpha: { min: 0, max: 0.4, what: 'Planets: brightness of the note lines.' },
  auraSize: { min: 0.4, max: 1.4, what: 'Planets: size of the aura glow, share of the short screen side.' },
  glow: { min: 0.1, max: 1, what: 'Both: strength of the aura (Planets) and ring glow (Tunnel).' },
  rainDrops: { min: 0, max: 300, what: 'Planets: number of rain drops (or stars) on screen.' },
  rainSpeed: { min: 0.2, max: 2.2, what: 'Planets: rain fall speed, screen heights a second.' },
  rainLength: { min: 0.02, max: 0.12, what: 'Planets: rain streak length, share of screen height.' },
  rainWidth: { min: 0.4, max: 2.8, what: 'Planets: rain streak width, px.' },
  rainAlpha: { min: 0, max: 0.75, what: 'Planets: rain brightness.' },
  rainSlant: { min: 0, max: 0.35, what: 'Planets: rain slant from the wind, radians.' },
  starAlpha: { min: 0.1, max: 0.8, what: 'Both: brightness of the still stars.' },

  /* ── Tunnel view ──────────────────────────────────────────────────────── */
  ringWaveHz: { min: 0.02, max: 0.25, what: 'Tunnel: speed of the slow wave along the rings, waves a second.' },
  ringWobble: { min: 0, max: 0.15, what: 'Tunnel: how much the rings swell with the wave.' },
  ringSpin: { min: 0, max: 0.6, what: 'Tunnel: ring rotation, radians a second.' },
  ringGlowSeconds: { min: 1, max: 8, what: 'Tunnel: seconds a note’s ring glow takes to fade.' },
  particleSpeed: { min: 0.01, max: 0.08, what: 'Tunnel: particle speed along the tunnel, tunnels a second.' },
  particleSwirl: { min: 0, max: 0.4, what: 'Tunnel: how fast particles turn around the tunnel.' },
  particleSize: { min: 0.1, max: 0.6, what: 'Tunnel: particle size.' },
  particleAlpha: { min: 0.2, max: 1, what: 'Tunnel: particle brightness.' },
  fogDensity: { min: 0.003, max: 0.03, what: 'Tunnel: fog; more = the far end disappears sooner.' },
  beaconSpin: { min: 0, max: 1, what: 'Tunnel: spin of the start and destination beacons, radians a second.' },

  /* ── Garden view (the plant's shape is per landscape: LANDSCAPE_PRESETS) ─ */
  gardenBranching: { min: 0, max: 1, what: 'Garden: share of side branches that grow (0 trunk only … 1 every branch).' },
  gardenOpen: { min: 0.5, max: 1.5, what: 'Garden: how wide the branches open, × the landscape’s angle.' },
  gardenSway: { min: 0, max: 0.12, what: 'Garden: how far the plant sways, radians at the tips.' },
  gardenSwayHz: { min: 0.02, max: 0.2, what: 'Garden: sway speed, swings a second (slow only).' },
  gardenLeafSize: { min: 0.5, max: 1.6, what: 'Garden: leaf size, × the normal size.' },
  gardenLeafFade: { min: 0.4, max: 4, what: 'Garden: seconds a new leaf takes to appear (0.4 is the safety minimum).' },
  gardenBloom: { min: 0, max: 1, what: 'Garden: how far the flowers open on arrival.' },
  gardenOrbitHz: { min: 0.004, max: 0.05, what: 'Garden: camera turns around the plant, turns a second (0.02 = one turn in 50 s).' },
  gardenFlutter: { min: 0, max: 0.35, what: 'Garden: how far leaves and twig tips tremble in the wind, radians.' },
  gardenFlutterHz: { min: 0.4, max: 3, what: 'Garden: tremble speed, a second (3 is the ceiling: motion, never a flash).' },
  gardenRain: { min: 0, max: 600, what: 'Garden: rain drops falling past the plant (capped lower on weak phones).' },
  gardenRainSpeed: { min: 0.5, max: 3, what: 'Garden: rain fall speed, plant heights a second.' },
  gardenRainSlant: { min: 0, max: 0.6, what: 'Garden: rain slant from the wind, radians.' },
  gardenPollen: { min: 0, max: 200, what: 'Garden: floating pollen (fireflies on a night sky).' },
  gardenPollenDrift: { min: 0.005, max: 0.08, what: 'Garden: how fast the pollen drifts, plant heights a second.' },
  gardenLight: { min: 0.6, max: 1.6, what: 'Garden: strength of the light on the plant.' },
  gardenLightTurn: { min: 0, max: 0.05, what: 'Garden: how fast the sun circles the plant, radians a second.' },

  /* ── My forest (follows the newest trip’s destination sound) ──────────── */
  forestMist: { min: 0, max: 0.7, what: 'My forest: thickness of the ground mist (0 none).' },
  forestMistDrift: { min: 0.001, max: 0.02, what: 'My forest: how fast the mist drifts, mist patterns a second (slow only).' },
  forestMistGlow: { min: 0, max: 0.8, what: 'My forest: how much the sun lights the mist on its side.' },
} as const

export type VisualKey = keyof typeof VISUALS
export type VisualParams = Record<VisualKey, number>

/** The sound values a picture line can read (the blended sound at this moment of the trip). */
export const SOUND_SOURCES = [
  'pad.voices',
  'pad.noteSeconds',
  'pad.attack',
  'pad.decay',
  'pad.sustain',
  'pad.release',
  'pad.brightnessHz',
  'pad.detuneCents',
  'pad.spread',
  'pad.level',
  'pad.octaves',
  'pad.rootMidi',
  'rain.level',
  'rain.bandHz',
  'rain.q',
  'rain.flow',
] as const

export type SoundSource = (typeof SOUND_SOURCES)[number]
