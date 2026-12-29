// Who speaks at the start of a duel's round, and what is said. Pure: no page. README.md.

/** What the game's own standoff line has as its title while a standoff is on, and once it was walked out of (game.ts). */
export const ASKING = 'Standoff'
const SKIPPED = 'Standoff skipped'
/** The round's call that comes in the same moment as the standoff. Any other call ("K.O.") is news and goes first. */
const GO = 'hajime!'

export interface Words {
  title: string
  hint: string
}

const FOOT = 'Let go when their foot slides.'
/** One object each, kept: who asks twice is told nothing new. */
const ASK: Words = { title: 'Standoff: hold Punch', hint: `${FOOT} Move to skip.` }
/** (Once Punch is down there is no skipping any more.) */
const WAIT: Words = { title: 'Steady…', hint: FOOT }
/** How it went, by the game's title, and what to do about it the next time. */
const ENDS: Readonly<Record<string, Words>> = {
  'Clean Draw': { title: 'Clean Draw', hint: 'You struck first.' },
  'Too soon': { title: 'Too soon', hint: 'Hold Punch until their foot slides.' },
  Fooled: { title: 'Fooled', hint: 'A feint: their foot never moved.' },
  'Too late': { title: 'Too late', hint: 'Let go as soon as their foot slides.' },
}

export interface Says {
  /** the game's own line is up: it is out of sight, and the start card with it */
  on: boolean
  /** what stands on the page for the standoff, or nothing */
  words: Words | null
  /** the round's call waits */
  hush: boolean
  /** Punch is the button to press: lit, and lit steadily once it is held */
  punch: '' | 'press' | 'hold'
}

const QUIET: Says = { on: false, words: null, hush: false, punch: '' }
const HELD_BACK: Says = { ...QUIET, on: true }
const WALKED_OUT: Words = { title: SKIPPED, hint: '' }

/**
 * One voice at a time. `title`: the game's standoff line ('' while it is hidden); `call`: the round's call ('' likewise);
 * `held`: Punch is down.
 */
export function speak(title: string, call: string, held: boolean): Says {
  if (!title) return QUIET
  if (call && call.toLowerCase() !== GO) return HELD_BACK
  // (who walked out of it wants to fight: "Hajime!" is the word for that, if it is still up)
  if (title === SKIPPED) return call ? HELD_BACK : { on: true, words: WALKED_OUT, hush: false, punch: '' }
  if (title === ASKING) return { on: true, words: held ? WAIT : ASK, hush: true, punch: held ? 'hold' : 'press' }
  // (a title of tomorrow is passed on as it is)
  return { on: true, words: ENDS[title] ?? { title, hint: '' }, hush: true, punch: '' }
}
