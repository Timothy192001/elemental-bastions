# Living Marketplace (OV-9)

A Marketplace to walk through: five stalls round a square, five merchants, and the trading screen. Everything comes from
`index.ts`. The same faction (`'stone' | 'flame' | 'gale' | 'tide'`) and seed always give the same market. Another seed
swaps the merchants' places, shifts the stalls, and changes what lies about and what is on the shelves.

| Merchant | Trades | For |
| --- | --- | --- |
| Quartermaster | rations, bandages, drill book, contracts, whetstones, liners | gold |
| Blacksmith Broker | ingots, quench oil, plans for the forge | gold |
| Alchemist | vials, flasks and carboys of essence | gold |
| Banner Weaver | four banners a faction, looks only | Shards, and nothing else takes Shards |
| Trade Post | buys and sells essence, timber, hide, ingots, oil | gold |

## In a city

```ts
import { createMarketplace, normalizeMarket, purseHost } from './bases/city-expansion/marketplace/index.ts'

const market = createMarketplace({
  faction, seed, position: { x, y, z }, yaw,        // yaw 0: the gate looks along +z
  detail: phone ? 'low' : 'high',
  host: purseHost({
    read: () => ({ wallet, market: savedMarket, caps }),
    write: (next) => save(next.wallet, next.market), // false: not stored, and the trade never happened
    shards: shopPurse,                              // progression/cosmetics; leave purseHost out if one wallet holds all
  }),
})
scene.add(market.group)
// BaseWalker: colliders: [...city, ...market.colliders], points: [...city, ...market.interactions],
//             onInteract: (zone) => market.interact(zone) || otherBuildings(zone)
market.update(dt, walker.state)                     // each frame; the visitor makes merchants look up
market.setDaylight(k)                               // 1 day .. 0 night: lanterns light the stalls
market.dispose()
```

- Pass a stored market through `normalizeMarket(value, faction, seed, now)` when a save is loaded.
- Keep one `MarketState` for a player. It survives a change of city; only the shelves differ.
- `caps` is what the base's stores hold. Gold or essence that would not fit is refused, never lost.
- While `market.ui?.isOpen`, stop feeding the walker. The screen keeps keys and touches to itself.
- No lights are added, so putting up a market never makes other shaders compile again.

## Using the pack

What the Quartermaster and Broker sell waits in `MarketState.pack`. The market does not know the army or the forge:

- `packOf(state)` lists it; `packItem(id).effect` says what one does: `reinforce` / `train` (minutes ahead), `recruit`
  (troops), `siege-boost` (percent, at most `MOST_BOOST` in one siege), `forge` (gold and essence off a piece).
- `takeFromPack(state, id, n)` takes them out (null: not that many). Apply the effect and store both together.
- `forgeDiscount` works out what materials and a plan take off a price.

## The rules (`goods.ts`, `market.ts`; pure)

- `executeMarketTrade({ market, wallet, now, caps }, { item, side, qty, expect })` changes nothing it is given: it returns
  the next market and wallet with a receipt, or a reason. `expect` is the price the player saw.
- Shelves and prices change every 6 hours (`RESTOCK_MS`), from the seed and the clock, so closing the page changes nothing.
- Prices move with each piece traded. The test's traders, greedy and random, never make gold out of gold.
- The history keeps the last trades (`MARKET.history`).

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/marketplace/market.test.ts
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/marketplace/scene.test.ts
npm run dev   # then /src/bases/city-expansion/marketplace/lab/?faction=flame&seed=3&low
node src/bases/city-expansion/marketplace/lab/check.cjs   # the trading screen, PASS / FAIL
node src/bases/city-expansion/marketplace/lab/shots.cjs   # pictures
```

A market at `low` is about 105,000 triangles in about 35 meshes, at `high` about 160,000, without the merchants.
CSS prefix `ebmk-`, z-index 40.
