// Achievements and titles as rules (pure: no DOM, no three.js, no storage): what is counted, what each achievement asks for,
// which title it gives. Tests in achievements-titles.test.ts.
import type { FactionId } from '../../bases/core/index.ts'

export type Group = 'duels' | 'defenses' | 'dojo' | 'city'
export const GROUPS: Readonly<Record<Group, string>> = { duels: 'Duels', defenses: 'Defenses', dojo: 'Dojo medals', city: 'City building' }
export const GROUP_IDS = Object.keys(GROUPS) as readonly Group[]

const FACTIONS: readonly FactionId[] = ['flame', 'tide', 'stone', 'gale']
type PerFaction = Readonly<Record<FactionId, number>>

/** What fights add up to. Nothing else in the game keeps these, so they are stored. */
export interface Counts {
  duelWins: number
  duelsBy: PerFaction
  streak: number
  bestStreak: number
  /** best of three or longer, and no round lost */
  cleanDuels: number
  /** against the hardest skill */
  masterDuels: number
  defenses: number
  /** the walls of the player's own city held in "Defend", by city */
  raidsBy: PerFaction
  /** ... with the gate nearly whole */
  firmGates: number
  /** a base siege won behind the walls */
  sieges: number
  /** raiders beaten in "Defend" */
  felled: number
}

/** What other parts of the game keep, read as it is now. */
export interface Standing {
  /** the Dojo Trials' medals: 0 none, 1 bronze, 2 silver, 3 gold */
  medals: readonly number[]
  /** the best score of any trial, 0-1000 */
  bestTrial: number
  /** each city's plots: the building's kind and level, or null */
  cities: Readonly<Record<FactionId, readonly ({ kind: string; level: number } | null)[]>>
  /** the base's structures, 1-10 */
  levels: readonly number[]
}

export type DuelEnd = { faction: FactionId; won: boolean; rounds: number; lost: number; master: boolean }
export type DefenseEnd =
  | { kind: 'raid'; faction: FactionId; held: boolean; felled: number; /** what is left of the gate, 0-1 */ gate: number }
  | { kind: 'siege' | 'stand'; held: boolean }

/** A gate this whole counts as firm. */
export const FIRM_GATE = 0.8

const none = (): Record<FactionId, number> => ({ flame: 0, tide: 0, stone: 0, gale: 0 })

export const newCounts = (): Counts => ({
  duelWins: 0, duelsBy: none(), streak: 0, bestStreak: 0, cleanDuels: 0, masterDuels: 0,
  defenses: 0, raidsBy: none(), firmGates: 0, sieges: 0, felled: 0,
})

export const newStanding = (): Standing => ({ medals: [0, 0, 0], bestTrial: 0, cities: { flame: [], tide: [], stone: [], gale: [] }, levels: [] })

const plus = (by: PerFaction, f: FactionId): PerFaction => ({ ...by, [f]: by[f] + 1 })

export function afterDuel(c: Counts, d: DuelEnd): Counts {
  if (!d.won) return { ...c, streak: 0 }
  const streak = c.streak + 1
  return {
    ...c, streak, bestStreak: Math.max(c.bestStreak, streak), duelWins: c.duelWins + 1, duelsBy: plus(c.duelsBy, d.faction),
    cleanDuels: c.cleanDuels + (d.rounds >= 3 && d.lost === 0 ? 1 : 0), masterDuels: c.masterDuels + (d.master ? 1 : 0),
  }
}

export function afterDefense(c: Counts, d: DefenseEnd): Counts {
  // (raiders beaten count in a lost raid too)
  const felled = c.felled + (d.kind === 'raid' ? Math.max(0, Math.floor(d.felled)) : 0)
  if (!d.held) return { ...c, felled }
  const next = { ...c, felled, defenses: c.defenses + 1 }
  if (d.kind === 'siege') next.sieges++
  else if (d.kind === 'raid') {
    next.raidsBy = plus(c.raidsBy, d.faction)
    if (d.gate >= FIRM_GATE) next.firmGates++
  }
  return next
}

export interface Achievement {
  id: string
  group: Group
  name: string
  /** what to do, in a line */
  line: string
  goal: number
  /** how far along, 0..goal and beyond */
  at: (c: Counts, s: Standing) => number
  /** the title it gives */
  title?: string
}

const factionsWith = (by: PerFaction): number => FACTIONS.filter((f) => by[f] > 0).length
const medalsOf = (s: Standing, rank: number): number => s.medals.filter((m) => m >= rank).length
/** The most in any one city. */
const inOneCity = (s: Standing, count: (plots: { kind: string; level: number }[]) => number): number =>
  Math.max(...FACTIONS.map((f) => count(s.cities[f].filter((b) => b !== null))))
const levelled = (s: Standing, level: number): number => s.levels.filter((l) => l >= level).length

