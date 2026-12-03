/**
 * Check-in questions v2 (docs/Plantavibras — Check-in questions v2): they
 * count real things in your life, with big steps and a slightly playful
 * voice, like the old "Breve test vibracional" form. English for now; the
 * Spanish wording from the doc is kept beside each title for i18n.
 */

import {
  CAFFEINE_MAX,
  OPEN_LOOP_CHOICES,
  SESSION_MINUTE_CHOICES,
  SLEEP_HOURS_MAX,
  type BodySpot,
  type CheckInAnswers,
  type DestinationId,
  type InnerWeather,
  type Landscape,
  type Listening,
  type Noise,
} from './scoring'
import { PRACTICE_CHOICES, SCREEN_HOUR_CHOICES, type SleepSound } from './profile'

export interface ChoiceOption<T> {
  value: T
  label: string
  hint?: string
}

export const DEST_LABEL: Record<DestinationId, string> = {
  calm: 'Calm',
  focus: 'Focus',
  energy: 'Energy',
  sleep: 'Sleep',
  connect: 'Connect',
}

export const WEATHER_LABEL: Record<InnerWeather, string> = {
  clear: 'Clear',
  breezy: 'Breezy',
  overcast: 'Overcast',
  fog: 'Fog',
  drizzle: 'Drizzle',
  storm: 'Storm',
  starry: 'Starry night',
}

export const SPOT_LABEL: Record<BodySpot, string> = {
  jaw: 'Jaw',
  shoulders: 'Shoulders',
  chest: 'Chest',
  belly: 'Belly',
  head: 'Head',
}

export const LANDSCAPE_LABEL: Record<Landscape, string> = {
  forest: 'Forest',
  sea: 'Sea',
  mountain: 'Mountain',
  desert: 'Desert',
  nightsky: 'Night sky',
  citydawn: 'City at dawn',
}

export const LISTENING_LABEL: Record<Listening, string> = {
  headphones: 'Headphones',
  speaker: 'Speaker',
  chest: 'Phone on chest',
}

export const NOISE_LABEL: Record<Noise, string> = {
  silent: 'Silent',
  murmur: 'Murmur',
  street: 'Street',
  loud: 'Loud',
}

export const SLEEP_SOUND_LABEL: Record<SleepSound, string> = {
  silence: 'Silence',
  rain: 'Rain',
  sea: 'Sea',
  fan: 'A fan',
  melody: 'A melody',
}

/** "3 knots", "1 knot", "no knots". */
export function knots(n: number) {
  return n === 0 ? 'no knots' : `${n} knot${n === 1 ? '' : 's'}`
}

type ChoiceField = 'weather' | 'sleepHours' | 'openLoops' | 'destination' | 'landscape' | 'minutes'

export interface ChoiceQuestion<K extends ChoiceField = ChoiceField> {
  kind: 'choice'
  id: K
  title: string
  titleEs: string
  layout: 'list' | 'grid'
  options: ChoiceOption<CheckInAnswers[K]>[]
}

export interface TightQuestion {
  kind: 'tight'
  id: 'tight'
  title: string
  titleEs: string
  options: ChoiceOption<BodySpot>[]
}

/** Optional body counts: heartbeats, breaths, caffeine. Each can be skipped. */
export interface BodyQuestion {
  kind: 'body'
  id: 'body'
  title: string
  titleEs: string
}

/** Asked once, then kept on the device. */
export interface ProfileQuestion {
  kind: 'profile'
  id: 'profile'
  title: string
  titleEs: string
}

export interface SettingQuestion {
  kind: 'setting'
  id: 'setting'
  title: string
  titleEs: string
}

export type Question = ChoiceQuestion | TightQuestion | BodyQuestion | ProfileQuestion | SettingQuestion

const opts = <T extends string>(labels: Record<T, string>, hints?: Partial<Record<T, string>>): ChoiceOption<T>[] =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value], hint: hints?.[value] }))

export const WEATHER_QUESTION: ChoiceQuestion<'weather'> = {
  kind: 'choice',
  id: 'weather',
  title: "What's the weather inside you?",
  titleEs: '¿Qué tiempo hace dentro de ti?',
  layout: 'grid',
  options: opts(WEATHER_LABEL),
}

export const TIGHT_QUESTION: TightQuestion = {
  kind: 'tight',
  id: 'tight',
  title: 'Where is it tight?',
  titleEs: '¿Dónde aprieta?',
  options: opts(SPOT_LABEL),
}

/** The 8 core questions, plus the optional body counts and (first time) the profile. */
export const QUESTIONS: Question[] = [
  WEATHER_QUESTION,
  TIGHT_QUESTION,
  {
    kind: 'choice',
    id: 'sleepHours',
    title: 'Hours slept last night?',
    titleEs: '¿Cuántas horas has dormido?',
    layout: 'grid',
    options: Array.from({ length: SLEEP_HOURS_MAX + 1 }, (_, h) => ({
      value: h,
      label: h === SLEEP_HOURS_MAX ? `${h}+` : String(h),
    })),
  },
  {
    kind: 'choice',
    id: 'openLoops',
    title: 'How many open loops in your head?',
    titleEs: '¿Cuántas cosas pendientes tienes en la cabeza?',
    layout: 'grid',
    options: OPEN_LOOP_CHOICES.map((n) => ({ value: n, label: n === 15 ? '15+' : String(n) })),
  },
  {
    kind: 'choice',
    id: 'destination',
    title: 'Where are you going?',
    titleEs: '¿Adónde vas?',
    layout: 'list',
    options: [
      { value: 'calm', label: 'Shore', hint: 'Calm' },
      { value: 'focus', label: 'Workshop', hint: 'Focus' },
      { value: 'energy', label: 'Summit', hint: 'Energy' },
      { value: 'sleep', label: 'Cave', hint: 'Sleep' },
      { value: 'connect', label: 'Square', hint: 'Connect' },
    ],
  },
  {
    kind: 'choice',
    id: 'landscape',
    title: 'What does it look like there?',
    titleEs: '¿Cómo es ese lugar?',
    layout: 'grid',
    options: opts(LANDSCAPE_LABEL),
  },
  {
    kind: 'choice',
    id: 'minutes',
    title: 'How long?',
    titleEs: '¿Cuánto tiempo?',
    layout: 'grid',
    options: SESSION_MINUTE_CHOICES.map((m) => ({ value: m, label: `${m} min` })),
  },
  { kind: 'body', id: 'body', title: 'Body counts (optional)', titleEs: 'Cuentas del cuerpo (opcional)' },
  { kind: 'profile', id: 'profile', title: 'A few things about you', titleEs: 'Algunas cosas sobre ti' },
  {
    kind: 'setting',
    id: 'setting',
    title: 'How are you listening, and how noisy is it?',
    titleEs: '¿Cómo escuchas y cuánto ruido hay?',
  },
]

export const CAFFEINE_OPTIONS: ChoiceOption<number>[] = Array.from({ length: CAFFEINE_MAX + 1 }, (_, n) => ({
  value: n,
  label: n === CAFFEINE_MAX ? `${n}+` : String(n),
}))

export const PRACTICE_OPTIONS: ChoiceOption<number>[] = PRACTICE_CHOICES.map((n) => ({ value: n, label: String(n) }))
export const SCREEN_HOUR_OPTIONS: ChoiceOption<number>[] = SCREEN_HOUR_CHOICES.map((n) => ({
  value: n,
  label: n === 10 ? '10+' : String(n),
}))
