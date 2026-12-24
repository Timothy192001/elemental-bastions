// The rules of a trade between two players (pure: no DOM, no storage, no clock).
//
// What is put on the table leaves its owner's bag at once and is held in escrow by the trade, so nobody can offer what
// they no longer have. Both say they are ready, both look at the same frozen offers, both confirm: only then, in one
// step, does everything change hands. Any other end gives everybody back what was theirs.
import type { Resources } from '../../core/index.ts'
import { NOTHING, addGoods, isNothing, isResources, lookOf, normalizeGoods, worthOf, type Goods } from './goods.ts'

export const TRADING = {
  /** gold and essence may be traded too; shut at first: looks only */
  resources: false,
  /** looks one side may put on the table */
  maxLooks: 6,
  /** how long both must look at the final offers before a confirm counts */
  reviewMs: 5000,
  /** nobody did anything for this long: the trade is called off */
  idleMs: 180_000,
  /** a finished trade is kept this long, so both can see how it ended */
  keepMs: 60_000,
  /** giving more than this many times what one gets is warned about */
  uneven: 2,
}
export type TradeRules = typeof TRADING

export type TradePhase = 'offer' | 'review' | 'done' | 'cancelled'
/** `clash`: somebody came by a look elsewhere that they were about to get here. */
export type TradeEnd = 'done' | 'called-off' | 'left' | 'timeout' | 'clash' | 'restart'

export interface TradeSide {
  readonly id: string
  readonly name: string
  /** in escrow while the trade is open; afterwards what it was */
  readonly offer: Goods
  readonly ready: boolean
  readonly confirmed: boolean
  /** the offer as it was when a review was last left, to point out what changed since */
  readonly reviewed: Goods | null
}

export interface Trade {
  readonly id: string
  readonly phase: TradePhase
  /** goes up whenever what is on the table may have changed; ready and confirm must name the one they saw */
  readonly rev: number
  readonly sides: readonly [TradeSide, TradeSide]
  readonly reviewSince: number
  readonly touched: number
  readonly end: TradeEnd | null
  /** who called it off, if somebody did */
  readonly endedBy: string | null
}

/** Everybody's bags and every trade, in one value: save it in one write and nothing can be lost or doubled. */
export interface Ledger {
  readonly bags: Readonly<Record<string, Goods>>
  readonly trades: Readonly<Record<string, Trade>>
}

export type TradeAction =
  | { do: 'put' | 'take'; look: string }
  | { do: 'resources'; resources: Resources }
  | { do: 'ready'; rev: number }
  /** back from ready, or from the review, to the open table */
  | { do: 'edit' }
  /** `risk`: the warnings were read and accepted */
  | { do: 'confirm'; rev: number; risk?: boolean }
  | { do: 'cancel' }

export type TradeProblem =
  | 'no-trade' | 'not-yours' | 'finished' | 'bad-action' | 'busy' | 'self' | 'unknown-player' | 'id-taken'
  | 'not-now' | 'not-owned' | 'they-have-it' | 'full' | 'looks-only' | 'too-much'
  | 'changed' | 'empty' | 'too-soon' | 'risk'

export const PROBLEM_TEXT: Readonly<Record<TradeProblem, string>> = {
  'no-trade': 'This trade is gone.',
  'not-yours': 'This is not your trade.',
  finished: 'This trade is over.',
  'bad-action': 'That did not work.',
  busy: 'One of you is already trading.',
  self: 'You cannot trade with yourself.',
  'unknown-player': 'That player is not here.',
  'id-taken': 'That trade already exists.',
  'not-now': 'Go back to the offers to change something.',
  'not-owned': 'You do not have that.',
  'they-have-it': 'They already have that look.',
  full: 'No more looks fit in one trade.',
  'looks-only': 'Only looks can be traded for now.',
  'too-much': 'You do not have that much.',
  changed: 'The offer just changed. Look again.',
  empty: 'Nobody has offered anything yet.',
  'too-soon': 'Take a moment to read it first.',
  risk: 'Read the warning and tick the box first.',
}

