import { useEffect, useRef, useState } from 'react'
import {
  CAFFEINE_OPTIONS,
  LISTENING_LABEL,
  NOISE_LABEL,
  PRACTICE_OPTIONS,
  QUESTIONS,
  SCREEN_HOUR_OPTIONS,
  SLEEP_SOUND_LABEL,
  type ChoiceOption,
  type ChoiceQuestion,
  type Question,
} from '../checkin/questions'
import { PLANTS_MAX, SLEEP_SOUNDS, type Profile, type SleepSound } from '../checkin/profile'
import {
  LISTENINGS,
  NOISES,
  breathBpm,
  pulseBpm,
  scoreCheckIn,
  type BodySpot,
  type CheckInAnswers,
  type CheckInResult,
  type Listening,
  type Noise,
} from '../checkin/scoring'
import { suggestsChest, suggestsRest } from '../scape/personalize'

interface CheckInScreenProps {
  /** First check-in on this device: ask the profile questions too. */
  askProfile: boolean
  onDone: (result: CheckInResult, profile: Profile | null) => void
}

type Draft = Partial<CheckInAnswers>

const ADVANCE_MS = 280

/**
 * Questions v2, one per screen, no scrolling. Single choices advance on their
 * own; multi-choice and optional screens have a Next button.
 */
export function CheckInScreen({ askProfile, onDone }: CheckInScreenProps) {
  const questions = QUESTIONS.filter((q) => q.kind !== 'profile' || askProfile)
  const [index, setIndex] = useState(0)
  const [draft, setDraft] = useState<Draft>({ tight: [] })
  const [profile, setProfile] = useState<Profile>({})
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const question = questions[index]
  const last = index === questions.length - 1

  useEffect(() => () => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
  }, [])

  function next() {
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    setIndex((i) => Math.min(i + 1, questions.length - 1))
  }

  function set<K extends keyof CheckInAnswers>(key: K, value: CheckInAnswers[K], advance = true) {
    setDraft((d) => ({ ...d, [key]: value }))
    if (!advance) return
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    advanceTimer.current = setTimeout(next, ADVANCE_MS)
  }

  function back() {
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    setIndex((i) => Math.max(0, i - 1))
  }

  const complete =
    draft.weather !== undefined &&
    draft.tight !== undefined &&
    draft.sleepHours !== undefined &&
    draft.openLoops !== undefined &&
    draft.destination !== undefined &&
    draft.landscape !== undefined &&
    draft.minutes !== undefined &&
    draft.listening !== undefined &&
    draft.noise !== undefined

  function finish() {
    if (!complete) return
    const answers: CheckInAnswers = {
      weather: draft.weather!,
      tight: draft.tight!,
      sleepHours: draft.sleepHours!,
      openLoops: draft.openLoops!,
      destination: draft.destination!,
      landscape: draft.landscape!,
      minutes: draft.minutes!,
      listening: draft.listening!,
      noise: draft.noise!,
    }
    if (draft.heartbeats10s) answers.heartbeats10s = draft.heartbeats10s
    if (draft.breaths30s) answers.breaths30s = draft.breaths30s
    if (draft.caffeine !== undefined) answers.caffeine = draft.caffeine
    onDone(scoreCheckIn(answers), askProfile ? profile : null)
  }

  return (
    <main className="screen checkin" aria-labelledby="q-title">
      <div className="checkin-top">
        <button type="button" className="pv-link" onClick={back} disabled={index === 0}>
          Back
        </button>
        <span className="pv-label">
          {index + 1} / {questions.length}
        </span>
      </div>
      <div className="checkin-progress" aria-hidden="true">
        <span style={{ width: `${((index + 1) / questions.length) * 100}%` }} />
      </div>

      <h1 id="q-title" className="checkin-title">
        {question.title}
      </h1>

      <QuestionBody question={question} draft={draft} set={set} profile={profile} setProfile={setProfile} />

      {(question.kind === 'tight' || question.kind === 'body' || question.kind === 'profile') && !last && (
        <button type="button" className="pv-primary checkin-done" onClick={next}>
          {question.kind === 'tight' && draft.tight?.length === 0 ? 'Nowhere' : isEmptyOptional(question, draft, profile) ? 'Skip' : 'Next'}
        </button>
      )}

      {last && (
        <button type="button" className="pv-primary checkin-done" disabled={!complete} onClick={finish}>
          See my route
        </button>
      )}
    </main>
  )
}

