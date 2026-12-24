# The shop (`src/shop`)

Looks only. Nothing here changes damage, health, speed or cool-downs, and every single look can be earned by playing.

| File | What it does |
| --- | --- |
| `catalog.ts` | Pure: 24 looks (Flame, Tide, Stone, Gale; outfit, armor finish, trail, victory stance) and the products a store can sell |
| `economy.ts` | Pure: what a match pays, daily limits, buying, wearing, redeeming a purchase once |
| `store.ts` | The state on this device (`localStorage` `eb_shop_v1`), `usePurse`, videos, purchases |
| `adapters.ts` | The doors to ad networks and stores. Shut by default |
| `looks.ts` | How a dye and a trail look on a fighter |
| `in-game.ts` | `shopInGame`: the four calls `game.ts` makes |
| `panel.ts` | The shop panel (`ebshop-` CSS) |

Armor finishes show on Battlegear and Samurai Armor (character designer), not on robes.

## Rewarded videos and purchases

By default there is no button, no script is loaded and nothing is paid. A portal's or app's build loads its SDK and opens
the door once, at start:

```ts
import { bridgeAds, crazyAds, pokiAds, setAds, setStore } from './shop/adapters.ts'
setAds(pokiAds(PokiSDK))
setAds(crazyAds(CrazyGames.SDK))
setAds(bridgeAds('admob', async () => (await showRewardedVideo()).rewarded)) // through the app's native bridge
setStore({ name: 'play', products, buy, restore }) // StoreAdapter
```

- Only a video watched to its end pays, at most `VIDEO` a day.
- Written from the SDKs' documented calls; **not yet run against a live SDK**. That build must also mute and pause the
  game while a video plays.
- `redeem` hands a purchase over once per receipt. Everything is kept on the device, so receipts must be checked by a
  server before real money is taken.
- `mockAds` / `mockStore` are for tests.

## One wallet with `src/progression`

Coins are `src/progression`'s Mastery Coins: `purse.ts` there calls `usePurse` as the game loads. What was in the shop's
own purse moves over once; after that the shop keeps no Coins of its own (`eb_shop_v1` says 0).

A match pays Coins in one place only: bounties, new ranks and the first match (`src/progression/rules.ts`). The shop's
`payMatch` pays Shards for wins, which nothing else does.
