// The orders for the streets behind a fallen wall (pure: no page, no Three): which places are taken first, when that is
// given up, and every word that is said of it. Every number of the feature is in `STREETS`.
import type { InnerZoneId } from '../../bases/siege/inner/index.ts'

export type DetourId = 'guns' | 'help' | 'split'
export type Part = 'detour' | 'storm'

export interface Detour {
  id: DetourId
  name: string
  does: string
  /** pressed while the tray is open: the keys the plans before the wall had, which cannot be given in here */
  key: string
  /** what is taken before the Plaza; two places share the squads out */
  places: readonly InnerZoneId[]
  /** the announcer, as it begins and once the places are ours */
  call: string
  done: string
  /** the Orders button's line in each part */
  word: Readonly<Record<Part, string>>
}

export const DETOURS: readonly Detour[] = [
  {
    id: 'guns', name: 'Quiet Guns', does: 'Workshop first', key: 'Digit7', places: ['forge'],
    call: 'To the Workshop! Starve their guns!', done: 'The Workshop is ours. Their guns slow down!', word: { detour: 'To the Workshop', storm: 'Storm on!' },
  },
  {
    id: 'help', name: 'Cut Off Help', does: 'Training Ground', key: 'Digit8', places: ['barracks'],
    call: 'To the Training Ground! No more help for them!', done: 'The Training Ground is ours. No more help comes!', word: { detour: 'To the Grounds', storm: 'Storm on!' },
  },
  {
    id: 'split', name: 'Split Up', does: 'Both at once', key: 'Digit9', places: ['forge', 'barracks'],
    call: 'Split up! Take both sides of the base!', done: 'Both sides are ours. All together now!', word: { detour: 'Splitting up', storm: 'Storm on!' },
  },
]
export const detourOf = (id: DetourId): Detour => DETOURS.find((d) => d.id === id)!

export const STREETS = {
  /** seconds between two looks at the fight */
  look: 0.25,
  /** with this much of the siege's time left (s) a detour is given up, and none can be begun (the Plaza and the Citadel
   *  take 23 s to hold, and the way there and the guards the rest) */
  late: 70,
} as const

export const SAY = {
  before: 'Only inside the walls.',
  over: 'Not now.',
  nobody: 'No squad left to order.',
  same: 'Under way already.',
  one: 'It takes two squads.',
  late: 'Too late for that: take the Citadel.',
  ours: { guns: 'The Workshop is ours already.', help: 'The Training Ground is ours already.', split: 'One side is ours already.' },
  noGuns: 'No gun of theirs stands any more.',
  /** the announcer, when time runs short on the way */
  short: 'Time runs short. On to the Citadel!',
} as const