function isEmptyOptional(q: Question, d: Draft, p: Profile) {
  if (q.kind === 'body') return !d.heartbeats10s && !d.breaths30s && d.caffeine === undefined
  if (q.kind === 'profile') return Object.keys(p).length === 0
  return false
}

interface BodyProps {
  question: Question
  draft: Draft
  set: <K extends keyof CheckInAnswers>(key: K, value: CheckInAnswers[K], advance?: boolean) => void
  profile: Profile
  setProfile: (p: Profile) => void
}

function QuestionBody({ question, draft, set, profile, setProfile }: BodyProps) {
  switch (question.kind) {
    case 'choice':
      return <ChoiceBody question={question} draft={draft} set={set} />
    case 'tight': {
      const tight = draft.tight ?? []
      const toggle = (spot: BodySpot) =>
        set('tight', tight.includes(spot) ? tight.filter((s) => s !== spot) : [...tight, spot], false)
      return (
        <>
          <p className="pv-small">Tap all that apply.</p>
          <div className="choice-grid" role="group" aria-labelledby="q-title">
            {question.options.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={tight.includes(o.value)}
                className={`choice${tight.includes(o.value) ? ' is-on' : ''}`}
                onClick={() => toggle(o.value)}
              >
                <span className="choice-label">{o.label}</span>
              </button>
            ))}
          </div>
        </>
      )
    }
    case 'body':
      return (
        <div className="setting">
          <CountItem
            label="Hand on your chest: count heartbeats for 10 s"
            seconds={10}
            max={40}
            value={draft.heartbeats10s}
            onChange={(v) => set('heartbeats10s', v, false)}
            result={(n) => `${pulseBpm(n)} a minute`}
          />
          <CountItem
            label="Count your breaths for 30 s"
            seconds={30}
            max={30}
            value={draft.breaths30s}
            onChange={(v) => set('breaths30s', v, false)}
            result={(n) => `${breathBpm(n)} a minute`}
          />
          <Toggle
            label="Coffees, teas or mate so far?"
            options={CAFFEINE_OPTIONS.map((o) => ({ v: o.value, l: o.label }))}
            value={draft.caffeine}
            onChange={(v) => set('caffeine', v, false)}
          />
          <p className="pv-small">Each one can be skipped. Counts stay on this phone.</p>
        </div>
      )
    case 'profile':
      return (
        <div className="setting">
          <Toggle
            label="Spiritual practices a year"
            options={PRACTICE_OPTIONS.map((o) => ({ v: o.value, l: o.label }))}
            value={profile.practicesPerYear}
            onChange={(v) => setProfile({ ...profile, practicesPerYear: v as Profile['practicesPerYear'] })}
          />
          <Toggle<SleepSound>
            label="What would you fall asleep to?"
            options={SLEEP_SOUNDS.map((s) => ({ v: s, l: SLEEP_SOUND_LABEL[s] }))}
            value={profile.fallAsleepTo}
            onChange={(v) => setProfile({ ...profile, fallAsleepTo: v })}
          />
          <Toggle
            label="Screen hours a day"
            options={SCREEN_HOUR_OPTIONS.map((o) => ({ v: o.value, l: o.label }))}
            value={profile.screenHours}
            onChange={(v) => setProfile({ ...profile, screenHours: v })}
          />
          <Stepper
            label="How many plants live with you?"
            max={PLANTS_MAX}
            value={profile.plants}
            onChange={(v) => setProfile({ ...profile, plants: v })}
          />
          <p className="pv-small">Asked once, kept on this phone.</p>
        </div>
      )
    case 'setting': {
      const chest = draft.tight ? suggestsChest({ tight: draft.tight }) : false
      return (
        <div className="setting">
          <Toggle<Listening>
            label="Listening with"
            options={LISTENINGS.map((l) => ({ v: l, l: LISTENING_LABEL[l] }))}
            value={draft.listening}
            onChange={(v) => set('listening', v, false)}
          />
          {chest && draft.listening !== 'chest' && (
            <p className="pv-small">Your chest or belly is tight: resting the phone on your chest may help.</p>
          )}
          <Toggle<Noise>
            label="Noise around you"
            options={NOISES.map((n) => ({ v: n, l: NOISE_LABEL[n] }))}
            value={draft.noise}
            onChange={(v) => set('noise', v, false)}
          />
        </div>
      )
    }
  }
}