export interface TradeResult {
  readonly ledger: Ledger
  /** null: it was done. Otherwise the ledger is the one that was given. */
  readonly problem: TradeProblem | null
}

export const newLedger = (): Ledger => ({ bags: {}, trades: {} })
export const isOpen = (t: Trade): boolean => t.phase === 'offer' || t.phase === 'review'

const own = <T>(r: Readonly<Record<string, T>>, id: string): T | null => (Object.hasOwn(r, id) ? r[id] : null)
export const bagOf = (l: Ledger, player: string): Goods => own(l.bags, player) ?? NOTHING
export const tradeOf = (l: Ledger, id: string): Trade | null => own(l.trades, id)
export const openTradeOf = (l: Ledger, player: string): Trade | null =>
  Object.values(l.trades).find((t) => isOpen(t) && t.sides.some((s) => s.id === player)) ?? null

/** Set what a player owns, as they come in. Not during a trade (part of it is in escrow then): the same ledger. */
export function setBag(l: Ledger, player: string, goods: unknown): Ledger {
  return openTradeOf(l, player) ? l : { ...l, bags: { ...l.bags, [player]: normalizeGoods(goods) } }
}

/** A name nobody can dress up with invisible or direction-changing letters. */
export const cleanName = (name: string): string =>
  Array.from(name.normalize('NFKC').replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim()).slice(0, 16).join('') || 'Player'

export function openTrade(l: Ledger, id: string, a: { id: string; name: string }, b: { id: string; name: string }, now: number): TradeResult {
  const no = (problem: TradeProblem): TradeResult => ({ ledger: l, problem })
  if (a.id === b.id) return no('self')
  if (!own(l.bags, a.id) || !own(l.bags, b.id)) return no('unknown-player')
  if (openTradeOf(l, a.id) || openTradeOf(l, b.id)) return no('busy')
  if (tradeOf(l, id)) return no('id-taken')
  const side = (p: { id: string; name: string }): TradeSide =>
    ({ id: p.id, name: cleanName(p.name), offer: NOTHING, ready: false, confirmed: false, reviewed: null })
  return put(l, { id, phase: 'offer', rev: 0, sides: [side(a), side(b)], reviewSince: 0, touched: now, end: null, endedBy: null })
}

function put(l: Ledger, t: Trade, bags = l.bags): TradeResult {
  return { ledger: { bags, trades: { ...l.trades, [t.id]: t } }, problem: null }
}

type Sides = readonly [TradeSide, TradeSide]
const both = (s: Sides, f: (x: TradeSide, i: number) => TradeSide): Sides => [f(s[0], 0), f(s[1], 1)]

