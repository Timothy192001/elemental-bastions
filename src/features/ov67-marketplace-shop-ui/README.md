# The Marketplace in the base (OV-67)

The Marketplace, opened from where a player runs short. No button is added to the HUD.

| Door | Where it is |
| --- | --- |
| Marketplace | the last row of the Build panel, so only while something is being built |
| Open | a card at the top of the base screen's Upgrades |

Both open the screen that was there already (`src/bases/city-expansion/marketplace-shop`), with its prices, its store room
and its save, so there is one Marketplace whichever door is taken, the city's Stations among them. On its shelves: walls,
turrets and the other structures (Buildings), wall ammunition, looks, materials, and Sell.

Added to that screen, from every door:

- **Elemental Essence for gold**, on the Materials shelf: 8 gold each (`ESSENCE_PRICE`), as much as the vault holds. The
  merchants pay 2 for it, and a siege pays six gold to one essence, so nothing can be traded in a circle. It is a first
  setting and has not been played for balance.
- **A double tap pays once**: a button takes no other press for 0.45 s after a trade.

## Files

| File | What |
| --- | --- |
| `register.ts` | the plugin: doors, keys, the walk held meanwhile |
| `counter.ts` | what is added to the shop's screen |
| `essence.ts` | pure: price, room, buying |

`update` looks at three live lists of the page four times a second and makes nothing. The keys go through `KeyGate`
(`city-stations`), which is on the window before the city is, so Escape closes the shop and not the base.

## Limits

- The shop's ammunition is not used up by the cannons yet; its shelf says so.
- The materials' Dressed Stone is not the Stone of the base's bar, which builds barracks wings.

## Checks

```bash
npx vitest run tests/ov67-marketplace-shop-ui.vitest.ts
```

In the built game (`npm run build`, `npm run preview`), also with `SIZE=390x844`:

```bash
SIZE=844x390 OUT=/tmp/pics node src/features/ov67-marketplace-shop-ui/lab/check.cjs
```
