# Base harbor caravan

An allied supply skiff calls at the walkable base: it comes in over the ramparts, stops above a landing outside the War Gate,
lets a pallet of crates down between two banners, and flies on. The first call after a siege brings a small bundle. A plugin
(`AGENTS.md`); CSS prefix `ebhb-`. No button, and nothing that stays on the page.

- **When.** A few seconds after the base opens if a bundle is owed, else after 50 s; then every 4 minutes. It is 18 s on its
  way in and lies there for half a minute. Time counts only while the base is walked.
- **What counts.** Attack and Defend at the War Gate (the campaign's too), and the walkable base's own Defend. A siege lost but
  fought to its end brings half. One that was given up brings nothing, nor does a raid lost before its first wave was beaten.
- **How much.** For a level 1 base 24 gold, 4 essence and 6 stone, a tenth of a siege's loot (a fifth of its stone); it grows with
  the base's own level as siege loot does. At most three sieges wait, and one skiff brings them all.
- **Paid** as the load touches ground, into the same purse and with the same vault limits as everything else. A note says so for
  7 s, after the fight's own report. If there is room for nothing at all, it stays owed.
- **Other calls** bring their crates and nothing for the purse.
- **Where.** 16 m beside the gate road, in the Military Outpost and the Giant City; not on a visit to somebody else's base, and put away
  while the walls are defended, for raiders cross that ground.

Each faction has its own skiff: Stone's two square sails, Tide's tall leaning one, Flame's swallowtails, Gale's wings. It flies because
the quarter outside the gate is walled all round: a wagon would have nowhere to come from.

| File | What |
| --- | --- |
| `rules.ts` | pure: every number, the timetable and flight (`Voyage`), the bundle, what is owed (`Ledger`), which fights count (`SiegeWatch`) |
| `shapes.ts` | hull, sails, load and landing as geometry, in the colours of the merchants' wagons (`market-economy-live/theme.ts`) |
| `harbor.ts` | the meshes in one base, and what is solid; loaded with the first base that is opened |
| `note.ts` | the note |
| `register.ts` | joins them, and pays |

**Save:** `eb_base_harbor_v1` = `{ version, owed: [won or lost] }`. Anything damaged reads as nothing owed.

**Cost:** two draw calls while the skiff is away, seven at most, under 15,000 triangles, no light. It allocates next to nothing in a frame
(the test's limit is 200 bytes a tick), and the motion graph is not touched.

## Checks

```bash
node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/base-harbor-caravan/base-harbor-caravan.test.ts   # in npm test, by tests/base-harbor-caravan.vitest.ts
npm run build
node src/features/base-harbor-caravan/lab/check.cjs                                        # a bundle is brought; 844x390
SIZE=390x844 node src/features/base-harbor-caravan/lab/check.cjs
PART=siege node src/features/base-harbor-caravan/lab/check.cjs                             # a siege is won first
PART=look QUALITY=medium OUT=<folder> node src/features/base-harbor-caravan/lab/check.cjs  # pictures
```