export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'duel-1', group: 'duels', name: 'First Bow', line: 'Win a duel.', goal: 1, at: (c) => c.duelWins, title: 'Duelist' },
  { id: 'duel-10', group: 'duels', name: 'Ten Bouts', line: 'Win 10 duels.', goal: 10, at: (c) => c.duelWins },
  { id: 'duel-50', group: 'duels', name: 'The Ring Is Home', line: 'Win 50 duels.', goal: 50, at: (c) => c.duelWins, title: 'Lord of the Ring' },
  { id: 'duel-streak', group: 'duels', name: 'Five Straight', line: 'Win 5 duels in a row.', goal: 5, at: (c) => c.bestStreak, title: 'Unbeaten' },
  { id: 'duel-clean', group: 'duels', name: 'Not One Round', line: 'Win a best of 3 or 5 without losing a round.', goal: 1, at: (c) => c.cleanDuels },
  { id: 'duel-master', group: 'duels', name: 'Master Beaten', line: 'Win a duel against a Master.', goal: 1, at: (c) => c.masterDuels, title: 'Masterbreaker' },
  { id: 'duel-four', group: 'duels', name: 'Four Styles', line: 'Win a duel as Flame, Tide, Stone and Gale.', goal: 4, at: (c) => factionsWith(c.duelsBy), title: 'Fourfold Fighter' },

  { id: 'hold-1', group: 'defenses', name: 'The Line Holds', line: 'Win a defense: Defend in your city, a siege on your base, or Last Stand.', goal: 1, at: (c) => c.defenses, title: 'Gatekeeper' },
  { id: 'hold-10', group: 'defenses', name: 'Ten Times Held', line: 'Win 10 defenses.', goal: 10, at: (c) => c.defenses, title: 'Wall Warden' },
  { id: 'hold-firm', group: 'defenses', name: 'Hardly a Scratch', line: `Hold Defend with ${FIRM_GATE * 100}% of the gate left.`, goal: 1, at: (c) => c.firmGates, title: 'Ironwall' },
  { id: 'hold-siege', group: 'defenses', name: 'Not This Base', line: 'Win a siege as the defender.', goal: 1, at: (c) => c.sieges },
  { id: 'hold-felled', group: 'defenses', name: 'Five Hundred Turned', line: 'Beat 500 raiders in Defend.', goal: 500, at: (c) => c.felled, title: 'Raidbreaker' },
  { id: 'hold-four', group: 'defenses', name: 'Four Gates', line: 'Hold Defend in all four cities.', goal: 4, at: (c) => factionsWith(c.raidsBy), title: 'Shield of the Four Cities' },

  { id: 'dojo-1', group: 'dojo', name: 'First Medal', line: 'Win any medal in the Dojo Trials.', goal: 1, at: (_, s) => medalsOf(s, 1), title: 'Student' },
  { id: 'dojo-all', group: 'dojo', name: 'Three Disciplines', line: 'Win a medal in all three trials.', goal: 3, at: (_, s) => medalsOf(s, 1), title: 'Disciple' },
  { id: 'dojo-gold', group: 'dojo', name: 'Golden Hour', line: 'Win a gold medal.', goal: 1, at: (_, s) => medalsOf(s, 3) },
  { id: 'dojo-golds', group: 'dojo', name: 'All That Glitters', line: 'Win gold in all three trials.', goal: 3, at: (_, s) => medalsOf(s, 3), title: 'Dojo Master' },
  { id: 'dojo-950', group: 'dojo', name: 'Close to Perfect', line: 'Score 950 in a trial.', goal: 950, at: (_, s) => s.bestTrial, title: 'Still Hand' },

  { id: 'city-1', group: 'city', name: 'Ground Broken', line: 'Put up a building in your city.', goal: 1, at: (_, s) => inOneCity(s, (b) => b.length), title: 'Builder' },
  { id: 'city-6', group: 'city', name: 'No Plot Empty', line: 'Build on all six plots of one city.', goal: 6, at: (_, s) => inOneCity(s, (b) => b.length) },
  { id: 'city-kinds', group: 'city', name: 'One of Each', line: 'Have all six kinds of building in one city.', goal: 6, at: (_, s) => inOneCity(s, (b) => new Set(b.map((x) => x.kind)).size), title: 'City Planner' },
  { id: 'city-max', group: 'city', name: 'Built to Last', line: 'Bring six buildings of one city to level 3.', goal: 6, at: (_, s) => inOneCity(s, (b) => b.filter((x) => x.level >= 3).length), title: 'Architect' },
  { id: 'city-four', group: 'city', name: 'Four Foundations', line: 'Build in all four cities.', goal: 4, at: (_, s) => FACTIONS.filter((f) => s.cities[f].some(Boolean)).length, title: 'Founder' },
  { id: 'city-base', group: 'city', name: 'Strong Base', line: 'Bring all five structures of Your Base to level 5.', goal: 5, at: (_, s) => levelled(s, 5), title: 'High Steward' },
]

/** Titles for how many achievements there are, whichever they are. */
export const MILESTONES: readonly { count: number; title: string }[] = [
  { count: 12, title: 'Renowned' },
  { count: ACHIEVEMENTS.length, title: 'Legend of the Four Cities' },
]

