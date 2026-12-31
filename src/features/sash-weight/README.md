# Weight in the waist sash

The hero's sash stood out level from the hip like a board at every pace above a walk: a sidestep or two steps back in a duel
were enough. The chain under it lost its weight as it got faster. Now each piece of it weighs what doubled wool weighs, and
the air has to lift it.

![Stepping aside (rows 1 and 2) and backing off (rows 3 and 4): before, and now](preview.jpg)

| Tide in a duel, built game: the tip hangs below level | Before | Now |
| --- | --- | --- |
| Backing off | 12° | 28° |
| Stepping aside | 17° | 74° |
| At a sprint | 13° | 30° |

The faster the hero, the higher it rides: backing off, Gale's goes from 10° to 24°, and Stone's now hangs at 31°.

It also swings on past the hip when the hero stops, flies up as they fall, and a ripple runs down it in a stream of air. Where
it is blown against a leg it lies flat on the robe; it stood on edge there, half inside.

Looks only: no button, nothing on the page, no clip, stride, speed or arm swing touched. For the player's hero, in matches and
in the walkable base.

## How it fits in

`astra-ref-ribbon-speed` has the chain, `hero-waist-sash` lays the cloth along it and keeps it off the legs. Both stay as they
are; `Sash.step`, `Tails.step` and `Tails.cloth` are wrapped and given back.

| File | |
| --- | --- |
| `rules.ts` | Every number, and the angle at which weight and air are even (pure) |
| `rope.ts` | The tail as weights on a string: gravity, air across and along it, swing (pure, fixed arrays) |
| `lie.ts` | Turns a tail that touches the body so that it lies flat (pure) |
| `register.ts` | The plugin: wrapping, giving back |
| `lab/check.cjs` | The built game: PASS / FAIL, strips and the page |

**Cost:** some 4 µs and under 50 bytes a frame on a computer; nothing more is drawn.

**Limits:** the sash knows the thighs, the shins and the seat, not the robe's own folds, so a corner can still touch the robe
for a moment when a leg swings through.

## Checks

```bash
npx vitest run tests/sash-weight.vitest.ts
npm run build && OUT=/tmp/sash node src/features/sash-weight/lab/check.cjs   # WHERE=city: the base; SIZE=390x844
```
