// The one place that owns the ledger: a server's room, or a page that plays both sides. Every change is saved before
// anybody hears of it. The panel talks to a `TradeLink`, whoever stands behind it.
import {
  TRADING, act, newLedger, openTrade, playerLeft, recoverLedger, setBag, tickTrades, viewTrade,
  type Ledger, type TradeAction, type TradeProblem, type TradeResult, type TradeRules, type TradeView,
} from './trading.ts'

/** One player's end of one trade. */
export interface TradeLink {
  view(): TradeView | null
  /** The problem, or null when it was done (or, over a network, was sent). */
  send(action: TradeAction): TradeProblem | null
  onChange(f: () => void): () => void
}

export interface TradeDeskOptions {
  /** What was last saved: whatever was in escrow then goes back to its owners. */
  ledger?: Ledger
  /** Keep this (one write). If it throws, the change did not happen. */
  save?: (ledger: Ledger) => void
  now?: () => number
  rules?: TradeRules
}

export interface TradeDesk {
  readonly ledger: Ledger
  /** A player comes in with what they own. False during a trade of theirs. */
  enter(player: string, goods: unknown): boolean
  open(id: string, a: { id: string; name: string }, b: { id: string; name: string }): TradeProblem | null
  act(id: string, player: string, action: TradeAction): TradeProblem | null
  leave(player: string): void
  /** Call about once a second. */
  tick(): void
  link(id: string, player: string): TradeLink
  onChange(f: () => void): () => void
}

export function createTradeDesk(o: TradeDeskOptions = {}): TradeDesk {
  const now = o.now ?? Date.now
  const rules = o.rules ?? TRADING
  const heard = new Set<() => void>()
  let ledger = o.ledger ?? newLedger()

  function keep(next: Ledger): void {
    if (next === ledger) return
    o.save?.(next)
    ledger = next
    for (const f of [...heard]) f()
  }
  const done = (r: TradeResult): TradeProblem | null => {
    keep(r.ledger)
    return r.problem
  }
  keep(recoverLedger(ledger, now()))

  const desk: TradeDesk = {
    get ledger() { return ledger },
    enter(player, goods) {
      const next = setBag(ledger, player, goods)
      if (next === ledger) return false
      keep(next)
      return true
    },
    open: (id, a, b) => done(openTrade(ledger, id, a, b, now())),
    act: (id, player, action) => done(act(ledger, id, player, action, now(), rules)),
    leave: (player) => keep(playerLeft(ledger, player, now())),
    tick: () => keep(tickTrades(ledger, now(), rules)),
    link: (id, player) => ({
      view: () => viewTrade(ledger, id, player, now(), rules),
      send: (action) => desk.act(id, player, action),
      onChange: desk.onChange,
    }),
    onChange(f) {
      heard.add(f)
      return () => void heard.delete(f)
    },
  }
  return desk
}
