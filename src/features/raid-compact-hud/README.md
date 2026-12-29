# Compact raid HUD

"Defend" on the walkable base, on a phone. Its buttons came from four features and stood in five places. On an upright phone
"To the road" and the readings over it lay on the hero.

| | Before | Now |
| --- | --- | --- |
| Where | five places, two throws half way up the page | one group in the right thumb's corner, where Punch and the moves are in a match |
| Upright | "To the road", the aim and the threat over the hero | nothing over the hero |
| Buttons and readings on the wall, share of an 844x390 page | 9.2% | 7.4% |
| "35 m · 12 in the blast" | ran out of its plate | the plate is as wide as its words |
| A full surge | its long name lay on "To the road" and took the finger | "Surge" in the ring, as in a duel |
| Orders | 104 x 48 | 88 x 44, as in a siege at the War Gate |

- **No button is added and none is lost.** None is under 44 px. Strike and Guard, down on the road, take the places of the
  two throws, which are only there on the wall.
- A stylesheet and nothing else: nothing runs in a frame, no other feature's file is changed. Damage, orders and keys are
  as they were. Computers with a mouse and sieges at the War Gate are unchanged.
- It holds only while the one Orders button is there (`ebod-on`): without `orders-drawer` the gate's row needs this corner.

Files: `layout.ts` pure: every place and size, and the CSS made of them. `register.ts` the plugin. No CSS prefix of its own.

Tests: `tests/raid-compact-hud.vitest.ts`. In the built game, with real touches, on five phone sizes (about a minute):

```bash
npm run build && EL=stone node src/features/raid-compact-hud/lab/check.cjs   # EL=tide|flame|gale, OUT=<folder>
```
