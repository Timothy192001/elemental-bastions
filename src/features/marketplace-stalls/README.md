# Daily Stall

A livelier Marketplace: a stall on the plaza of the walkable city whose six wares change every day, its keeper behind the
counter, and bunting and paper lanterns over the market. Walk up to it and tap the prompt (or press E, or the
controller's button): the camera steps to the counter and the shop sheet opens beside it.

## What it sells

New stock at the player's own midnight; the same for everybody who opens the same faction's city on that date.

| Place | What | Coins |
| --- | --- | --- |
| 1 | a look of the city's own faction | the shop's price |
| 2, 3 | looks of the other three | the shop's price |
| 4, 5 | supplies for the base: gold, essence, timber, stone, iron | 30-60, two of each a day |
| 6 | a feast ware: Flower Rockets, Golden Rain, Sky Lanterns, three uses each | 15-20, three a day |

One of the looks is the deal of the day, a quarter off. Looks are the main shop's own (`src/shop/catalog.ts`): bought here
they are owned and worn everywhere, and there as well at the full price. What costs Shards stays in the main shop, for
Shards are only won in fights. Feast wares go into the pouch (the sheet's second tab), and are let off in the city.

Coins are the one wallet of `src/progression`. A tap on a ware only looks at it; the button at the foot pays, and rests for
0.45 s after it, so a double tap pays once. A device with no room left keeps the day's purchases and the pouch until there is
room or the page closes. All prices and amounts are a first setting, and stand in `stock.ts`.

## Files

| File | What |
| --- | --- |
| `register.ts` | the plugin: the sheet at the counter, keys, controller, camera |
| `stock.ts` | pure: every ware and price, the day's six |
| `trade.ts` | pure: buying, whole or not at all, behind `Till` |
| `till.ts` | that `Till` in the game: Coins, the shop, the base's vault and store room |
| `book.ts` | what was bought today, and the pouch (`elemental-bases-daily-stall-v1`) |
| `place.ts` | pure: where it stands, its collider, prompt and camera |
| `city.ts` | the stall in one visit to the city |
| `stall.ts` / `wares.ts` / `shapes.ts` | its four looks, the wares, merged pieces |
| `festoon.ts` | bunting and lanterns, rockets and sky lanterns |
| `sheet.ts` / `styles.ts` | the shop sheet (`ebdm-`) |

It stands at (-14, 0), where all four cities have 3 m free round it in both views. No light is added, nothing is allocated
per frame, and it is built behind the city's loading screen.

## Limits

- The city gives out neither its scene nor its walker, so `BaseWalker`, `Interactions` and `BaseHero` are wrapped while
  the plugin is mounted, and only pass on for everybody else. The stall appears with the hero: no hero body, no stall.
- It is not in other players' bases, not in the yard that is defended, and not on the city's map or signposts.
- The day is the device's own; there is no server that knows better.

## Checks

    node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/marketplace-stalls/marketplace-stalls.test.ts
    FACTION=tide PHONE=up OUT=/tmp/pics node src/features/marketplace-stalls/lab/check.cjs    # `npm run dev` first; PHONE=1 is sideways
