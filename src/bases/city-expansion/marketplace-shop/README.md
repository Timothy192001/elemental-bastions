# Marketplace (EB OV-67)

![Computer, phone sideways, phone upright](preview.jpg)

Walk up to a merchant's counter and a shop opens: building upgrades, wall cannon ammunition, looks, materials, and a shelf
to sell on. CSS prefix `ebms-`, z-index 40. **The game does not open it yet**: this step was to change no existing file.
The change that puts it in is ready:

```bash
git apply src/bases/city-expansion/marketplace-shop/city-wiring.patch
```

It adds the counters to the city's prompts (`city-details/plan.ts`), opens the shop there (`city-details/in-game.ts`) and
teaches `tools/shots/city-details.cjs` the new door. Other hosts:

```ts
const market = createMarketplace({ onClose, onTrade }) // both optional
market.open('ammo')   // false while no faction is chosen
market.isOpen         // hold the walk still, and leave the keys alone, while true
market.destroy()
```

## What is traded

| Shelf | Paid with | Notes |
| --- | --- | --- |
| Buildings | gold, essence, materials | The same levels, prices and rules as Your Base (`economy/upgrades`) |
| Ammo | gold, essence | Your faction's two kinds, 60 of each at most |
| Looks | Cosmetic Shards | The base's own looks, worn at once. The base's rule is that Shards buy looks and gold never does |
| Materials | gold | Timber 20, stone 30, iron 60; 30 of each at most |
| Sell | | Goods go back at half price; one essence brings 2 gold |

- **Materials** stand in for up to half of an upgrade's gold, at the full price paid for them. So they are also a way to keep
  gold that the vault has no room for.
- **A sale the vault cannot hold is refused**, never paid in part.
- No trade or chain of trades makes a profit (the test runs ten thousand at random).

Prices are a first setting (`shopCatalog.ts`) and have not been played for balance.

## Where it is kept

Gold, essence, levels and looks are in the base's profile (`elemental-bases-progress-v1`), Shards in the shop's purse. Only
the store room is new: `elemental-bases-market-v1`. A trade that changes both is stored whole or put back, and the player is
told when the device keeps nothing.

**The cannons do not use up the ammunition yet**, and the shelf says so. The ids are those of `cannon-upgrades` (PR 168);
a siege takes shots with `takeGoods('frost-lance', 1)`, which gives back how many there were. PR 168 shoots without
counting, so whoever joins the two has to decide what an empty store room means. Take the sentence off the shelf then.

## Files

| File | What |
| --- | --- |
| `shopCatalog.ts` | Pure: goods, prices, room |
| `trade.ts` | Pure: buying, selling, upgrades with materials |
| `marketStore.ts` | localStorage: reading, `commit`, `takeGoods` |
| `marketPoints.ts` | Pure: the walker's prompts at the counters |
| `shopModal.ts`, `styles.ts`, `icons.ts` | The screen |
| `marketplace.ts` | Joins them |

`stage2/profile.ts`, `rules.ts` and `words.ts` are imported directly, for that folder's `index.ts` only gives out `stage2`.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/marketplace-shop/marketplace.test.ts
```

```bash
node src/bases/city-expansion/marketplace-shop/lab/check.cjs
```

The second needs `npm run dev` and trades in a real page on four screens. By eye:
`/src/bases/city-expansion/marketplace-shop/lab/?faction=tide&gold=800&essence=150&shards=30&tab=sell` (it overwrites this
browser's base save).

Still to do, in files that were off limits: the test into `npm test` (`package.json`); the folder, `ebms-` and
`elemental-bases-market-v1` into `CLAUDE.md`.
