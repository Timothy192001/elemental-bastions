# Fortification ring presets (OV-73)

One tap in the walkable base's **Build** panel fortifies the whole yard. A plugin (`AGENTS.md`); CSS prefix `ebri-`.

| Preset | Plots | What stands there |
| --- | --- | --- |
| **Inner Keep** | 1, 2 | Watchtowers by the avenue, level 1 |
| **Bastion Ring** | 1, 2, 5, 6 | the same and Barracks Wings behind the yard, all level 2 |
| **Outer Citadel** | all six | the same and Defense Cannons out by the War Gate's corners, all level 3 |

- **Nothing is on the HUD.** The three buttons are a row inside the panel and come and go with it.
- **A preset is the whole layout:** plots outside its rings are cleared. A second tap on the same preset puts back what stood
  there, for as long as nothing else was built since and the page is open.
- **It goes up a plot at a time**, from the middle outward. One building already costs a long frame (other features lay out the
  ground about it anew), so six in one go would hold the picture still. The panel builds nothing else meanwhile.
- Somebody in the way: the rest goes up, the line below names the plot, and one more tap finishes it.
- Shutting the panel finishes a ring at once. Leaving the base writes down what was still to come.
- As with the panel's own Place button, building is free and only for the looks of the yard: no siege number changes.

| File | What |
| --- | --- |
| `register.ts` | the plugin: wraps `BuildHud`'s `paint`, `click`, `show` and `dispose`, and undoes that when it ends. It has no `update` |
| `rules.ts` | pure: the rings, the presets, what a press does, the words |

Everything is built through `CityWorld.place`, so colliders, saving (`eb.outpost.1.<faction>`) and the rise of `base-build-feel` are the game's own.

## Checks

```bash
npx vitest run tests/ov73-city-tier-ring-presets.vitest.ts
npm run build && SIZE=390x844 OUT=<folder> node src/features/ov73-city-tier-ring-presets/lab/check.cjs   # 844x390 by itself
```
