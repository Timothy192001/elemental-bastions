// The daily city quests (pure: no page, no storage, no clock): the four of a day, what each pays, the full-day stamps and
// the look they earn, what a stored book may say, and where on a full screen there is room.
import { BASE_ZONES } from '../../bases/walker/interact.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { CATALOG, FAMILY, type ShopItem } from '../../shop/catalog.ts'

export const QUEST_IDS = ['station', 'forge', 'medal', 'wave'] as const
export type QuestId = (typeof QUEST_IDS)[number]

// ---- tuning: every number ----

/** Mastery Coins for each quest. */
export const PAY: Readonly<Record<QuestId, number>> = { station: 10, forge: 20, medal: 30, wave: 30 }
/** More for all four on one day. */
export const FULL_DAY = 30
/** Full days for a look. They need not follow each other: a day missed costs nothing. */
export const STAMPS = 5
/** Coins in place of a look for somebody who has them all. */
export const NO_LOOK_LEFT = 150
/** A clock set back this many days or fewer deals nothing again (days). */
const CLOCK_BACK = 2

// ---- the day ----

/** The day's station: the words of its prompt in the city, and its name. */
export const STATIONS: readonly { label: string; name: string }[] = [
  { label: BASE_ZONES.blacksmith, name: 'Blacksmith' },
  { label: BASE_ZONES.army, name: 'Training Yard' },
  { label: BASE_ZONES['war-gate'], name: 'War Gate' },
  { label: BASE_ZONES.arena, name: 'Arena' },
  { label: 'Citadel: your base', name: 'Citadel' },
]

/** Days since 1970 of a local date, YYYY-MM-DD; NaN for anything else. */
function dayNumber(day: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000) : NaN
}

/** The same for everybody on that date, and never the one of the day before. */
export const stationOf = (day: string): (typeof STATIONS)[number] => STATIONS[(dayNumber(day) || 0) % STATIONS.length]

export function questText(id: QuestId, day: string): { name: string; how: string } {
  if (id === 'station') return { name: `Visit the ${stationOf(day).name}`, how: 'Walk up to it in your city.' }
  if (id === 'forge') return { name: 'Forge once', how: 'Make, raise or temper a piece at the Blacksmith.' }
  if (id === 'medal') return { name: 'Win a dojo medal', how: 'Any medal in the Dojo Trials at the Training Yard.' }
  return { name: 'Defend a wave', how: 'Beat one with Defend in your city, or in Last Stand.' }
}

// ---- the book ----

export interface Book {
  v: 1
  /** the local date `done` is for */
  day: string
  done: readonly QuestId[]
  /** full days towards the next look */
  stamps: number
  /** the last look earned here */
  look: string | null
}

/** Whatever was stored, made safe. */
export function normalizeBook(raw: unknown): Book {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const { day, done, stamps, look } = o
  return {
    v: 1,
    day: typeof day === 'string' && !Number.isNaN(dayNumber(day)) ? day : '',
    done: QUEST_IDS.filter((q) => Array.isArray(done) && done.includes(q)),
    stamps: typeof stamps === 'number' && Number.isFinite(stamps) ? Math.min(STAMPS - 1, Math.max(0, Math.floor(stamps))) : 0,
    look: CATALOG.find((i) => i.id === look)?.id ?? null,
  }
}

/** The book for `today`: a new day deals new quests, a clock set back a little does not. */
export function turnTo(b: Book, today: string): Book {
  const ahead = dayNumber(b.day) - dayNumber(today)
  return ahead >= 0 && ahead <= CLOCK_BACK ? b : { ...b, day: today, done: [] }
}

/** The look the stamps lead to: the city's own faction first, the cheapest first. Only looks that are sold for Coins. */
export function nextLook(faction: FactionId, owned: readonly string[]): ShopItem | null {
  const own = (i: ShopItem): number => (FAMILY[i.el].toLowerCase() === faction ? 0 : 1)
  const left = CATALOG.filter((i) => i.money === 'coins' && !owned.includes(i.id))
  return left.sort((a, b) => own(a) - own(b) || a.price - b.price)[0] ?? null
}

export interface Reward {
  coins: number
  /** all four are done with this one */
  full: boolean
  look: ShopItem | null
}

/** A quest is done: the book after it, and what it earns. Null if it was done before. */
export function finish(b: Book, id: QuestId, faction: FactionId, owned: readonly string[]): { book: Book; reward: Reward } | null {
  if (b.done.includes(id)) return null
  const done = QUEST_IDS.filter((q) => q === id || b.done.includes(q))
  const full = done.length === QUEST_IDS.length
  const due = full && b.stamps + 1 >= STAMPS
  const look = due ? nextLook(faction, owned) : null
  return {
    book: { ...b, done, stamps: due ? 0 : b.stamps + (full ? 1 : 0), look: look?.id ?? b.look },
    reward: { coins: PAY[id] + (full ? FULL_DAY : 0) + (due && !look ? NO_LOOK_LEFT : 0), full, look },
  }
}

/** Until the player's own midnight, in words. */
export function untilMidnight(now: Date): string {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const min = Math.max(1, Math.ceil((next.getTime() - now.getTime()) / 60000))
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`
}

// ---- forging ----

/** How much has been forged on a stored base profile: all tiers together. Only its rise means anything. */
export function forgedOn(raw: string | null): number {
  let p: { items?: unknown; gear?: unknown } | null = null
  try {
    p = JSON.parse(raw ?? 'null')
  } catch {
    /* damaged: nothing forged */
  }
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
  const all = (v: unknown): unknown[] => (typeof v === 'object' && v !== null ? Object.values(v) : [])
  return all(p?.items).reduce<number>((n, i) => n + num((i as { tier?: unknown } | null)?.tier), 0) + all(p?.gear).reduce<number>((n, t) => n + num(t), 0)
}

// ---- room on the page ----

export interface Box { x: number; y: number; w: number; h: number }

/** The first of `spots` where a box of `w` x `h` lies inside `area` and `gap` clear of everything in `taken`. */
export function firstFree(w: number, h: number, spots: Iterable<{ x: number; y: number }>, area: Box, taken: readonly Box[], gap = 6): { x: number; y: number } | null {
  for (const { x, y } of spots) {
    if (x < area.x || y < area.y || x + w > area.x + area.w || y + h > area.y + area.h) continue
    if (!taken.some((b) => b.x < x + w + gap && b.x + b.w > x - gap && b.y < y + h + gap && b.y + b.h > y - gap)) return { x, y }
  }
  return null
}
