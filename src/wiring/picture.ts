/**
 * ════════════════════════════════════════════════════════════════════════
 *  SOUND → PICTURE          (the one file to edit for the trip animation)
 * ════════════════════════════════════════════════════════════════════════
 *
 * Every moving thing in the trip takes its value from the sound playing at
 * that moment (it glides from the start sound A to the destination sound B).
 * The picture values and their safe ranges are in visuals.ts; the sound
 * values a line can read are listed there too (SOUND_SOURCES).
 *
 * Same format as tuners.ts. How to read a line:
 *
 *   planetTravelSeconds: [
 *     { from: 'pad.noteSeconds', set: [[2.7, 4], [26.7, 40]] },
 *   ],
 *     → notes of 2.7 s give planets that cross in 4 s; notes of 26.7 s,
 *       40 s; in between it slides. Before/after the end points, the end
 *       value holds.
 *
 *   { from: 'pad.voices', times: [[1, 1], [12, 0.3]] }
 *     → then multiply: with 12 voices, × 0.3.
 *   { from: 'rain.flow', plus: [[0, 0], [1, 0.1]] }
 *     → then add.
 *
 * The first line of each value must be a "set". A single point is a fixed
 * value: { from: 'pad.level', set: [[0, 0.5]] } is always 0.5.
 * Everything is clamped to the safe range afterwards (visuals.ts).
 *
 * After editing: `npm test` checks names, ranges and order, in plain words.
 *
 * STATUS: the Planets lines follow the formulas used until 4 Dec 2026;
 * the ✱ lines are new and the Tunnel lines replace fixed numbers (the old
 * fixed value is noted). All first guesses, to be tuned by the sound expert.
 */

import type { Picture } from './apply'

