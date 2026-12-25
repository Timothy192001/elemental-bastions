// What the playtest holds the game to, as plain numbers and lists. Pure. `mobile-playtest-smoke.test.ts` reads it in node,
// `lab/playtest.cjs` in the built game (over `?smoke=1`), so both judge by the same table.
import type { ArenaModeId } from '../../bases/arena-gate/index.ts'

export type Tier = 'low' | 'medium' | 'high'

export const LIMITS = {
  /** what the motion graph may leave for the garbage man, bytes a tick (two fighters at 60 a second: 0.7 MB/s) */
  graphBytes: 6000,
  /** most particle cards alive at once (the shared pool of flame, smoke and dust) */
  cards: { low: 130, medium: 280, high: 460 } as Readonly<Record<Tier, number>>,
  /** most sprites alive in one of the older particle pools */
  sprites: 640,
  /** draw calls of one picture on a phone's own quality; about a third above what was measured when this was
   *  written (on Low, the arrival view: base 214, duel 69, 3v3 138, siege 114) */
  draws: { city: 290, duel: 100, team: 190, siege: 155 },
  /** what one more lap from the base and back may leave behind (MB, heap and buffers, after a clean-up) */
  lapMemory: 12,
  /** ... but one in and out of the walkable base leaves 70 to 100 since before this playtest (README.md, "Known").
   *  A worse one fails; when it is mended, take this out. */
  cityLapKnown: 125,
  /** WebGL contexts at rest: a browser takes the oldest away past 8 on some phones */
  contexts: 3,
} as const

/** a match's own: hands, pause, settings, help, mute, the moves and their pages */
const HANDS = ['#btn-attack', '#btn-jump', '#btn-pause', '#ebs-settings-button', '#ebt-help', '#mute', '.ebe-mv', '.ebe-turn']
/** Buttons that may stand on a screen with nothing pressed, by id or class. A new one here is Timothy's to allow. */
export const BUTTONS: Readonly<Record<'city' | 'duel' | 'siege', readonly string[]>> = {
  // (`ebgd-`: the guide of a new player, who has not seen the base before)
  city: ['.eb-hud-menu-btn', '[data-do=leave]', '.ebgd-does>button', '.ebgd-main'],
  duel: [...HANDS, '#ebb-surge-btn'],
  // (orders are one button since `orders-drawer`: the squads, roads, traps and stances wait inside it)
  siege: [...HANDS, '.ebod-open'],
}

/** One way out of the base and back: the modes a plugin is told of, in order. */
export interface Trip {
  id: string
  door: 'war-gate' | 'arena'
  /** the arena door, or the side at the War Gate */
  pick: 'attacker' | 'defender' | ArenaModeId
  through: readonly string[]
}

export const TRIPS: readonly Trip[] = [
  { id: 'attack', door: 'war-gate', pick: 'attacker', through: ['base', 'siege', 'base'] },
  { id: 'defend', door: 'war-gate', pick: 'defender', through: ['base', 'siege', 'base'] },
  { id: '1v1', door: 'arena', pick: '1v1', through: ['base', 'duel', 'base'] },
  { id: '2v2', door: 'arena', pick: '2v2', through: ['base', 'duel', 'base'] },
  { id: '3v3', door: 'arena', pick: '3v3', through: ['base', 'duel', 'base'] },
]

/** What `now` has more of than `was`; both may hold a thing several times. */
export function more(was: readonly string[], now: readonly string[]): string[] {
  const left = new Map<string, number>()
  for (const x of was) left.set(x, (left.get(x) ?? 0) + 1)
  return now.filter((x) => {
    const n = left.get(x) ?? 0
    left.set(x, n - 1)
    return n <= 0
  })
}

/** Does `trail` go through all of `through` in this order? What lies between does not matter (a menu for one frame). */
export function passes(trail: readonly string[], through: readonly string[]): boolean {
  let at = 0
  for (const mode of trail) if (mode === through[at]) at++
  return at === through.length
}
