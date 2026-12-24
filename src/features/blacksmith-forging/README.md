# Tempering at the Blacksmith

**Temper** on the Blacksmith's screen (from the walkable city or from Your Base) opens a game of about ten seconds: take the
hero's weapon or gauntlets out of the coals in time, strike five blows, lift the piece out of the water. Good timing puts a
small temper on one bar of that piece.

One button does it all: tap anywhere, Space or Enter, or the controller's A. Escape stops a run, which changes nothing.

| Work | What it gives |
| --- | --- |
| Flawless (quality from 0.9) | +2% |
| Sound (from 0.6) | +1% |
| Flawed | nothing, and nothing is lost |

- **Never more than the piece's tier**, so 5% at most, and the Blacksmith's own upgrades open the way. It costs no gold.
- **One bar a piece**, out of those it is made for. Work for another bar moves the temper there. Endurance is not offered:
  no fight reads it yet.
- Each level makes the needle a little faster and the gold a little narrower.
- It counts in **fights started from the base** only, like all the base's gear, for pieces the hero carries. All gear
  together still moves no bar past crafting's 15%.

## Kept with the save slot

The tempers are one of the base's `extras` in `base-save-slots` (key `blacksmith-forging`), so every base has its own, and
they are copied, shared and deleted with it. There is no new storage key. What a save says is checked, for it may come from
a stranger's base code: unknown pieces and bars are left out, levels held to the most there is, and in a fight to the
player's own tier. The pieces themselves belong to the player, not to a slot; that is Stage 2's.

## Files

| File | What |
| --- | --- |
| `register.ts` | the plugin: the button on the Blacksmith's screen, keys, frames |
| `rules.ts` | pure: pieces, bars, marks and grades, and the run (`ForgeRun`); every number |
| `store.ts` | reads and writes the save slot in use |
| `edge.ts` | the tempers in a fight, laid over `stage2.edge` |
| `panel.ts`, `styles.ts` | the screen (`ebfo-`, z-index 41) |
| `scene.ts` | the picture: one 2D canvas, still parts painted once, one pool of 110 sparks and puffs |
| `sound.ts` | anvil, coals and quench, made on the device; mute and the Effects slider hold |

A 2D canvas and not Three.js, because the city keeps its WebGL picture under the Blacksmith's screen and a phone should not
hold a second one for a gauge and a hammer.

## Limits

- The Blacksmith's own bars do not show the temper; only this screen does.
- The outpost and the fighter look the same with a tempered weapon.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/blacksmith-forging/blacksmith-forging.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. In the game, with `npm run dev` freshly started
(`OUT=<folder>` for pictures, `CITY=1` by the city's door):

```bash
VIEW=390x844 FACTION=tide node src/features/blacksmith-forging/lab/check.cjs
```
