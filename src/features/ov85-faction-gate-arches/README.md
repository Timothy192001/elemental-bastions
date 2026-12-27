# Sculpted arena gates (OV-85)

Round the daylight arenas (Duel, Trial, Trial 2) stands a gate for each faction, carved in stone and bronze, with a pair of
landmarks before it. They give each arena a skyline to know your way by. Nothing on the page, nothing to press.

The walkable base's War Gate is dressed by `sculpted-faction-gates` (outside) and `faction-gate-arches` (yard); this is not
about that one.

![Stone, Tide, Flame and Gale, in the Duel, the Trial and Trial 2](preview.jpg)

| | Stone and metal | The crest | The landmarks |
| --- | --- | --- | --- |
| Stone | sandstone, brown bronze | a stepped mountain of blocks under a bronze point | needles bound with bronze |
| Tide | pale marble, green bronze | two waves breaking over a shell | springs of three waves |
| Flame | red-brown basalt, copper | swept horns round a standing flame | bowls with a bronze flame |
| Gale | ivory limestone, gold | spread wings under turning rings | rings on a slender shaft |

## Where

| Arena | Gates | Landmarks |
| --- | --- | --- |
| Duel (also 2v2, 3v3, the Dojo) | before the coliseum's own four, whose barred arches show through them | in the court, where the stands begin |
| Trial | 47-52 m out, 1.3 times as large, where the broken precinct wall lets them be seen | beside them |
| Trial 2 | 73-78 m out, 1.8 times as large, past the end of the river bed | beside them |

On open ground `gateSites` moves a gate a little to the side or back, until it stands on no pool, tree, wall or stack and as
little as possible hides it from the court. The same every time.

## Files

- `plan.ts` (pure): places, sizes, colours, budget.
- `carve.ts`: the carving, on the bench of `sculpted-faction-gates` (`sculpt.ts`, `signs.ts`). One geometry a gate.
- `stone.ts`: the one material. The fourth byte of a corner's colour says stone, enamel or bronze.
- `gates.ts`: puts them into the match's scene and frees them. `register.ts`: the plugin.

## What it costs

- **One draw call for each gate in view**: one or two in play, four at most. A gate near the sun's shadow box is drawn once
  more, into the shadow map.
- 33,100 triangles for all four (12,500 on Low), some 4,500 to 10,000 of them in view.
- One program, made behind the loading screen. No light, no new texture: the grain is the ground's own.
- A frame compares two names and does nothing else: a few bytes at most, measured on Node 22. Nothing moves.

## Limits

- Nothing is solid. Nobody gets there: the Duel's ring ends at 22 m and Trial 2's ground at 60 m.
- In every arena two of the four have the midday sun behind them. The material gives them some of the court's light back.
- Another quality tier picked in the middle of a match shows in the next one.
- Frame rate on a real phone has not been measured; draws, triangles and programs have.

## Checks

`npm test` runs the node test through `tests/ov85-faction-gate-arches.vitest.ts`. In the built game:

```bash
npm run build
MODE=trial OUT=/tmp/gates node src/features/ov85-faction-gate-arches/lab/shots.cjs   # MODE=duel|trial|trial2, SIZE=390x844, QUALITY=low
```
