/**
 * AS-8 headphone check as a pure state machine.
 *
 * Each round plays one short tone in one ear, chosen at random, and the person
 * says which ear. Two rounds must both be right (a guesser passes 1 in 4). On
 * a phone speaker the sides are indistinguishable, so the check fails and the
 * app offers the monaural beat instead. The result is never persisted: it is
 * valid only for the engine instance (this session) that ran it.
 */

export type Ear = 'left' | 'right'

export const HEADPHONE_TEST_ROUNDS = 2

export type HeadphoneTestState =
  | { status: 'idle' }
  | { status: 'playing'; round: number; ear: Ear; answers: Ear[]; plan: Ear[] }
  | { status: 'asking'; round: number; ear: Ear; answers: Ear[]; plan: Ear[] }
  | { status: 'passed' }
  | { status: 'failed' }

export function makePlan(random: () => number = Math.random, rounds = HEADPHONE_TEST_ROUNDS): Ear[] {
  return Array.from({ length: rounds }, () => (random() < 0.5 ? 'left' : 'right'))
}

export function startTest(plan: Ear[]): HeadphoneTestState {
  if (plan.length === 0) throw new Error('A headphone test needs at least one round.')
  return { status: 'playing', round: 0, ear: plan[0], answers: [], plan }
}

/** The tone for the current round has finished: ask which ear. */
export function toneFinished(state: HeadphoneTestState): HeadphoneTestState {
  return state.status === 'playing' ? { ...state, status: 'asking' } : state
}

export function answer(state: HeadphoneTestState, heard: Ear): HeadphoneTestState {
  if (state.status !== 'asking') return state
  const answers = [...state.answers, heard]
  if (heard !== state.ear) return { status: 'failed' }
  const round = state.round + 1
  if (round >= state.plan.length) return { status: 'passed' }
  return { status: 'playing', round, ear: state.plan[round], answers, plan: state.plan }
}

/** "I can't tell" is a failure, not a skip. */
export function cannotTell(state: HeadphoneTestState): HeadphoneTestState {
  return state.status === 'asking' || state.status === 'playing' ? { status: 'failed' } : state
}
