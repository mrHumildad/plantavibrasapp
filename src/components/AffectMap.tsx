import type { AffectPoint } from '../audio/tone'

interface AffectMapProps {
  start: AffectPoint
  destination: AffectPoint
  destinationLabel: string
  /** Where the trip is now. */
  current?: AffectPoint
  className?: string
}

const SIZE = 240
const PAD = 16
const R = SIZE / 2 - PAD

function toXY(p: AffectPoint) {
  return { x: SIZE / 2 + p.valence * R, y: SIZE / 2 - p.arousal * R }
}

/** Valence (→) / arousal (↑) map with "you are here" and the destination. */
export function AffectMap({ start, destination, destinationLabel, current, className }: AffectMapProps) {
  const a = toXY(start)
  const b = toXY(destination)
  return (
    <svg
      className={`affect-map${className ? ` ${className}` : ''}`}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role="img"
      aria-label={`Your start point and the route to ${destinationLabel}`}
    >
      <rect x={PAD} y={PAD} width={R * 2} height={R * 2} rx="12" className="am-frame" />
      <line x1={SIZE / 2} y1={PAD} x2={SIZE / 2} y2={SIZE - PAD} className="am-axis" />
      <line x1={PAD} y1={SIZE / 2} x2={SIZE - PAD} y2={SIZE / 2} className="am-axis" />
      <text x={SIZE - PAD - 6} y={PAD + 16} textAnchor="end" className="am-q">Excited</text>
      <text x={PAD + 6} y={PAD + 16} className="am-q">Tense</text>
      <text x={PAD + 6} y={SIZE - PAD - 8} className="am-q">Fatigued</text>
      <text x={SIZE - PAD - 6} y={SIZE - PAD - 8} textAnchor="end" className="am-q">Calm</text>
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="am-route" />
      <circle cx={b.x} cy={b.y} r="7" className="am-dest" />
      <circle cx={a.x} cy={a.y} r="8" className="am-start" />
      {current && <circle cx={toXY(current).x} cy={toXY(current).y} r="6" className="am-now" />}
    </svg>
  )
}