/** One player does one thing. `action` may come from the network: nothing about it is taken on trust. */
export function act(l: Ledger, id: string, who: string, action: TradeAction, now: number, rules: TradeRules = TRADING): TradeResult {
  const no = (problem: TradeProblem): TradeResult => ({ ledger: l, problem })
  const t = tradeOf(l, id)
  if (!t) return no('no-trade')
  const i = t.sides.findIndex((s) => s.id === who)
  if (i < 0) return no('not-yours')
  if (!isOpen(t)) return no('finished')
  const me = t.sides[i]
  const them = t.sides[1 - i]
  const bag = bagOf(l, who)

  /** A new offer, and the bag it leaves behind: nobody is ready any more. */
  const lay = (offer: Goods, rest: Goods): TradeResult =>
    put(l, {
      ...t, rev: t.rev + 1, touched: now,
      sides: both(t.sides, (s, n) => ({ ...s, offer: n === i ? offer : s.offer, ready: false })),
    }, { ...l.bags, [who]: rest })

  switch (action?.do) {
    case 'put': {
      if (t.phase !== 'offer') return no('not-now')
      const { look } = action
      if (!lookOf(look) || !bag.looks.includes(look)) return no('not-owned')
      if (bagOf(l, them.id).looks.includes(look) || them.offer.looks.includes(look)) return no('they-have-it')
      if (me.offer.looks.length >= rules.maxLooks) return no('full')
      return lay({ ...me.offer, looks: [...me.offer.looks, look] }, { ...bag, looks: bag.looks.filter((x) => x !== look) })
    }
    case 'take': {
      if (t.phase !== 'offer') return no('not-now')
      const { look } = action
      if (!me.offer.looks.includes(look)) return no('not-owned')
      return lay({ ...me.offer, looks: me.offer.looks.filter((x) => x !== look) }, { ...bag, looks: [...bag.looks, look] })
    }
    case 'resources': {
      if (t.phase !== 'offer') return no('not-now')
      const want = action.resources
      if (!isResources(want)) return no('bad-action')
      if (!rules.resources) return no('looks-only')
      const gold = bag.resources.gold + me.offer.resources.gold - want.gold
      const essence = bag.resources.essence + me.offer.resources.essence - want.essence
      if (gold < 0 || essence < 0) return no('too-much')
      return lay({ ...me.offer, resources: { gold: want.gold, essence: want.essence } }, { ...bag, resources: { gold, essence } })
    }
    case 'ready': {
      if (t.phase !== 'offer') return no('not-now')
      if (action.rev !== t.rev) return no('changed')
      if (isNothing(me.offer) && isNothing(them.offer)) return no('empty')
      return put(l, {
        ...t, touched: now,
        phase: them.ready ? 'review' : 'offer',
        reviewSince: them.ready ? now : 0,
        sides: both(t.sides, (s, n) => (n === i ? { ...s, ready: true } : s)),
      })
    }
    case 'edit': {
      if (!me.ready) return no('not-now')
      return put(l, {
        ...t, phase: 'offer', rev: t.rev + 1, touched: now, reviewSince: 0,
        sides: both(t.sides, (s) => ({ ...s, ready: false, confirmed: false, reviewed: t.phase === 'review' ? s.offer : s.reviewed })),
      })
    }
    case 'confirm': {
      if (action.rev !== t.rev) return no('changed')
      if (t.phase !== 'review') return no('not-now')
      if (now - t.reviewSince < rules.reviewMs) return no('too-soon')
      if (tradeWarnings(t, who, rules).length && action.risk !== true) return no('risk')
      const sides = both(t.sides, (s, n) => (n === i ? { ...s, confirmed: true } : s))
      const next = { ...t, touched: now, sides }
      return sides[0].confirmed && sides[1].confirmed ? settle(l, next, now) : put(l, next)
    }
    case 'cancel':
      return callOff(l, t, 'called-off', now, who)
    default:
      return no('bad-action')
  }
}

/** Both confirmed: everything changes hands in one step. */
function settle(l: Ledger, t: Trade, now: number): TradeResult {
  const [a, b] = t.sides
  const bagA = bagOf(l, a.id)
  const bagB = bagOf(l, b.id)
  // (a look somebody already has would vanish on the way)
  if (b.offer.looks.some((x) => bagA.looks.includes(x)) || a.offer.looks.some((x) => bagB.looks.includes(x))) return callOff(l, t, 'clash', now)
  return put(l, { ...t, phase: 'done', touched: now, end: 'done' }, { ...l.bags, [a.id]: addGoods(bagA, b.offer), [b.id]: addGoods(bagB, a.offer) })
}

/** Everybody gets back what they put on the table. */
function callOff(l: Ledger, t: Trade, end: TradeEnd, now: number, endedBy: string | null = null): TradeResult {
  let bags = l.bags
  for (const s of t.sides) bags = { ...bags, [s.id]: addGoods(bagOf(l, s.id), s.offer) }
  return put(l, { ...t, phase: 'cancelled', touched: now, end, endedBy }, bags)
}

/** A player is gone (connection lost, page closed): their open trade is called off. */
export function playerLeft(l: Ledger, player: string, now: number): Ledger {
  const t = openTradeOf(l, player)
  return t ? callOff(l, t, 'left', now, player).ledger : l
}

