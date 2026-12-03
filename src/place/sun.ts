import type { Coords } from './coords'

const RAD = Math.PI / 180

/**
 * Sun elevation in degrees at a place and time. Same approximation as the
 * world-trip prototype (`sunX`): sinusoidal declination, mean solar time, no
 * equation of time and no refraction, so it can be off by a few degrees and
 * up to ~16 minutes. Good enough for "how bright is it".
 */
export function sunElevationDeg({ lat, lon }: Coords, when: Date): number {
  const dayOfYear = (when.getTime() - Date.UTC(when.getUTCFullYear(), 0, 0)) / 864e5
  const declination = 23.44 * Math.sin((2 * Math.PI * (dayOfYear - 81)) / 365) * RAD
  const solarHours = when.getUTCHours() + when.getUTCMinutes() / 60 + lon / 15
  const hourAngle = (solarHours - 12) * 15 * RAD
  const s =
    Math.sin(lat * RAD) * Math.sin(declination) +
    Math.cos(lat * RAD) * Math.cos(declination) * Math.cos(hourAngle)
  return Math.asin(Math.max(-1, Math.min(1, s))) / RAD
}

/** Daylight 0…1: −10° (deep twilight) → 0, +40° → 1. The prototype's curve. */
export function daylightFromElevation(elevationDeg: number): number {
  return Math.max(0, Math.min(1, (elevationDeg + 10) / 50))
}