function ChoiceBody({ question, draft, set }: { question: ChoiceQuestion; draft: Draft; set: BodyProps['set'] }) {
  const rest = question.id === 'destination' && draft.sleepHours !== undefined && suggestsRest({ sleepHours: draft.sleepHours })
  const current = draft[question.id]
  return (
    <>
      {rest && <p className="pv-small">A short night: the Shore or the Cave may suit.</p>}
      <div
        className={question.layout === 'list' ? 'choice-list' : `choice-grid${question.options.length > 7 ? ' choice-grid--dense' : ''}`}
        role="radiogroup"
        aria-labelledby="q-title"
      >
        {(question.options as ChoiceOption<CheckInAnswers[typeof question.id]>[]).map((o) => {
          const suggested = rest && (o.value === 'calm' || o.value === 'sleep')
          return (
            <button
              key={String(o.value)}
              type="button"
              role="radio"
              aria-checked={current === o.value}
              className={`choice${current === o.value ? ' is-on' : ''}${suggested ? ' is-suggested' : ''}`}
              onClick={() => set(question.id, o.value as never)}
            >
              <span className="choice-label">{o.label}</span>
              {o.hint && <span className="choice-hint">{o.hint}</span>}
            </button>
          )
        })}
      </div>
    </>
  )
}

interface CountItemProps {
  label: string
  seconds: number
  max: number
  value: number | undefined
  onChange: (value: number | undefined) => void
  result: (n: number) => string
}

/** A timed count: start the timer, count, then enter the number. */
function CountItem({ label, seconds, max, value, onChange, result }: CountItemProps) {
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    if (left === null || left <= 0) return
    const t = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(t)
  }, [left])
  const running = left !== null && left > 0

  return (
    <div className="toggle">
      <span className="toggle-label">{label}</span>
      <div className="toggle-row">
        <button type="button" className="pv-quiet" disabled={running} onClick={() => setLeft(seconds)}>
          {running ? `${left} s…` : left === 0 ? 'Again' : `Start ${seconds} s`}
        </button>
        <Stepper label="Count" max={max} value={value} onChange={onChange} compact />
      </div>
      {value ? <span className="pv-small">{result(value)}</span> : null}
    </div>
  )
}

interface StepperProps {
  label: string
  max: number
  value: number | undefined
  onChange: (value: number | undefined) => void
  compact?: boolean
}

function Stepper({ label, max, value, onChange, compact }: StepperProps) {
  const control = (
    <span className="stepper">
      <button type="button" className="pv-quiet" aria-label={`${label}: less`} onClick={() => onChange(value ? value - 1 || undefined : undefined)}>
        −
      </button>
      <input
        className="pv-num stepper-value"
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        aria-label={label}
        value={value ?? ''}
        placeholder="–"
        onChange={(e) => {
          const n = Math.round(Number(e.target.value))
          onChange(e.target.value === '' || !Number.isFinite(n) ? undefined : Math.min(max, Math.max(0, n)))
        }}
      />
      <button type="button" className="pv-quiet" aria-label={`${label}: more`} onClick={() => onChange(Math.min(max, (value ?? 0) + 1))}>
        +
      </button>
    </span>
  )
  if (compact) return control
  return (
    <div className="toggle">
      <span className="toggle-label">{label}</span>
      <div className="toggle-row">{control}</div>
    </div>
  )
}

interface ToggleProps<T> {
  label: string
  options: { v: T; l: string }[]
  value: T | undefined
  onChange: (value: T) => void
}

function Toggle<T extends string | number | boolean>({ label, options, value, onChange }: ToggleProps<T>) {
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
