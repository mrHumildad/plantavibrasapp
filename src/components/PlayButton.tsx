import { useT } from '../i18n/context'

interface PlayButtonProps {
  playing: boolean
  disabled?: boolean
  onPress: () => void
}

/** The one lime disc per screen. Glows only while playing. */
export function PlayButton({ playing, disabled, onPress }: PlayButtonProps) {
  const t = useT()
  return (
    <button
      type="button"
      className={`pv-play${playing ? ' is-playing' : ''}`}
      onClick={onPress}
      disabled={disabled}
      aria-label={playing ? t.trip.pause : t.trip.play}
      aria-pressed={playing}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {playing ? (
          <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
        ) : (
          <path d="M8 5.5v13l10.5-6.5z" />
        )}
      </svg>
    </button>
  )
}
