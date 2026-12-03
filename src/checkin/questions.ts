/**
 * Check-in questions v2 (docs/Plantavibras — Check-in questions v2): they
 * count real things in your life, with big steps and a slightly playful
 * voice, like the old "Breve test vibracional" form. The wording lives in
 * src/i18n (CA default, ES, IT, EN); `questionsFor(t)` builds the tuners in
 * the chosen language.
 */

import {
  CAFFEINE_MAX,
  DESTINATION_IDS,
  OPEN_LOOP_CHOICES,
  SESSION_MINUTE_CHOICES,
  SLEEP_HOURS_MAX,
  type BodySpot,
  type CheckInAnswers,
} from './scoring'
import { PRACTICE_CHOICES, SCREEN_HOUR_CHOICES } from './profile'
import type { Strings } from '../i18n/en'

export interface ChoiceOption<T> {
  value: T
  label: string
  hint?: string
}

type ChoiceField = 'weather' | 'sleepHours' | 'openLoops' | 'destination' | 'landscape' | 'minutes'

export interface ChoiceQuestion<K extends ChoiceField = ChoiceField> {
  kind: 'choice'
  id: K
  title: string
  layout: 'list' | 'grid'
  options: ChoiceOption<CheckInAnswers[K]>[]
}

export interface TightQuestion {
  kind: 'tight'
  id: 'tight'
  title: string
  options: ChoiceOption<BodySpot>[]
}

/** Tap at each in-breath; the rate sets the pad's note length, the pacer and the trip vignette. */
export interface BreathQuestion {
  kind: 'breath'
  id: 'breathTapBpm'
  title: string
}

/** Optional body counts: heartbeats, caffeine. Each can be skipped. */
export interface BodyQuestion {
  kind: 'body'
  id: 'body'
  title: string
}

/** Asked once, then kept on the device. */
export interface ProfileQuestion {
  kind: 'profile'
  id: 'profile'
  title: string
}

export interface SettingQuestion {
  kind: 'setting'
  id: 'setting'
  title: string
}

export type Question = ChoiceQuestion | TightQuestion | BreathQuestion | BodyQuestion | ProfileQuestion | SettingQuestion

const opts = <T extends string>(labels: Record<T, string>): ChoiceOption<T>[] =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }))

/** The 8 core questions, plus the optional body counts and (first time) the profile. */
export function questionsFor(t: Strings): Question[] {
  const q = t.questions
  return [
    { kind: 'choice', id: 'weather', title: q.weather, layout: 'grid', options: opts(t.weather) },
    { kind: 'tight', id: 'tight', title: q.tight, options: opts(t.spot) },
    { kind: 'breath', id: 'breathTapBpm', title: q.breathTapBpm },
    {
      kind: 'choice',
      id: 'sleepHours',
      title: q.sleepHours,
      layout: 'grid',
      options: Array.from({ length: SLEEP_HOURS_MAX + 1 }, (_, h) => ({
        value: h,
        label: h === SLEEP_HOURS_MAX ? `${h}+` : String(h),
      })),
    },
    {
      kind: 'choice',
      id: 'openLoops',
      title: q.openLoops,
      layout: 'grid',
      options: OPEN_LOOP_CHOICES.map((n) => ({ value: n, label: n === 15 ? '15+' : String(n) })),
    },
    {
      kind: 'choice',
      id: 'destination',
      title: q.destination,
      layout: 'grid',
      options: DESTINATION_IDS.map((d) => ({ value: d, label: t.destPlace[d], hint: t.dest[d] })),
    },
    { kind: 'choice', id: 'landscape', title: q.landscape, layout: 'grid', options: opts(t.landscape) },
    {
      kind: 'choice',
      id: 'minutes',
      title: q.minutes,
      layout: 'grid',
      options: SESSION_MINUTE_CHOICES.map((m) => ({ value: m, label: t.tune.minutes(m) })),
    },
    { kind: 'body', id: 'body', title: q.body },
    { kind: 'profile', id: 'profile', title: q.profile },
    { kind: 'setting', id: 'setting', title: q.setting },
  ]
}

export const CAFFEINE_OPTIONS: ChoiceOption<number>[] = Array.from({ length: CAFFEINE_MAX + 1 }, (_, n) => ({
  value: n,
  label: n === CAFFEINE_MAX ? `${n}+` : String(n),
}))

export const PRACTICE_OPTIONS: ChoiceOption<number>[] = PRACTICE_CHOICES.map((n) => ({ value: n, label: String(n) }))
export const SCREEN_HOUR_OPTIONS: ChoiceOption<number>[] = SCREEN_HOUR_CHOICES.map((n) => ({
  value: n,
  label: n === 10 ? '10+' : String(n),
}))
