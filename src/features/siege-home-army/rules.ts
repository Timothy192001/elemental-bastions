// The defender's own army outside the walls: its three orders, whom it goes for, and what the attackers bring along for it.
// Pure, and every number of it. Where the lines are and when a squad gives ground is `siege-field-army`'s, for the enemy's
// army and the player's stand on the same ground. World metres: the wall's face at FACE, the attackers come from -z.
export type OrderId = 'line' | 'back' | 'strike'

export interface OrderInfo {
  id: OrderId
  name: string
  does: string
  /** pressed while the tray is open: 1 to 5 are the tray's own, 6 the repair crew's */
  key: string
  /** what the announcer says as it is given */
  word: string
}

export const ORDERS: readonly OrderInfo[] = [
  { id: 'line', name: 'Field Line', does: 'Hold the roads', key: 'Digit7', word: 'Field army: hold the roads!' },
  { id: 'back', name: 'Under Guns', does: 'Lure them in', key: 'Digit8', word: 'Field army: back under the guns!' },
  { id: 'strike', name: 'Strike Back', does: 'All on one squad', key: 'Digit9', word: 'Field army: all at their first squad!' },
]
export const orderOf = (id: OrderId): OrderInfo => ORDERS.find((o) => o.id === id)!

export const HOME = {
  /** squads of levies the attackers bring along for it, for each squad out there: they come up as others fall */
  relief: 0.75,
  /** a squad of the first line falls back with this share of it left, sooner than the enemy's levies do */
  yields: 0.7,
  /** seconds between two looks at the field; a place that moved less than `same` (m) is no new order */
  look: 0.25,
  same: 1.6,
  /** with the first of them this near to the first line (m), a squad on a road nobody comes down goes to where they do come */
  chosen: 22,
  /** whoever comes this near is gone for, no further than `leash` from the squad's place (m); under the guns they stay close */
  notice: 17,
  leash: { line: 15, back: 8 },
  /** a countercharge: seconds it lasts, seconds until the next, and how far from the attackers' camp it turns round (m) */
  strike: { lasts: 14, rest: 20, camp: 14 },
  /** this near to where it was sent (m), a squad is there */
  there: 4,
  /** squads that go for one foe come at it side by side, this far apart (m) */
  abreast: 4.5,
} as const

export const LINES = {
  met: 'Your army holds the field. Its orders: Orders, More.',
  first: 'Your first line falls back to the wall!',
  lost: 'The field is lost. Hold the wall!',
} as const
export type Line = keyof typeof LINES

/** Whose turn it is not yet, in words. */
export const restWord = (seconds: number): string => `They catch their breath: ${Math.ceil(seconds)} s.`
