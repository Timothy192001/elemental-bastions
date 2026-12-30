# Driven back in steps

A hard blow drives a fighter up to 4 or 5 m back. Both boots used to be dragged along the floor the whole way, under a body that
stood. Now they catch themselves: a boot comes off the floor, reaches back past the hips, is planted and stays, and the other follows,
shorter and slower as they come to a stop in their stance.

![A hard blow, before (top) and now](preview.jpg)

| Both boots together, dragged along the floor (built game, a Duel) | before | now |
| --- | --- | --- |
| Flame, a solid blow (driven 1.8 m) | 125 cm | 2 cm |
| Flame, a hard blow (4.1 m) | 484 cm | 7 cm |
| Flame, a hard blow with the guard up (5.1 m) | 554 cm | 19 cm |
| Flame, a hard blow as the first of a match (4.2 m) | 545 cm | 49 cm |
| Stone, a solid blow (2.2 m) | 105 cm | 6 cm |
| Stone, a hard blow that staggers (3.4 m) | 150-244 cm | 52-117 cm |

- **Who:** every full fighter (`MotionDrive`), you and your foes, in every match mode. Crowd soldiers have clips of their own.
- **Looks only.** How far and how fast a blow drives them, damage and stagger are the game's. No button, nothing on the page.
- **Gives way at once** to a walk, a jump, a dodge, a blow, a move, a knockdown.
- **Not touched, to the last bone** (the test compares): standing, a light tap, running, a blow taken on the run, and the stagger that
  throws a fighter over backwards.
- **What is left:** struck, a fighter gives up a wider stance that is laid over the legs (about 25 cm, over 8 frames), which is all
  that remains of a jab's slide; a stagger begins with a clip of its own.

## How

| File | |
| --- | --- |
| `rules.ts` | pure: every number, how long and high a step is, where it lands |
| `steps.ts` | the two boots of one body, in place of `Legs.hold` while it lasts |
| `register.ts` | when it begins and ends |
| `lab/check.cjs` | the drawn boots in the built game, film strips and the page |

- **When.** Light blows are kept from a body's own hit counter (`src/combat/hit-reactions`), so it goes by `hurt`, blows on the guard, or a
  sudden shove, and by `CaptainState.speed`, the fighter's own pace without the shove. Nobody tells a duellist's body where they
  want to go, so the library took being driven for a walk; while this is on it is told they stand.
- **Where to.** A shove dies away at 3.2 a second, so where the body will be when the boot lands is known; it lands there, and a
  little further, to brake.
- **Both boots in the air** (the first moment of a hard blow): `CaptainAnimator.groundBoots` would draw the body down until one
  touches, so it is shown the floor that much higher, as `duel-sidestep-footwork` does.

It reads and sets things that are private to `Legs` and the motion graph (`act`, `actKind`); the test fails if they are renamed.

## Checks

```bash
npx vitest run tests/driven-back.vitest.ts   # in `npm test`
npm run build && node src/features/driven-back/lab/check.cjs   # OWN=earth FOE=air SIZE=390x844 OUT=<folder> ONLY='a hard blow'
```
