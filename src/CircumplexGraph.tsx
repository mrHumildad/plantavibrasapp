import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { toneForPoint } from './tone'

export type AffectPoint = {
  valence: number
  arousal: number
}

type CircumplexGraphProps = {
  picked: AffectPoint | null
  voice: AffectPoint | null
  onPick: (point: AffectPoint) => void
  onApplyPicked?: () => void
  onApplyVoice?: () => void
}

function clamp(value: number) {
  return Math.min(1, Math.max(-1, value))
}

function round(value: number) {
  return Math.round(value * 100) / 100
}

function quadrantFor(point: AffectPoint) {
  if (point.valence >= 0) {
    return point.arousal >= 0 ? 'Excited' : 'Calm'
  }
  return point.arousal >= 0 ? 'Tense' : 'Fatigued'
}

function distanceBetween(a: AffectPoint, b: AffectPoint) {
  return Math.hypot(a.valence - b.valence, a.arousal - b.arousal)
}

export function CircumplexGraph({
  picked,
  voice,
  onPick,
  onApplyPicked,
  onApplyVoice,
}: CircumplexGraphProps) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const draggingRef = useRef(false)

  function updateFromPointer(event: PointerEvent<SVGSVGElement>) {
    const svg = svgRef.current
    if (!svg) {
      return
    }

    const rect = svg.getBoundingClientRect()
    const valence = ((event.clientX - rect.left) / rect.width) * 2 - 1
    const arousal = 1 - ((event.clientY - rect.top) / rect.height) * 2

    onPick({
      valence: round(clamp(valence)),
      arousal: round(clamp(arousal)),
    })
  }

  function handlePointerDown(event: PointerEvent<SVGSVGElement>) {
    event.currentTarget.setPointerCapture(event.pointerId)
    draggingRef.current = true
    updateFromPointer(event)
  }

  function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
    if (draggingRef.current) {
      updateFromPointer(event)
    }
  }

  function handlePointerEnd(event: PointerEvent<SVGSVGElement>) {
    draggingRef.current = false
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  function handleKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    const step = event.shiftKey ? 0.2 : 0.05
    const current = picked ?? { valence: 0, arousal: 0 }
    let next = current

    switch (event.key) {
      case 'ArrowLeft':
        next = { ...current, valence: clamp(current.valence - step) }
        break
      case 'ArrowRight':
        next = { ...current, valence: clamp(current.valence + step) }
        break
      case 'ArrowUp':
        next = { ...current, arousal: clamp(current.arousal + step) }
        break
      case 'ArrowDown':
        next = { ...current, arousal: clamp(current.arousal - step) }
        break
      case 'Home':
        next = { valence: 0, arousal: 0 }
        break
      default:
        return
    }

    event.preventDefault()
    onPick({
      valence: round(next.valence),
      arousal: round(next.arousal),
    })
  }

  const pickedX = picked ? (picked.valence + 1) * 50 : 50
  const pickedY = picked ? (1 - picked.arousal) * 50 : 50
  const voiceX = voice ? (voice.valence + 1) * 50 : 50
  const voiceY = voice ? (1 - voice.arousal) * 50 : 50

  const pickedTone = picked ? toneForPoint(picked) : null
  const voiceTone = voice ? toneForPoint(voice) : null

  const label = [
    picked
      ? `Your pick: valence ${picked.valence.toFixed(2)}, arousal ${picked.arousal.toFixed(2)}, quadrant ${quadrantFor(picked)}.`
      : 'No pick placed.',
    voice
      ? `Voice estimate: valence ${voice.valence.toFixed(2)}, arousal ${voice.arousal.toFixed(2)}, quadrant ${quadrantFor(voice)}.`
      : 'No voice estimate.',
  ].join(' ')

  return (
    <section className="circumplex">
      <h2>How do you feel?</h2>
      <p className="hint">
        Tap or drag to place your pick. Arrow keys nudge it once the grid has
        focus. The voice reading comes from the mic check below.
      </p>

      <svg
        ref={svgRef}
        className="circumplex-grid"
        viewBox="0 0 100 100"
        role="application"
        tabIndex={0}
        aria-label={`Affect grid. ${label}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onKeyDown={handleKeyDown}
      >
        <rect
          className="circumplex-bg"
          x="0"
          y="0"
          width="100"
          height="100"
          rx="4"
        />

        {[25, 50, 75].map((line) => (
          <g key={line}>
            <line
              className={line === 50 ? 'axis-line' : 'grid-line'}
              x1={line}
              y1="0"
              x2={line}
              y2="100"
            />
            <line
              className={line === 50 ? 'axis-line' : 'grid-line'}
              x1="0"
              y1={line}
              x2="100"
              y2={line}
            />
          </g>
        ))}

        <text className="quadrant-label" x="5" y="12">
          Tense
        </text>
        <text className="quadrant-label" x="95" y="12" textAnchor="end">
          Excited
        </text>
        <text className="quadrant-label" x="5" y="93">
          Fatigued
        </text>
        <text className="quadrant-label" x="95" y="93" textAnchor="end">
          Calm
        </text>

        <text className="axis-label" x="50" y="5" textAnchor="middle">
          high arousal
        </text>
        <text className="axis-label" x="50" y="98" textAnchor="middle">
          low arousal
        </text>
        <text
          className="axis-label"
          x="3"
          y="50"
          textAnchor="middle"
          transform="rotate(-90 3 50)"
        >
          unpleasant
        </text>
        <text
          className="axis-label"
          x="97"
          y="50"
          textAnchor="middle"
          transform="rotate(90 97 50)"
        >
          pleasant
        </text>

        {picked && (
          <g>
            <line
              className="affect-crosshair"
              x1={pickedX}
              y1="0"
              x2={pickedX}
              y2="100"
            />
            <line
              className="affect-crosshair"
              x1="0"
              y1={pickedY}
              x2="100"
              y2={pickedY}
            />
            <circle
              className="affect-point-ring"
              cx={pickedX}
              cy={pickedY}
              r="4"
            />
            <circle
              className="affect-point"
              cx={pickedX}
              cy={pickedY}
              r="2.2"
            />
          </g>
        )}

        {voice && (
          <circle
            className="voice-point"
            cx={voiceX}
            cy={voiceY}
            r="3"
          />
        )}
      </svg>

      <div className="affect-summary" role="status" aria-live="polite">
        <p className="affect-readout">
          {picked
            ? `You: ${quadrantFor(picked)} · valence ${picked.valence.toFixed(2)} · arousal ${picked.arousal.toFixed(2)}`
            : 'You: no position yet'}
        </p>
        <p className="affect-readout">
          {voice
            ? `Voice: ${quadrantFor(voice)} · valence ${voice.valence.toFixed(2)} · arousal ${voice.arousal.toFixed(2)}`
            : 'Voice: no reading yet'}
        </p>
        {picked && voice && (
          <p className="affect-gap">
            Self–voice distance: {distanceBetween(picked, voice).toFixed(2)}
          </p>
        )}
      </div>

      <div className="affect-legend" aria-hidden="true">
        <span>
          <span className="legend-swatch picked" />
          Your pick
        </span>
        <span>
          <span className="legend-swatch voice" />
          Voice
        </span>
      </div>

      {(onApplyPicked || onApplyVoice) && (
        <>
          <p className="hint">Valence sets the carrier, arousal sets the beat.</p>
          <div className="actions">
            {onApplyPicked && (
              <button
                type="button"
                disabled={!picked}
                onClick={onApplyPicked}
              >
                Use your pick
                {pickedTone
                  ? ` · ${pickedTone.carrierHz} Hz / ${pickedTone.beatHz} Hz`
                  : ''}
              </button>
            )}
            {onApplyVoice && (
              <button type="button" disabled={!voice} onClick={onApplyVoice}>
                Use voice
                {voiceTone
                  ? ` · ${voiceTone.carrierHz} Hz / ${voiceTone.beatHz} Hz`
                  : ''}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )
}
