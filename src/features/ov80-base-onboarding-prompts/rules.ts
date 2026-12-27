// The first steps of a new base, pure: what they are, what of the player's own save counts as having done one, and what is
// kept on the device. No page, no storage. register.ts reads the save, banner.ts shows the list.
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'

export type StepId = 'build' | 'train' | 'siege'

export interface Step {
  id: StepId
  title: string
  /** Where to go for it: only the step that is next says so. */
  how: string
}

export const STEPS: readonly Step[] = [
  { id: 'build', title: 'Build something', how: 'Open Menu, then Build, and pick a plot.' },
  { id: 'train', title: 'Train a soldier', how: 'Walk to the Training Ground and go in.' },
  { id: 'siege', title: 'Launch a siege', how: 'At the War Gate: attack, or defend your walls.' },
]

export const FIRST = {
  key: 'eb_base_steps_v1',
  /** between two looks at the page (s) */
  look: 0.25,
  /** the base has to be clear this long before the list comes (s): not in the frame a curtain lifts */
  settle: 0.5,
  /** after a press the save is looked at, once whatever it did is stored (ms) */
  after: 300,
  /** the last words stay this long (s) */
  bye: 6,
} as const

/** What a screen of the game is to the list: a siege from the base, a place to watch for the steps, or nothing (null).
 *  `fromBase`: the match is the base's own, not the main menu's older siege mode. */
export function placeOf(mode: string, fromBase: boolean): 'siege' | 'home' | null {
  if (mode === 'siege') return fromBase ? 'siege' : null
  return mode === 'city' || mode === 'base' ? 'home' : null
}

// ---- what the player's save says --------------------------------------------------------------------------------------

type Counts = Readonly<Record<string, Readonly<Record<string, number>>>>

/** The parts of the save that are looked at (`Profile` in integration/stage2, and the outposts' plots). */
export interface Base {
  /** a plot of any faction's outpost is built on */
  built: boolean
  levels: Readonly<Record<string, number>>
  camps: Readonly<Partial<Record<FactionId, { readonly queue: readonly unknown[] }>>>
  rosters: Readonly<Partial<Record<FactionId, { readonly troops: Counts; readonly lastSiege: unknown }>>>
}

const anybody = (troops: Counts): boolean => Object.values(troops).some((tiers) => Object.values(tiers).some((n) => n > 0))

/** The steps that can be read off a save. */
export function doneIn(b: Base): StepId[] {
  const out: StepId[] = []
  if (b.built || Object.values(b.levels).some((n) => n > 1)) out.push('build')
  // (after a siege recruits may join by themselves: then soldiers alone do not say that any were trained)
  if (FACTION_IDS.some((f) => b.camps[f]?.queue.length || (b.rosters[f] && !b.rosters[f].lastSiege && anybody(b.rosters[f].troops)))) out.push('train')
  if (FACTION_IDS.some((f) => b.rosters[f]?.lastSiege)) out.push('siege')
  return out
}

// ---- how far they are ---------------------------------------------------------------------------------------------------

export interface Progress {
  /** gone through or put away: the list never comes again */
  over: boolean
  /** A step stays done, also when what was built is taken down again. */
  done: readonly StepId[]
}

/** What was stored. Null: nothing yet, or nothing that can be read. */
export function readProgress(text: string | null): Progress | null {
  try {
    const v: unknown = JSON.parse(text ?? 'null')
    if (typeof v !== 'object' || v === null) return null
    const { over, done } = v as { over?: unknown; done?: unknown }
    const had: readonly unknown[] = Array.isArray(done) ? done : []
    return { over: over === true, done: STEPS.map((s) => s.id).filter((id) => had.includes(id)) }
  } catch {
    return null
  }
}

/** The first look at a player: whoever has fought a siege before there was a list needs none. */
export function begin(b: Base): Progress {
  const done = doneIn(b)
  return { over: done.includes('siege'), done }
}

/** With these done as well; the same object if there is nothing new in them. */
export function mark(p: Progress, more: readonly StepId[]): Progress {
  if (p.over || more.every((id) => p.done.includes(id))) return p
  return { over: false, done: STEPS.map((s) => s.id).filter((id) => p.done.includes(id) || more.includes(id)) }
}

/** The step that says where to go; null when all are done. */
export const nextStep = (p: Progress): Step | null => STEPS.find((s) => !p.done.includes(s.id)) ?? null
