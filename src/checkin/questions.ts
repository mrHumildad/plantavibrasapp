/**
 * Check-in questions v2 (docs/Plantavibras — Check-in questions v2): they
 * count real things in your life, with big steps and a slightly playful
 * voice, like the old "Breve test vibracional" form. The wording lives in
 * src/i18n (CA default, ES, IT, EN); `questionsFor(t)` builds the tuners in
 * the chosen language.
 */

import {
  CAFFEINE_MAX,
  COVID_DOSES_MAX,
  DREAMS_WEEK_MAX,
  NEED_DESTINATIONS,
  OPEN_LOOPS_MAX,
  ORGASMS_WEEK_MAX,
  SLEEP_HOURS_MAX,
  type BodySpot,
  type CheckInAnswers,
} from './scoring'
import { PRACTICE_CHOICES, PRACTICES_MAX, SCREEN_HOUR_CHOICES } from './profile'
import type { Strings } from '../i18n/en'

export interface ChoiceOption<T> {
  value: T
  label: string
  hint?: string
}

type ChoiceField =
  | 'weather'
  | 'sleepHours'
  | 'openLoops'
  | 'destination'
  | 'landscape'
  | 'minutes'
  | 'covidDoses'
  | 'orgasmsWeek'
  | 'dreamsWeek'

export interface ChoiceQuestion<K extends ChoiceField = ChoiceField> {
  kind: 'choice'
  id: K
  title: string
  /** 'slider': numeric options on a stepped slider (TuneSlider). */
  layout: 'list' | 'grid' | 'slider'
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

/** A single choice kept on the profile (pv.profile), not in the check-in. */
export interface ProfileChoiceQuestion {
  kind: 'profileChoice'
  id: 'screenHours' | 'practicesPerYear'
  title: string
  options: ChoiceOption<number>[]
}

export type Question =
  | ChoiceQuestion
  | TightQuestion
  | BreathQuestion
  | BodyQuestion
  | ProfileQuestion
  | SettingQuestion
  | ProfileChoiceQuestion

/** 0 … max, the last one shown as "max+" when `plus`. */
const counts = (max: number, plus = false): ChoiceOption<number>[] =>
  Array.from({ length: max + 1 }, (_, n) => ({ value: n, label: plus && n === max ? `${n}+` : String(n) }))

/**
 * The tuners: hours slept and open loops (from v2), then the questions of the
 * "Breve test vibracional" form, in its order, ending with the priority need
 * (which picks the destination). The weather, tight, breath, landscape, body,
 * profile and setting tuners are off for now; their answers take SKIP_DEFAULTS.
 */
export function questionsFor(t: Strings): Question[] {
  const q = t.questions
  return [
    { kind: 'choice', id: 'sleepHours', title: q.sleepHours, layout: 'slider', options: counts(SLEEP_HOURS_MAX, true) },
    { kind: 'choice', id: 'openLoops', title: q.openLoops, layout: 'slider', options: counts(OPEN_LOOPS_MAX, true) },
    { kind: 'profileChoice', id: 'screenHours', title: q.screenHours, options: counts(SCREEN_HOURS_FORM_MAX, true) },
    { kind: 'profileChoice', id: 'practicesPerYear', title: q.practices, options: counts(PRACTICES_MAX) },
    { kind: 'choice', id: 'dreamsWeek', title: q.dreams, layout: 'slider', options: counts(DREAMS_WEEK_MAX) },
    { kind: 'choice', id: 'covidDoses', title: q.covidDoses, layout: 'slider', options: counts(COVID_DOSES_MAX) },
    { kind: 'choice', id: 'orgasmsWeek', title: q.orgasmsWeek, layout: 'slider', options: counts(ORGASMS_WEEK_MAX, true) },
    {
      kind: 'choice',
      id: 'destination',
      title: q.need,
      layout: 'list',
      options: NEED_DESTINATIONS.map((d) => ({ value: d, label: t.need[d] })),
    },
  ]
}

/** The form asks screen hours 0 … 10 (10 = 10 or more). */
export const SCREEN_HOURS_FORM_MAX = 10

export const CAFFEINE_OPTIONS: ChoiceOption<number>[] = Array.from({ length: CAFFEINE_MAX + 1 }, (_, n) => ({
  value: n,
  label: n === CAFFEINE_MAX ? `${n}+` : String(n),
}))

export const PRACTICE_OPTIONS: ChoiceOption<number>[] = PRACTICE_CHOICES.map((n) => ({ value: n, label: String(n) }))
export const SCREEN_HOUR_OPTIONS: ChoiceOption<number>[] = SCREEN_HOUR_CHOICES.map((n) => ({
  value: n,
  label: n === 10 ? '10+' : String(n),
}))
