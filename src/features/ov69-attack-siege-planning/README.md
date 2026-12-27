# Attack siege planning (OV-69)

Whoever attacks from the War Gate stages the attack first: **a road in** and **the formation the squads open in**, then one button. The panel comes right after the tactic card, before the march (or before the search for a rival), and is gone with the answer. Nothing of it is ever on the HUD.

| Road | Leads to | Tower fire | Traps |
| --- | --- | --- | --- |
| High Road | Left Wall | less | 1 |
| Gate Road | War Gate | most | 2 |
| Low Gully | Right Wall | less | 1 |

| Formation | What the squads do |
| --- | --- |
| **Shield Wall** | close ranks, a Shield March down the road; 12 m before the wall (or after 75 s) shields down and strike |
| **Wedge** | one squad ahead, the rest at its shoulders, straight at that part of the wall |
| **Split Column** | every other squad takes the neighbouring road (beside the Gate Road: the Low Gully) |

What the panel says of the roads is true of every base (the test measures it on the siege's own field). It warns Stone off the Gate Road, whose breach is for stone and not for timber.

- It opens with the road of the time before and the formation that goes with the tactic just chosen, so one tap starts the battle. The tactic's three waves run as ever; the plan gives the opening orders in its place.
- **The player's own orders always win**: a squad that gets one is out of the plan for good. Reserves that come up follow the plan.
- Rematches keep the plan; back home it is forgotten.
- Not asked: a new player's practice siege, a defense, sieges from the campaign map (they have the full planning map), sieges by test hook.
- Keys: Q W E roads, A S D formations (at the gate 1-3 belong to the hero's loadouts), arrows and Tab, Enter, Escape for Back. A controller moves through it as through any dialog.

## Files

- `rules.ts`: pure, every number and word. `siege.ts`: the plan at work in a base siege, only through the siege's own orders.
- `panel.ts`: the panel (`ebsp-` CSS, z-index 41, over the gate).
- `works.ts`: joins them to the gate: the gate's own Attack button waits for the answer and is then pressed again. Loaded with the first visit to the base. `register.ts`: the plugin; it has no `update`, so it costs nothing a frame.

The last plan is kept in `eb_attack_staging_v1` (`{ lane, formation }`; anything damaged is no plan).

## Checks

```bash
node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/ov69-attack-siege-planning/ov69-attack-siege-planning.test.ts   # in CI by tests/ov69-attack-siege-planning.vitest.ts
npm run build && SIZE=390x844 NOTCH=1 node src/features/ov69-attack-siege-planning/lab/check.cjs   # 844x390 by itself; PART=panel, siege, rival; OUT=<folder> for pictures
```
