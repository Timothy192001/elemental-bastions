# Ranks that make way

When you attack a base at the War Gate your hero begins among some forty of their own soldiers in the same colours: the
nearest stood 0.9 m off, six more in the way you look, and nobody could tell which one was the hero. Now the ranks open. No
button, nothing on the page.

![Before (left) and now: waiting, looking aside, sprinting off](preview.jpg)

| Own soldiers, built game, Flame at 844x390 (`lab/check.cjs`) | Before | Now |
| --- | --- | --- |
| in the way the player looks (7 m long, 2.8 m wide), while the hero waits | 4.6 | 0.1 |
| after a look to the side | 6.0 | 0.0 |
| as the hero sprints off through the ranks | 4.0 | 0.3 |
| nearest anybody comes to a hero who stands | 0.92 m | 1.14 m |

- **The lane** lies the way the player looks: 1.6 to 1.75 m to either side, 10 m ahead, 6.5 m back toward the camera. It lies
  still for a glance and comes round once the player keeps looking.
- **Soldiers walk** out of it and back, each to the side they stand on, never into a rock, a tent or a row of stakes. Whoever has
  to cross goes round the hero.
- **Before the enemy the ranks close up:** the lane ends 3.5 m short of the nearest foe, and is gone at 5 m.
- **Looks only.** The siege's rules never see it: a test plays 55 s with and without it, and every soldier's place, health and
  turn is the same number.

## How

Everybody of one's own is drawn by `Stage3.figure`, from a list of places. `register.ts` moves those places after the siege's
step and puts them back before the next one:

- **The squads:** `match.figures()` writes its list anew each time it is asked; the lane is added to that list, except while the
  siege takes its step.
- **The grand army and the large army:** their figures are moved after the step and restored before the next. The grand army draws
  what its men carry at the end of its own step (`afterStep`); that is held back until they have been moved.
- **The field's own ranks** (`resolve-conflicts-681-685`) are placed anew for each picture and are moved as they are drawn.

`rules.ts` is pure: every number, how wide the lane is where, one soldier's steps. Crews at rams and wagons, champions and the
enemy are left alone.

## Limits

- Only the player's own Attack at the War Gate, outside the walls.
- As the siege begins some of a squad cross the lane on the way to their places.
- A hero who sprints runs past soldiers more closely (0.9 m).
- It costs about 1.1 KB of garbage a tick (measured in Vitest), no mesh, light, shader or draw call.

## Checks

```bash
npx vitest run tests/siege-parting-ranks.vitest.ts     # in `npm test`
npm run build && node src/features/siege-parting-ranks/lab/check.cjs   # OWN, FOE, SIZE=390x844, OUT=<folder>; ROOT and BEFORE=1 for an older build
```