export const PICTURE: Picture = {
  /* ── Planets: one per pad note ────────────────────────────────────────── */

  // Longer notes, slower planets (lalluvia: velSpacial = duration × 200 ms).
  planetTravelSeconds: [{ from: 'pad.noteSeconds', set: [[2.7, 4], [26.7, 40]] }],

  // Louder pad, bigger planets; many voices, smaller ones so the sky does not fill up.
  planetEndSize: [
    { from: 'pad.level', set: [[0, 0.03], [1, 0.15]] },
    { from: 'pad.voices', times: [[1, 1], [4, 0.5], [12, 0.29]] },
  ],

  // ✱ Slow attack, planets linger near the centre before leaving (was always 2).
  planetEase: [{ from: 'pad.attack', set: [[0.02, 1.2], [0.3, 2], [0.6, 2.8]] }],

  // A note's line lasts as long as the note's fade-out: note length × release.
  lineSeconds: [
    { from: 'pad.noteSeconds', set: [[1, 1], [40, 40]] },
    { from: 'pad.release', times: [[0, 0], [1, 1]] },
  ],

  // ✱ Louder pad, brighter lines (was always 0.18).
  lineAlpha: [{ from: 'pad.level', set: [[0, 0.06], [1, 0.3]] }],

  // ✱ Wider stereo, a wider aura (was always 0.9).
  auraSize: [{ from: 'pad.spread', set: [[0, 0.6], [1, 1.1]] }],

  // Brighter pad, stronger glow.
  glow: [{ from: 'pad.brightnessHz', set: [[700, 0.1], [4300, 1]] }],

  /* ── Planets: rain (or stars on a night sky) ──────────────────────────── */

  // More rain, more drops, brighter (lalluvia: tonoGris = volume × 2.5).
  rainDrops: [{ from: 'rain.level', set: [[0, 15], [0.8, 239]] }],
  rainAlpha: [{ from: 'rain.level', set: [[0, 0.12], [0.8, 0.75]] }],

  // Higher rain band, faster drops.
  rainSpeed: [{ from: 'rain.bandHz', set: [[200, 0.375], [3000, 2.125]] }],

  // More resonance, longer and thicker streaks (lalluvia: grosor = reso² / 12 + 0.4).
  rainLength: [{ from: 'rain.q', set: [[0.5, 0.024], [12, 0.12]] }],
  rainWidth: [{ from: 'rain.q', set: [[0.5, 0.4], [6, 1], [12, 2.8]] }],

  // The rain's wandering (wind) slants the drops.
  rainSlant: [{ from: 'rain.flow', set: [[0, 0], [1, 0.35]] }],

  // ✱ Darker pad, brighter stars (was 0.6 Planets, 0.45 Tunnel).
  starAlpha: [{ from: 'pad.brightnessHz', set: [[300, 0.6], [6000, 0.2]] }],

  /* ── Tunnel ───────────────────────────────────────────────────────────── */

  // ✱ Longer notes, a slower wave along the rings (was 0.08 a second).
  ringWaveHz: [{ from: 'pad.noteSeconds', set: [[3, 0.15], [20, 0.04]] }],

  // ✱ More detune (shimmer), rings swell more (was 0.05).
  ringWobble: [{ from: 'pad.detuneCents', set: [[0, 0.01], [15, 0.12]] }],

  // ✱ More wind in the rain, rings turn faster (was 0.2).
  ringSpin: [{ from: 'rain.flow', set: [[0, 0.05], [1, 0.4]] }],

  // ✱ Longer release, a note's ring glow fades slower (was 3 s).
  ringGlowSeconds: [{ from: 'pad.release', set: [[0.05, 1], [1, 6]] }],

  // ✱ Longer notes, slower particles (was 0.03 … 0.045 from the map's arousal).
  particleSpeed: [{ from: 'pad.noteSeconds', set: [[3, 0.05], [20, 0.02]] }],

  // ✱ More wind, particles swirl faster around the tunnel (was 0.1).
  particleSwirl: [{ from: 'rain.flow', set: [[0, 0.03], [1, 0.25]] }],

  // ✱ Louder pad, bigger particles (was 0.3).
  particleSize: [{ from: 'pad.level', set: [[0, 0.15], [1, 0.45]] }],

  // ✱ More rain, brighter particles (was 0.75).
  particleAlpha: [{ from: 'rain.level', set: [[0, 0.5], [0.8, 0.95]] }],

  // ✱ Darker pad, thicker fog (was 0.012).
  fogDensity: [{ from: 'pad.brightnessHz', set: [[300, 0.02], [6000, 0.006]] }],

  // ✱ Longer notes, slower beacons (was 0.4 … 0.5).
  beaconSpin: [{ from: 'pad.noteSeconds', set: [[3, 0.8], [20, 0.2]] }],

  /* ── Garden: a plant grows through the trip and flowers on arrival ────── */

  // ✱ More voices, more side branches grow. (Voices run 3 … 8 in practice;
  // the old 1 … 12 kept every plant at 0.33 … 0.65, mostly bare sticks.)
  gardenBranching: [{ from: 'pad.voices', set: [[3, 0.2], [8, 1]] }],

  // ✱ Wider stereo, branches open wider.
  gardenOpen: [{ from: 'pad.spread', set: [[0.4, 0.6], [1, 1.5]] }],

  // ✱ The rain's wind sways the plant; longer notes sway it slower.
  gardenSway: [{ from: 'rain.flow', set: [[0, 0.01], [1, 0.08]] }],
  gardenSwayHz: [{ from: 'pad.noteSeconds', set: [[3, 0.12], [20, 0.04]] }],

  // ✱ Longer notes, bigger leaves (pad.level never changes: every leaf was 1.04);
  // slow attack, leaves appear slowly.
  gardenLeafSize: [{ from: 'pad.noteSeconds', set: [[6, 0.6], [21, 1.6]] }],
  gardenLeafFade: [{ from: 'pad.attack', set: [[0.02, 0.5], [0.6, 3]] }],

  // ✱ Brighter pad, flowers open fully.
  gardenBloom: [{ from: 'pad.brightnessHz', set: [[700, 0.4], [4000, 1]] }],

  // ✱ The camera circles the plant: longer notes, a slower orbit (one turn in 33 s … 80 s).
  gardenOrbitHz: [{ from: 'pad.noteSeconds', set: [[3, 0.03], [20, 0.0125]] }],

  // ✱ Wind vibration: more wind in the rain, leaves and twigs tremble more; a higher
  //   rain band trembles faster (always ≤ 3 a second).
  gardenFlutter: [{ from: 'rain.flow', set: [[0, 0.03], [1, 0.25]] }],
  gardenFlutterHz: [{ from: 'rain.bandHz', set: [[200, 0.8], [3000, 2.6]] }],

  // ✱ Rain falls past the plant like the rain layer: level → drops, band → speed, wind → slant.
  gardenRain: [{ from: 'rain.level', set: [[0.05, 0], [0.8, 500]] }],
  gardenRainSpeed: [{ from: 'rain.bandHz', set: [[200, 0.8], [3000, 2.6]] }],
  gardenRainSlant: [{ from: 'rain.flow', set: [[0, 0], [1, 0.5]] }],

  // ✱ More voices, more pollen in the air; the wind carries it faster.
  gardenPollen: [{ from: 'pad.voices', set: [[1, 20], [12, 160]] }],
  gardenPollenDrift: [{ from: 'rain.flow', set: [[0, 0.01], [1, 0.06]] }],

  // ✱ Brighter pad, brighter light; longer notes, a slower sun.
  gardenLight: [{ from: 'pad.brightnessHz', set: [[300, 0.75], [6000, 1.4]] }],
  gardenLightTurn: [{ from: 'pad.noteSeconds', set: [[3, 0.04], [20, 0.01]] }],

  /* ── My forest: ground mist, from the newest trip's destination sound ─── */

  // ✱ Darker pad, thicker mist; more rain, thicker still.
  forestMist: [
    { from: 'pad.brightnessHz', set: [[700, 0.5], [4000, 0.2]] },
    { from: 'rain.level', plus: [[0, 0], [0.8, 0.15]] },
  ],

  // ✱ More wind in the rain, the mist drifts faster.
  forestMistDrift: [{ from: 'rain.flow', set: [[0, 0.002], [1, 0.012]] }],

  // ✱ Brighter pad, more sunlight in the mist.
  forestMistGlow: [{ from: 'pad.brightnessHz', set: [[700, 0.2], [4000, 0.6]] }],
}
