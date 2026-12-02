import { useRef, useState } from 'react'
import { QUESTIONS, type ScaleId } from '../checkin/questions'
import { scoreCheckIn, type CheckInAnswers, type CheckInResult, type SoundTaste } from '../checkin/scoring'
import { QuestionScale } from '../components/QuestionScale'

interface CheckInScreenProps {
  onDone: (result: CheckInResult) => void
}

type Draft = Partial<CheckInAnswers>

const ADVANCE_MS = 280

/** Eight questions, one per screen, no scrolling. Taps advance on their own. */
export function CheckInScreen({ onDone }: CheckInScreenProps) {
  const [index, setIndex] = useState(0)
  const [draft, setDraft] = useState<Draft>({ phoneOnChest: false, taste: 'tone' })
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const question = QUESTIONS[index]
  const last = index === QUESTIONS.length - 1

  function set<K extends keyof CheckInAnswers>(key: K, value: CheckInAnswers[K], advance = true) {
    const next = { ...draft, [key]: value }
    setDraft(next)
    if (!advance) return
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    advanceTimer.current = setTimeout(() => setIndex((i) => Math.min(i + 1, QUESTIONS.length - 1)), ADVANCE_MS)
  }

  function back() {
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    setIndex((i) => Math.max(0, i - 1))
  }

  function finish() {
    const d = draft
    if (
      d.mood === undefined || d.energy === undefined || d.tension === undefined ||
      d.vitality === undefined || d.control === undefined || d.destination === undefined ||
      d.minutes === undefined || d.headphones === undefined
    ) {
      return
    }
    onDone(scoreCheckIn({
      mood: d.mood,
      energy: d.energy,
      tension: d.tension,
      vitality: d.vitality,
      control: d.control,
      destination: d.destination,
      minutes: d.minutes,
      headphones: d.headphones,
      phoneOnChest: d.phoneOnChest ?? false,
      taste: d.taste ?? 'tone',
    }))
  }

  return (
    <main className="screen checkin" aria-labelledby="q-title">
      <div className="checkin-top">
        <button type="button" className="pv-link" onClick={back} disabled={index === 0}>
          Back
        </button>
        <span className="pv-label">
          {index + 1} / {QUESTIONS.length}
        </span>
      </div>
      <div className="checkin-progress" aria-hidden="true">
        <span style={{ width: `${((index + 1) / QUESTIONS.length) * 100}%` }} />
      </div>

      <h1 id="q-title" className="checkin-title">
        {question.title}
      </h1>

      {question.kind === 'scale' && (
        <QuestionScale
          key={question.id}
          name={question.title}
          min={question.min}
          max={question.max}
          low={question.low}
          high={question.high}
          value={(draft[question.id as ScaleId] as number | undefined) ?? null}
          onChange={(v) => set(question.id, v)}
        />
      )}

      {question.kind === 'destination' && (
        <div className="choice-list" role="radiogroup" aria-labelledby="q-title">
          {question.options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={draft.destination === o.value}
              className={`choice${draft.destination === o.value ? ' is-on' : ''}`}
              onClick={() => set('destination', o.value)}
            >
              <span className="choice-label">{o.label}</span>
              {o.hint && <span className="choice-hint">{o.hint}</span>}
            </button>
          ))}
        </div>
      )}

      {question.kind === 'minutes' && (
        <div className="choice-grid" role="radiogroup" aria-labelledby="q-title">
          {question.options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={draft.minutes === o.value}
              className={`choice${draft.minutes === o.value ? ' is-on' : ''}`}
              onClick={() => set('minutes', o.value)}
            >
              <span className="choice-label">{o.label}</span>
            </button>
          ))}
        </div>
      )}

      {question.kind === 'setting' && (
        <div className="setting">
          <Toggle
            label="Headphones on?"
            options={[{ v: true, l: 'Yes' }, { v: false, l: 'No' }]}
            value={draft.headphones}
            onChange={(v) => set('headphones', v, false)}
          />
          <Toggle
            label="Can the phone rest on your chest?"
            options={[{ v: true, l: 'Yes' }, { v: false, l: 'No' }]}
            value={draft.phoneOnChest}
            onChange={(v) => set('phoneOnChest', v, false)}
          />
          <Toggle<SoundTaste>
            label="Sound"
            options={[{ v: 'tone', l: 'Pure tone' }, { v: 'music', l: 'Music' }, { v: 'rain', l: 'Rain' }]}
            value={draft.taste}
            onChange={(v) => set('taste', v, false)}
          />
          <p className="pv-small">Music and rain arrive in a later step; pure tone plays for now.</p>
        </div>
      )}

      {last && (
        <button type="button" className="pv-primary checkin-done" disabled={draft.headphones === undefined} onClick={finish}>
          See my route
        </button>
      )}
    </main>
  )
}

interface ToggleProps<T> {
  label: string
  options: { v: T; l: string }[]
  value: T | undefined
  onChange: (value: T) => void
}

function Toggle<T extends string | boolean>({ label, options, value, onChange }: ToggleProps<T>) {
  return (
    <div className="toggle" role="radiogroup" aria-label={label}>
      <span className="toggle-label">{label}</span>
      <div className="toggle-row">
        {options.map((o) => (
          <button
            key={String(o.v)}
            type="button"
            role="radio"
            aria-checked={value === o.v}
            className={`pv-quiet${value === o.v ? ' is-on' : ''}`}
            onClick={() => onChange(o.v)}
          >
            {o.l}
          </button>
        ))}
      </div>
    </div>
  )
}