/** What the device keeps. */
export interface Book {
  counts: Counts
  /** achievement id -> when it was reached (ISO); once there it stays, also if a building is taken down again */
  unlocked: Readonly<Record<string, string>>
  /** the title worn, or null */
  worn: string | null
}

export const newBook = (): Book => ({ counts: newCounts(), unlocked: {}, worn: null })

export interface Title { name: string; /** how it is earned */ from: string; earned: boolean }

const countOf = (b: Pick<Book, 'unlocked'>): number => ACHIEVEMENTS.filter((a) => b.unlocked[a.id]).length

export function titles(b: Pick<Book, 'unlocked'>): Title[] {
  const n = countOf(b)
  return [
    ...ACHIEVEMENTS.flatMap((a) => (a.title ? [{ name: a.title, from: a.line, earned: !!b.unlocked[a.id] }] : [])),
    ...MILESTONES.map((m) => ({ name: m.title, from: m.count === ACHIEVEMENTS.length ? 'Reach every achievement.' : `Reach ${m.count} achievements.`, earned: n >= m.count })),
  ]
}

const earned = (b: Pick<Book, 'unlocked'>, name: string): boolean => titles(b).some((t) => t.earned && t.name === name)

/** The book with this title on, or with none; one that is not earned changes nothing. */
export const wear = (b: Book, name: string | null): Book => (name === null || earned(b, name) ? { ...b, worn: name } : b)

export interface Unlock { name: string; line: string; titles: string[] }

/** Enters whatever is reached now. `fresh` is empty, and the book the same object, when nothing is new. */
export function settle(b: Book, s: Standing, now: string): { book: Book; fresh: Unlock[] } {
  const got = ACHIEVEMENTS.filter((a) => !b.unlocked[a.id] && a.at(b.counts, s) >= a.goal)
  if (!got.length) return { book: b, fresh: [] }
  let book = b
  const fresh = got.map((a) => {
    const had = countOf(book)
    book = { ...book, unlocked: { ...book.unlocked, [a.id]: now } }
    return { name: a.name, line: a.line, titles: [...(a.title ? [a.title] : []), ...MILESTONES.filter((m) => m.count > had && m.count <= had + 1).map((m) => m.title)] }
  })
  return { book, fresh }
}

const record = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const whole = (v: unknown, most = 1e9): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(most, Math.max(0, Math.floor(v))) : 0)

/** Whatever the device holds, made safe. */
export function normalizeBook(value: unknown): Book {
  const v = record(value)
  const c = record(v.counts)
  const by = (raw: unknown): PerFaction => Object.fromEntries(FACTIONS.map((f) => [f, whole(record(raw)[f])])) as Record<FactionId, number>
  const n = (k: keyof Counts): number => whole(c[k])
  const streak = n('streak')
  const counts: Counts = {
    duelWins: n('duelWins'), duelsBy: by(c.duelsBy), streak, bestStreak: Math.max(streak, n('bestStreak')), cleanDuels: n('cleanDuels'), masterDuels: n('masterDuels'),
    defenses: n('defenses'), raidsBy: by(c.raidsBy), firmGates: n('firmGates'), sieges: n('sieges'), felled: n('felled'),
  }
  const had = record(v.unlocked)
  const unlocked: Record<string, string> = {}
  for (const a of ACHIEVEMENTS) if (typeof had[a.id] === 'string') unlocked[a.id] = had[a.id] as string
  return { counts, unlocked, worn: typeof v.worn === 'string' && earned({ unlocked }, v.worn) ? v.worn : null }
}

/** The Dojo Trials' own record (`eb_dojo_trials_v1`) as this needs it. */
export function readMedals(value: unknown): Pick<Standing, 'medals' | 'bestTrial'> {
  const rows = ['parry', 'flow', 'flip'].map((id) => record(record(value)[id]))
  return { medals: rows.map((r) => ['bronze', 'silver', 'gold'].indexOf(r.medal as string) + 1), bestTrial: Math.max(...rows.map((r) => whole(r.best, 1000))) }
}

// ---- where the toast may lie ----

export interface Box { x: number; y: number; w: number; h: number }

const STEP = 8

/** The place nearest the top middle of `area` where a box of this size touches nothing of `taken`; null if there is none. */
export function freeSpot(size: { w: number; h: number }, area: Box, taken: readonly Box[], gap = 6): { x: number; y: number } | null {
  const mid = area.x + (area.w - size.w) / 2
  const last = area.y + area.h - size.h
  if (area.w < size.w) return null
  for (let y = area.y; y <= last; y += STEP) {
    // (only what reaches into this row)
    const row = taken.filter((b) => b.y < y + size.h + gap && b.y + b.h > y - gap)
    for (let off = 0; off <= (area.w - size.w) / 2; off += STEP) {
      for (const x of off ? [mid - off, mid + off] : [mid]) if (!row.some((b) => b.x < x + size.w + gap && b.x + b.w > x - gap)) return { x: Math.round(x), y: Math.round(y) }
    }
  }
  return null
}
