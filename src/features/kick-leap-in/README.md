# Kicks leap in

Flame's and Gale's kicks close on a foe up to 4 m away within about a tenth of a second. The fighter was carried there on the
boot they stood on, flat on the floor, at up to 32 m/s. Now they leap in: the body leaves the floor, the leg it stood on is drawn
up behind, and they are down again as the kick has landed.

![Frame by frame, before (top of each pair) and now: Flame's Axe Kick, Gale's Flying Double Kick](preview.jpg)

| Boots along the floor on the way in, built game, a foe 4 m away | before | now |
| --- | --- | --- |
| Roundhouse | 127 cm | 0 |
| Axe Kick | 171 cm | 21 |
| Crescent Kick | 119 cm | 7 |
| Flying Double Kick | 54 cm | 0 |

What is left is the frame in which they push off.

- **Who:** every full fighter (you, a duel's opponent) who throws one of these moves, in every match mode.
- **Looks only.** How far, how fast and when a kick goes in, its reach and damage are the game's.
- **Not touched, to the last bone:** a kick at arm's length, moves that carry nobody in, the two that really fly (Wind Leap, Dive
  Slam), walking, jogging, sprinting. Punches have `strike-step-in`.

## How

`LEAPS` in `src/game/bending-body.ts` does the same for three moves of Stone and Tide and for the dodge; these kicks are not in it.

| File | |
| --- | --- |
| `rules.ts` | which kicks close in, and from which frame to which, read from the game's tables; how high (pure) |
| `register.ts` | gives `MotionDrive.update` that height as the move's `lift`, by how fast the body is really carried; draws the leg up in `Legs.aim` |
| `lab/check.cjs` | the drawn boots in the built game, film strips and the page |

`Legs.aim` and a foot's `oy` are private to `Legs`; the test fails if they are renamed.

## Checks

```bash
npx vitest run tests/kick-leap-in.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/kick-leap-in/lab/check.cjs   # SIDE=air VIEW=390x844
```
