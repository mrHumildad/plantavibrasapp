/**
 * The seed intro of a garden trip (owner's request, 9 Dec 2026): after play,
 * silence while a seed with the Plantavibras mark falls slowly from the sky;
 * the soil takes it in, then the sound fades in and the plant sprouts from
 * that spot. Numbers here; the timeline in src/trip/seedIntro.ts, the drawing
 * in src/trip/seedMesh.ts.
 */

export const SEED_INTRO = {
  /**
   * Seconds the seed falls, sinks into the soil, then a still, silent pause;
   * the sound starts after all three (owner, 9 Dec: "fall a bit faster, pause
   * 3 sec before sprout").
   */
  fallSeconds: 4.2,
  absorbSeconds: 1.8,
  pauseSeconds: 3,
  /** prefers-reduced-motion: shorter, no spin, no sway. */
  reduced: { fallSeconds: 2, absorbSeconds: 0.8, pauseSeconds: 1.5 },
  /** Start height above the soil (the young plant's view is ~0.6 tall). */
  startHeight: 0.62,
  /** Seed radius; it is taller than wide by `stretch`. */
  size: 0.024,
  stretch: 1.35,
  /** Slow turns while falling (so the engraved mark passes the camera once or twice). */
  spinTurns: 1.4,
  /** Side drift, like a light seed in still air: amplitude and sways over the fall. */
  sway: 0.06,
  sways: 1.5,
  /** At landing: the soil ripple's radius and strength, the seed's own soft light. */
  rippleRadius: 0.26,
  rippleAlpha: 0.22,
  glow: 0.35,
  /** How deep in seed heights it sinks (gone below the soil). */
  sinkDepth: 2.6,
  /** The engraving: bump strength (discreet, not a decal) and how much darker its grooves are. */
  engraveBump: 1.4,
  engraveShade: 0.4,
} as const
