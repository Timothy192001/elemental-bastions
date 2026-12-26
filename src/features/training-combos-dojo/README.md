# Dojo Trials

Three quick trials at the walkable city's Training Yard. Walk up to a dummy and press **G** (tap "Dojo Trials", △ / Y on a
controller). `src/features/registry.ts` finds the plugin by its folder; nothing outside this folder was changed. The older
Training Drills stay where they are, on **F**.

| Trial | What it asks | Buttons |
| --- | --- | --- |
| Parry Timing Trial | Block eight attacks just before they land; the wind-ups get shorter | Block (K, L2 / LT) |
| 5-Hit Elemental Flow Combo | The element's own five blows, three chains, the last at a fight's speed | Strike (J, □ / X, R2 / RT) |
| Aerial Flip Counter | Jump a sweep, boost, flip over the partner, strike on landing; four rounds | Jump (Space, ✕ / A), Strike |

Blows, parry window (`guard.ts`) and the three-stage jump (`move.ts`) are the game's own. A parry pressed up to 0.08 s after
the blow still counts, for hands and screens lag. With one button to press, a tap or click anywhere counts.

## Medals and coins

The score is out of 1000: a perfect press is worth 1, a good one 0.6. Bronze takes 450, Silver 650, Gold 850. Each medal pays
Mastery Coins **once, ever**: 10, 15 and 25, so 150 for everything (`MEDAL_COINS`). A better medal won at once pays those
under it too. Coins go into `src/progression`'s wallet, which the shop spends from. A trial stopped early gives nothing.

Medals and best scores are kept on the device as `eb_dojo_trials_v1`, for all four factions together.

## Files

| File | What it does |
| --- | --- |
| `register.ts` | The plugin: the prompt, the keys, the city held still meanwhile. All that is in the first download, with `reach.ts` and `styles.ts` |
| `reach.ts` | Pure: who stands at the yard |
| `dojo.ts` | The trials, whole: hands, clock, result. Fetched when first opened |
| `trials.ts` | Pure: what is asked when, how a press is judged, medals. All tuning in `TUNING` and `MEDAL_AT` |
| `medals.ts` | What is kept, and the pay |
| `stage.ts` | The ring, the hero and a partner, and one sun that casts real shadows on phones too (1024 pixels over 14 m). It has a renderer of its own, given back on leaving |
| `canyon.ts` | The ground under it all: cracked earth in banks, sandstone stacks and a canyon wall, as on Trial 2's field. Two draw calls; the scans are the game's own (`public/textures/`), and without a line it is plain earth |
| `hud.ts`, `styles.ts` | Panels, track and buttons (`ebdt-`) |
| `sound.ts` | The combat sound pack, under mute and the Effects slider |

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/training-combos-dojo/training-combos-dojo.test.ts
```

`npm test` runs it through `tests/mobile-shadows-terrain.vitest.ts`. In the game, with `npm run dev` freshly started, for an edit while it runs leaves the page with two copies of the plugin (`PHONE=1`, `PORTRAIT=1`, `FACTION=gale`, `OUT=<folder>` for pictures):

```bash
node src/features/training-combos-dojo/lab/check.cjs
```
