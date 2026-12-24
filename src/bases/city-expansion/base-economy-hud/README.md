# Base economy HUD (EB OV-56)

The walkable base's top strip: the city's tier and four resource pills, with `+gain` / `-spend` floats between the world and
the pills. Import from `index.ts` only. CSS prefix `ebeh-`; nothing is stored. **Nothing in the game uses it yet**:
`game.ts` and the page were off limits for this step.

![Phone and computer](preview.jpg)

```ts
import { createBaseEconomyHud } from '../bases/city-expansion/base-economy-hud/index.ts'

const hud = createBaseEconomyHud({
  faction, cityLevel: 1,
  holdings: { gold, stone, timber, elementalShards },   // null: the game does not keep it, no pill
  caps: { gold: 1000 },                                 // optional: a fill line, amber when full
  parent: baseLayer,
  onCity: () => openUpgrades(),                         // optional: makes the badge a button
  reduceMotion: () => getSettings().reduceMotion,
})

hud.update({ gold: wallet.gold }, { kind: 'caravan' }, { x, y })              // floats out of that point on the page
hud.update({ gold: wallet.gold }, { kind: 'upgrade', label: 'Blacksmith Lv 3' })
hud.update(all)               // no cause: only put right (a save loaded, another base)
hud.setCityLevel(2)           // the badge flares
hud.setVisible(false)         // under a full-screen panel
hud.destroy()
```

- **Give it what the player holds, not the gain.** It floats the difference, so it never shows gold a full vault turned away.
- **Causes**: `market`, `caravan`, `upgrade`, `siege-defense`; `label` replaces the words.
- **Under a panel**: call `setVisible(false)` while a base screen, a siege or a scene covers the city. What is bought or won
  meanwhile is shown when it is back, one cause after another, each added up.
- Eight sales in a row are one float that counts up. At most two floats hang under a pill.
- There is no per-frame call. Floats are transform and opacity only; the numbers use frames only while they run.
- Reduce Motion: floats stand still, numbers change at once.

## Before it goes in

- **Stone, Timber and Elemental Shards have no store yet.** The base's wallet (`economy/wallet`) holds gold, *Elemental
  Essence* and *Cosmetic Shards*. Either essence is what is shown as Elemental Shards (`elementalShards: wallet.essence`) and
  stone and timber wait as `null`, or the wallet gets new currencies. Do not wire Cosmetic Shards here: they buy looks only.
- **Tier names**: 1 Outpost and 5 Grand Bastion are this step's; 2-4 are those of `growth-tiers` (PR #137), which calls its
  first and last Starter Outpost and Giant Capital City. Pick one set.
- **Place**: under the city's own top row (`ebct-top`) set `--ebeh-top: 50px` on the parent. The compass strip of PR #173 then
  goes below it (`--ebwm-bar-top: 92px`; on an upright phone `--ebwm-map-top` too), and so does the banner of PR #174
  (`--ebup-top`). `ebph-`, the base screen's bar, is not for the same page.
- z-index 5 inside its parent: make it once the city's loading veil is gone, or keep it hidden until then.

## Files and checks

| File | What |
| --- | --- |
| `rules.ts` | Pure: names, differences, words, tiers, what waits |
| `resourceBarHud.ts`, `cityTierBadge.ts`, `floatingGainToast.ts` | The pills, the badge, the floats |
| `baseEconomyHud.ts` | Joins them |
| `icons.ts`, `styles.ts` | Marks and CSS |
| `lab/` | Dev page and page check, not in the build |

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/base-economy-hud/base-economy-hud.test.ts
node src/bases/city-expansion/base-economy-hud/lab/check.cjs   # with `npm run dev`: twelve phone screens and a computer, 15 s
```

`package.json` was off limits, so the test is not in `npm test` yet. By eye: `npm run dev`, then
`/src/bases/city-expansion/base-economy-hud/lab/?city=1&faction=tide&level=3`.
