/**
 * The Plantavibras (~) mark, the same geometry as public/logo-mark-small.svg
 * (a test checks it), for engraving on the seed of the trip intro.
 */

/** viewBox 95 95 322 322; stroke 42, round caps. */
export const MARK_PATHS = [
  'M162.33 151.96 A140 140 0 0 0 162.33 360.04',
  'M178 282 C198 226 228 224 256 256 C284 288 314 286 334 230',
  'M349.67 151.96 A140 140 0 0 1 349.67 360.04',
] as const
const VIEW = { x: 95, y: 95, size: 322 }
const STROKE = 42

/**
 * A grey height map: mid grey surface, the mark pressed in darker with soft
 * edges. Used as the seed's bump map (engraved) and, lightly, its colour map.
 * u wraps around the seed; the mark sits at u = 0.5, mid height, and is drawn
 * wider than tall so it reads round on the stretched seed.
 */
export function engravingCanvas(width = 512, height = 256, markWidth = 100, markHeight = 74): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  const g = c.getContext('2d')
  if (!g) return c
  g.fillStyle = '#c8c8c8'
  g.fillRect(0, 0, width, height)
  g.save()
  g.translate(width / 2 - markWidth / 2, height / 2 - markHeight / 2)
  g.scale(markWidth / VIEW.size, markHeight / VIEW.size)
  g.translate(-VIEW.x, -VIEW.y)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  // Soft groove: a wide faint stroke, then the darker core.
  g.strokeStyle = '#8c8c8c'
  g.lineWidth = STROKE * 1.6
  for (const d of MARK_PATHS) g.stroke(new Path2D(d))
  g.strokeStyle = '#444444'
  g.lineWidth = STROKE
  for (const d of MARK_PATHS) g.stroke(new Path2D(d))
  g.restore()
  return c
}
