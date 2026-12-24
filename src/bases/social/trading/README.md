# Marketplace trading (EB 5.4)

Two players trade looks: both put them on the table, both say ready, both review the same frozen offers, both confirm.
Import from `index.ts`. Test: `src/bases/social/trading/trading.test.ts`. CSS prefix `ebtd-`, z-index 40. No new packages.

- `goods.ts` (pure): `Goods` (looks from `src/shop/catalog.ts`, gold, essence), what they are roughly worth.
- `trading.ts` (pure): the rules. `Ledger` (bags and trades in one value), `openTrade`, `act`, `tickTrades`,
  `playerLeft`, `recoverLedger`, `tradeWarnings`, `viewTrade` (one side's picture, plain JSON), `TRADING` (every number).
- `desk.ts`: `createTradeDesk`, the one owner of a ledger; saves before it tells anybody. `TradeLink` is one player's end.
- `shop-goods.ts` (pure): `goodsFromShop`, `tradeInShop`: to and from the shop's state.
- `trade-ui.ts`: `createTradePanel`, the overlay. It decides nothing.

## How it is kept safe

- **Escrow:** what is offered leaves the bag at once. Cancel, a lost connection, 3 idle minutes or a restart gives all
  of it back. The ledger is saved in one write, so goods are never lost or doubled.
- **Both confirm:** a confirm counts after 5 seconds of review and only for the offer it was made for. Any change
  clears both players' ready and confirm.
- **Warnings** (nothing back, more than twice the worth, their offer changed since the last review) need a tick; the
  rules refuse a confirm without it, not only the screen.
- Names lose invisible letters, and the end of the player's id stands beside them.
- A look the other already has cannot be offered. Looks from a real-money purchase cannot be traded: "restore
  purchases" would hand them out again.
- **Looks only at first:** `TRADING.resources` is false. Set it to true for gold and essence; rules, screen and tests
  are there.

## Wiring

**Trades between real players need a server.** Looks are kept on the device today (`eb_shop_v1`), so a page cannot be
trusted to say what it owns. The desk has to run in a server room that also keeps the players' looks, and get the
player ids from the connection, never from a message.

```ts
// server room
const desk = createTradeDesk({ ledger: saved, save }) // desk.enter, .open, .act, .leave; desk.tick() once a second
// page: `link` sends actions and holds the last view (desk.link(id, me) when the desk is on the page, for a demo)
const trade = createTradePanel({ onClose: (d) => d && tradeLooks(d.gave.looks, d.got.looks) })
trade.open(link)
```

- `src/shop/store.ts` needs one line, as `change` is private there:
  `export const tradeLooks = (gave: readonly string[], got: readonly string[]): boolean => change((s) => tradeInShop(s, gave, got))`
- A page that was closed before it heard of a finished trade must take its looks from the server when it comes back.
- Add `trade.isOpen` to the game's `overlayOpen`, and close the panel in `start()`. The shop must not be open during a
  trade.
