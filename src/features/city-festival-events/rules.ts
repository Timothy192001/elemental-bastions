// What a festival is worth and how long it lasts (pure): the book of won defenses, one page a faction. Its store is handed in.
import { clamp, FACTION_IDS, type FactionId, type Resources } from '../../bases/core/index.ts'
import { siegePayout } from '../../bases/economy/rewards/index.ts'

export const FEST = {
  /** seconds of walking about that the city celebrates after a win */
  lasts: 240,
  /** the last of them, in which lanterns and confetti die away */
  fades: 8,
  /** The chest holds this share of what a held base siege pays. The raid on the walls pays nothing by itself; the siege
   *  has paid already. */
  share: { raid: 1, siege: 0.5 },
  /** from the second win of a day on */
  again: 0.5,
  /** seconds everybody cheers their loudest: at the start, and when the chest is opened */
  joy: 7,
} as const

export type Won = keyof typeof FEST.share

export interface Page {
  /** seconds of festival left */
  left: number
  /** what the chest still holds */
  gold: number
  essence: number
}

export interface Store {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const KEY = 'elemental-bases-festival-v1'
const EMPTY: Readonly<Page> = Object.freeze({ left: 0, gold: 0, essence: 0 })
const NOTHING: Resources = Object.freeze({ gold: 0, essence: 0 })
/** More than any chest can come to hold. */
const MOST = 1e7

/** What goes into the chest. `gate`: how much of the gate (or base) still stands, 0..1; `wins`: earlier ones today. */
export function chestFor(won: Won, level: number, gate: number, wins: number): Resources {
  const k = FEST.share[won] * (wins > 0 ? FEST.again : 1)
  const { earned } = siegePayout('defender', { winner: 'defender', defenderLevel: level, destructionPct: (1 - clamp(gate || 0, 0, 1)) * 100 }, NOTHING)
  return { gold: Math.round(earned.gold * k), essence: Math.round(earned.essence * k) }
}

/** The local day, as one word. */
export const dayOf = (d: Date): string => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

export const holds = (p: Resources): boolean => p.gold > 0 || p.essence > 0

interface Saved { version: 1; day: string; wins: number; pages: Partial<Record<FactionId, Page>> }

const num = (v: unknown, most: number): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, most) : 0)

/** A stored book made safe. */
export function readBook(raw: string | null): Saved {
  let v: unknown = null
  try {
    v = JSON.parse(raw ?? 'null')
  } catch { /* damaged: an empty one */ }
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>
  const from = (typeof o.pages === 'object' && o.pages !== null ? o.pages : {}) as Record<string, unknown>
  const pages: Saved['pages'] = {}
  for (const f of FACTION_IDS) {
    const p = Object.hasOwn(from, f) ? from[f] : null
    if (typeof p !== 'object' || p === null) continue
    const { left, gold, essence } = p as Record<string, unknown>
    pages[f] = { left: num(left, FEST.lasts), gold: Math.floor(num(gold, MOST)), essence: Math.floor(num(essence, MOST)) }
  }
  return { version: 1, day: typeof o.day === 'string' ? o.day : '', wins: Math.floor(num(o.wins, 1e4)), pages }
}

export interface Opened {
  /** what went into the vault */
  added: Resources
  /** what it had no room for waits in the chest */
  rest: Resources
}

/** Read anew before every change: another tab may have opened the same chest. */
export class Book {
  private readonly store: Store | null
  private readonly today: () => string
  /** for browsers that keep nothing: this visit's own */
  private kept: string | null = null

  constructor(store: Store | null, today: () => string = () => dayOf(new Date())) {
    this.store = store
    this.today = today
  }

  private read(): Saved {
    let raw = this.kept
    try {
      raw = this.store?.getItem(KEY) ?? raw
    } catch { /* private storage */ }
    return readBook(raw)
  }

  private write(s: Saved): void {
    this.kept = JSON.stringify(s)
    try {
      this.store?.setItem(KEY, this.kept)
    } catch { /* full or private: it lasts for this visit */ }
  }

  page(f: FactionId): Page {
    return { ...EMPTY, ...this.read().pages[f] }
  }

  /** A defense was held: the city celebrates, and what is due goes into its chest (on top of what nobody fetched). */
  win(f: FactionId, won: Won, level: number, gate: number): Page {
    const s = this.read()
    const day = this.today()
    if (s.day !== day) {
      s.day = day
      s.wins = 0
    }
    const due = chestFor(won, level, gate, s.wins++)
    const was = s.pages[f] ?? EMPTY
    const page = (s.pages[f] = { left: FEST.lasts, gold: Math.min(MOST, was.gold + due.gold), essence: Math.min(MOST, was.essence + due.essence) })
    this.write(s)
    return { ...page }
  }

  /** Nobody feels like dancing after a lost one. The chest stays. */
  lose(f: FactionId): void {
    this.spend(f, 0)
  }

  /** So much of the festival is left. */
  spend(f: FactionId, left: number): void {
    const s = this.read()
    const p = s.pages[f]
    if (!p || p.left === left) return
    p.left = clamp(left, 0, FEST.lasts)
    this.write(s)
  }

  /** `pay` puts it into the vault and says how much of it went in. Null: the chest is empty. */
  open(f: FactionId, pay: (gain: Resources) => Resources): Opened | null {
    const s = this.read()
    const p = s.pages[f]
    if (!p || !holds(p)) return null
    const due = { gold: p.gold, essence: p.essence }
    const added = pay(due)
    const rest = { gold: Math.max(0, due.gold - added.gold), essence: Math.max(0, due.essence - added.essence) }
    Object.assign(p, rest)
    this.write(s)
    return { added, rest }
  }
}

const count = (n: number): string => n.toLocaleString('en-US')
const sum = (r: Resources): string => [r.gold > 0 && `+${count(r.gold)} gold`, r.essence > 0 && `+${count(r.essence)} essence`].filter(Boolean).join(', ')

/** The one line about it. */
export function openedText({ added, rest }: Opened): string {
  if (!holds(added)) return 'Your vault is full. The chest keeps until there is room.'
  return `${sum(added)}.${holds(rest) ? ' Your vault is full: the rest waits here.' : ''}`
}

export function welcomeText(party: boolean, chest: boolean): string {
  if (!party) return 'Your victory chest still waits on the plaza.'
  return chest ? 'The city celebrates your stand. Open the chest on the plaza!' : 'The city celebrates your stand.'
}

/** How far the festival is on, 0..1: it dies away in its last seconds. */
export const levelAt = (left: number): number => clamp(left / FEST.fades, 0, 1)