/** Call off what has stood still, and forget what ended a while ago. The same ledger when there is nothing to do. */
export function tickTrades(l: Ledger, now: number, rules: TradeRules = TRADING): Ledger {
  let next = l
  for (const t of Object.values(l.trades)) {
    if (isOpen(t)) {
      if (now - t.touched >= rules.idleMs) next = callOff(next, t, 'timeout', now).ledger
    } else if (now - t.touched >= rules.keepMs) {
      const trades = { ...next.trades }
      delete trades[t.id]
      next = { ...next, trades }
    }
  }
  return next
}

/** A ledger read back after a crash or restart: nobody is at the table any more, so all escrow goes home. */
export function recoverLedger(l: Ledger, now: number): Ledger {
  let next = l
  for (const t of Object.values(l.trades)) if (isOpen(t)) next = callOff(next, t, 'restart', now).ledger
  return next
}

// ---- what to watch out for ------------------------------------------------------------------------------------------

export type TradeWarning =
  /** you give, and get nothing */
  | { kind: 'nothing-back' }
  | { kind: 'uneven' }
  /** their offer is not the one of the last review */
  | { kind: 'changed'; gone: readonly string[]; added: readonly string[]; less: boolean }

/** What this player should think about before confirming. With any, a confirm needs `risk`. */
export function tradeWarnings(t: Trade, who: string, rules: TradeRules = TRADING): TradeWarning[] {
  const i = t.sides.findIndex((s) => s.id === who)
  if (i < 0) return []
  const give = t.sides[i].offer
  const { offer: get, reviewed: was } = t.sides[1 - i]
  const out: TradeWarning[] = []
  if (was) {
    const gone = was.looks.filter((x) => !get.looks.includes(x))
    const added = get.looks.filter((x) => !was.looks.includes(x))
    const { gold, essence } = was.resources
    const less = get.resources.gold < gold || get.resources.essence < essence
    if (gone.length || added.length || get.resources.gold !== gold || get.resources.essence !== essence) out.push({ kind: 'changed', gone, added, less })
  }
  if (!isNothing(give)) {
    if (isNothing(get)) out.push({ kind: 'nothing-back' })
    else if (worthOf(give) > worthOf(get) * rules.uneven) out.push({ kind: 'uneven' })
  }
  return out
}

// ---- what one player may see ----------------------------------------------------------------------------------------

export interface TradeView {
  readonly id: string
  readonly phase: TradePhase
  readonly rev: number
  readonly me: TradeSide
  readonly them: TradeSide
  /** what is still in my bag */
  readonly bag: Goods
  /** looks of mine that they already have */
  readonly theyHave: readonly string[]
  readonly warnings: readonly TradeWarning[]
  /** ms until a confirm counts, from when this was made */
  readonly confirmIn: number
  readonly end: TradeEnd | null
  readonly endedByMe: boolean
  readonly resources: boolean
  readonly maxLooks: number
}

/** One side's picture of the trade: plain JSON, so a server can send it. Their bag is not in it. */
export function viewTrade(l: Ledger, id: string, who: string, now: number, rules: TradeRules = TRADING): TradeView | null {
  const t = tradeOf(l, id)
  const i = t ? t.sides.findIndex((s) => s.id === who) : -1
  if (!t || i < 0) return null
  const them = t.sides[1 - i]
  const bag = bagOf(l, who)
  const theirs = [...bagOf(l, them.id).looks, ...them.offer.looks]
  return {
    id, phase: t.phase, rev: t.rev, me: t.sides[i], them, bag,
    theyHave: bag.looks.filter((x) => theirs.includes(x)),
    warnings: t.phase === 'review' ? tradeWarnings(t, who, rules) : [],
    confirmIn: t.phase === 'review' ? Math.max(0, t.reviewSince + rules.reviewMs - now) : 0,
    end: t.end, endedByMe: t.endedBy === who,
    resources: rules.resources, maxLooks: rules.maxLooks,
  }
}
