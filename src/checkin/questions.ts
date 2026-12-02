/**
 * The 8 check-in questions, in our own words (SAM / UMACL / HAAS wording is
 * not copied until their licences are cleared). English for now; Catalan and
 * Spanish come with i18n.
 */

import { SESSION_MINUTE_CHOICES, type DestinationId, type SessionMinutes } from './scoring'

export type ScaleId = 'mood' | 'energy' | 'tension' | 'vitality' | 'control'

export interface ScaleQuestion {
  kind: 'scale'
  id: ScaleId
  title: string
  min: number
  max: number
  low: string
  high: string
}

export interface ChoiceOption<T> {
  value: T
  label: string
  hint?: string
}

export interface DestinationQuestion {
  kind: 'destination'
  id: 'destination'
  title: string
  options: ChoiceOption<DestinationId>[]
}

export interface MinutesQuestion {
  kind: 'minutes'
  id: 'minutes'
  title: string
  options: ChoiceOption<SessionMinutes>[]
}

export interface SettingQuestion {
  kind: 'setting'
  id: 'setting'
  title: string
}

export type Question = ScaleQuestion | DestinationQuestion | MinutesQuestion | SettingQuestion

export const QUESTIONS: Question[] = [
  { kind: 'scale', id: 'mood', title: 'How do you feel right now?', min: 1, max: 9, low: 'Unpleasant', high: 'Pleasant' },
  { kind: 'scale', id: 'energy', title: 'How much energy do you have?', min: 1, max: 9, low: 'Drained', high: 'Charged' },
  { kind: 'scale', id: 'tension', title: 'How tense or restless are you?', min: 0, max: 4, low: 'Not at all', high: 'Very' },
  { kind: 'scale', id: 'vitality', title: 'How awake and lively are you?', min: 0, max: 4, low: 'Not at all', high: 'Very' },
  { kind: 'scale', id: 'control', title: 'How much in control do you feel?', min: 1, max: 5, low: 'Carried along', high: 'In charge' },
  {
    kind: 'destination',
    id: 'destination',
    title: 'Where do you want to go?',
    options: [
      { value: 'calm', label: 'Calm', hint: 'Settle and soften' },
      { value: 'focus', label: 'Focus', hint: 'Clear and steady' },
      { value: 'energy', label: 'Energy', hint: 'Lift and brighten' },
      { value: 'sleep', label: 'Sleep', hint: 'Wind all the way down' },
    ],
  },
  {
    kind: 'minutes',
    id: 'minutes',
    title: 'How long?',
    options: SESSION_MINUTE_CHOICES.map((m) => ({ value: m, label: `${m} min` })),
  },
  { kind: 'setting', id: 'setting', title: 'How are you listening?' },
]
