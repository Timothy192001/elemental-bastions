# Merchant caravans, bulk deals and gold for essence (OV-27)

Every 14 minutes a trading caravan of one of the four factions rolls in through the city gate, stands in the court for the
rest of its ten minutes, sells, and rolls out again. Everything follows from faction, `seed` and the clock, so every device
shows the same wagons, deals and prices, and a second city with another seed gets others.

```ts
const caravans = createCaravanSystem({ faction, seed, host, gate: { x: 0, z: 40, yaw: 0 }, detail: phone ? 'low' : 'high' })
cityGroup.add(caravans.group)
caravans.update(dt, player)   // once a frame
caravans.dispose()
```

| File | What |
| --- | --- |
| `goods.ts`, `prices.ts`, `deals.ts`, `trade.ts`, `schedule.ts` | Rules, pure (`rules.ts` exports them without three.js): goods and houses; prices that wander within 14% and are chalked up every 15 minutes; `getDailyDeals` (three all day, four flash deals of six hours, changing at midnight UTC); buying, all or nothing; who comes when |
| `caravan-system.ts` | `MerchantCaravanSystem`: joins rules, scene and screen |
| `route.ts` | The way in, round the court and out; `gate` moves it, `route` replaces it |
| `train.ts`, `wagon.ts`, `cargo.ts`, `ox.ts`, `ox-shape.ts` | Wagons, loads and oxen: instanced per part, one skin for all oxen |
| `people.ts` | Merchant and drover: the visitors' own fighters in robes (`src/bases/hero`), standing upright with bent elbows |
| `celebration.ts` | A bargain struck: coins ring out over the tailgate, motes rise, the lamps flare (calm with Reduce Motion) |
| `ui.ts` | The trading screen (`ebcv-`, z-index 40) |
| `lab/` | Dev page, pictures (`shots.cjs`) and page checks (`screen.cjs`) |

## The host

`read()` gives the wallet, the stored `CaravanTrade` (null at first; pass what was saved through `normalizeTrade`) and the
stores' caps. `commit(next, receipt)` stores wallet and trade **and** puts `receipt.goods` into the player's pack, or does
none of it and returns false: then nothing was bought. Without a host the caravans come and go, but do not trade.

The goods' ids are the living Marketplace's pack ids (OV-09), so they can go into the same pack. That step is not needed
here, but until some pack exists the host has nowhere to put goods: refuse those receipts (`receipt.goods.length > 0`) and
only the essence can be bought. No bundle can be sold back at its trade post for more than it cost.

## Worth knowing

- Deals and exchange are open only while a caravan stands (`trading`); `deals()` and `quote()` can always be read.
- `colliders` and `interactions` change as the caravan comes and goes: read them again on `onEvent`, or every frame.
- The caravan is built a few milliseconds a frame, while the last one is away. `await warm(renderer, camera, scene)` behind
  the loading screen compiles its shaders and has the first one ready.
- `dispose()` gives back everything made here. The people's shared files stay in the hero module's own cache.
