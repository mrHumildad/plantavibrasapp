/**
 * ════════════════════════════════════════════════════════════════════════
 *  TUNERS → SOUND AND VISUALS          (the one file to edit)
 * ════════════════════════════════════════════════════════════════════════
 *
 * Each tuner lists the knobs its answer moves. The knobs and their ranges are
 * in knobs.ts. How to read a line:
 *
 *   { knob: 'A.pad.voices', set: [[0, 2], [15, 12]] }
 *       → 0 open loops gives 2 voices, 15 gives 12, in between it slides
 *         (7 loops → about 7 voices). Below the first point or above the
 *         last, the end value holds.
 *
 *   { knob: 'A.pad.brightnessHz', times: [[4, 0.75], [8, 1]] }
 *       → multiplies what the knob already has: 4 hours of sleep → × 0.75
 *         (darker), 8 hours or more → × 1 (unchanged).
 *
 *   { knob: 'start.arousal', plus: [[0, 0], [10, -0.4]] }
 *       → adds to what the knob already has: 10 a week → 0.4 lower.
 *
 *   { knob: 'look.stars', set: [[0, false], [5, true]] }
 *       → words and true/false do not slide: they switch at each point
 *         (from 5 dreams up: stars).
 *
 * Add as many points as you like, in rising answer order:
 *   set: [[0, 2], [3, 6], [15, 12]]   (a bend at 3)
 *
 * A skipped tuner moves nothing. Lines run top to bottom, so a later line on
 * the same knob works on the earlier result. Everything is clamped to the
 * knob's range afterwards, so a wild number cannot break the safety limits.
 *
 * After editing: `npm test` checks every knob name, value and range, and says
 * in plain words what is wrong. Then try it in the dev app (Sound lab).
 *
 * STATUS: first guesses by the developer, to be tuned by the sound expert.
 * Lines marked ✱ are placeholders with no meaning decided yet.
 */

import type { Wiring } from './apply'

export const WIRING: Wiring = {
  /** "Hours slept last night?" 0 … 10 (10 = 10 or more). Also sets vitality on the map. */
  sleepHours: [
    // A short night starts darker and slower; 8 h or more leaves the sound as it is.
    { knob: 'A.pad.brightnessHz', times: [[4, 0.75], [8, 1]] },
    { knob: 'A.pad.noteSeconds', times: [[4, 1.25], [8, 1]] },
  ],

  /** "How many open loops in your head?" 0 … 15 (15 = 15 or more). Also sets control on the map. */
  openLoops: [
    // The clutter you bring in: more loops, more voices at the start.
    { knob: 'A.pad.voices', set: [[0, 2], [15, 12]] },
    // …and a slightly busier rain.
    { knob: 'A.rain.flow', set: [[0, 0.2], [15, 0.7]] },
  ],

  /** "How many hours a day do you spend looking at a screen?" 0 … 10 (10 = 10 or more). Kept on the profile. */
  screenHours: [
    // Tired eyes: the glow softens from 2 h a day down to half at 10 h.
    { knob: 'look.glowCap', set: [[2, 1], [10, 0.5]] },
  ],

  /** "How many spiritual or religious activities do you do in a year?" 0 … 365. Kept on the profile. */
  practicesPerYear: [
    // Practised people: fewer new planets and a longer arrival.
    { knob: 'look.maxEventsPerSecond', set: [[0, 3], [12, 2], [52, 1]] },
    { knob: 'trip.arriveFraction', set: [[0, 0.2], [52, 0.3]] },
  ],

  /** "How many dreams can you remember in a week?" 0 … 7. */
  dreamsWeek: [
    // Dreamier destination: wider, notes that melt into each other, stars.
    { knob: 'B.pad.spread', set: [[0, 0.5], [7, 0.95]] },
    { knob: 'B.pad.release', set: [[0, 0.4], [7, 0.8]] },
    { knob: 'look.stars', set: [[0, false], [5, true]] },
  ],

  /** "Are you vaccinated against covid? How many times?" 0 … 6. */
  covidDoses: [
    // More doses, a less natural destination: forest → sea → mountain → desert → city at dawn.
    // (The landscape brings its own pad, rain, colours and stars.)
    { knob: 'B.landscape', set: [[0, 'forest'], [1, 'sea'], [2, 'mountain'], [3, 'desert'], [5, 'citydawn']] },
  ],

  /** "How many orgasms do you usually have a week?" 0 … 10 (10 = 10 or more). */
  orgasmsWeek: [
    // More orgasms, less activation: the start sits lower on the map (quieter start sound,
    // slower notes, calmer visuals, and the tone starts lower).
    { knob: 'start.arousal', plus: [[0, 0], [10, -0.4]] },
  ],

  // "What is your priority need?" is not here: it picks the destination
  // (Calm, Energy, Connect), which already shapes all of scape B.
  // See DESTINATIONS in src/checkin/scoring.ts and LANDSCAPE_PRESETS in
  // src/scape/personalize.ts.
}
