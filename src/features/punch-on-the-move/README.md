# Punches are walked through

A punch thrown while walking, jogging or circling a foe is stepped through: the boots go on under it as if nobody had punched.
Before, both skated along the floor until the blow was over.

![Flame circling and punching, a picture every 1/20 s: before (top) and now](preview.jpg)

- **Who:** every fighter the motion library moves, in every match mode: you, and the foes too. They walk at 42% of their pace while
  they strike, right where it was worst.
- **Looks only.** Speed, reach, damage and timing are the game's. The fist is within 4 cm as far out as the blow lands. No button,
  nothing on the page, no light, no sound.
- **Not touched, to the last bone:** standing, walking, jogging, sprinting, sidesteps, a guard, the hero of the walkable base, a punch
  from a stand, one that throws them at a foe (`strike-step-in`), kicks (`running-kicks`), Stone's two fists into the ground.

| How much of the way the boots slide, in % (test, 60 frames a second) | before | now | walking, no punch |
| --- | --- | --- | --- |
| Sideways at 1.9 m/s (a foe's pace): Flame, Tide, Stone, Gale | 181, 211, 214, 180 | 61, 58, 72, 63 | 55, 53, 65, 60 |
| Sideways at 3.8 m/s (yours) | 126, 133, 121, 135 | 40, 44, 31, 31 | 43, 49, 30, 38 |
| Ahead at 1.1 m/s | 210, 163, 158, 198 | 24, 22, 13, 23 | 21, 20, 16, 19 |
| Back at 1.9 m/s | 60, 76, 88, 103 | 26, 18, 13, 30 | 23, 21, 15, 27 |

(No more than 2.5 cm up and faster than 0.5 m/s, both boots together: 200 is both all the way. A boot that rolls off the floor counts
too, which is why a walk is not 0.) The hardest jolt of a boot went from 28-73 cm in a frame to 10-13.

## What was wrong

Three things, one on top of the other (`src/game/motion-graph.ts`, `motion-drive.ts`):

1. **The hips went after the fists.** A punch turns the chest further than the waist gives, and `turnHips` takes the hips along: 50
   degrees one way and back in 0.2 s. The stride is laid out by the hips, so it swung round with them and tore the boots off their spots.
2. **Half a stride and half a stance** between 0.9 and 2.2 m/s (`DRIVE.legs`), and again below 1.3 (`GRAPH.carried`): a mix stands on
   neither boot.
3. **`duel-sidestep-footwork` stopped lifting the boots,** for the graph calls a stride under a blow by another name.

## How

- `rules.ts` (pure): which blow is thrown on the move (0.6 m/s or more for 0.2 s before it, with the arms, not thrown at anybody), and
  how far the pelvis turns.
- `register.ts`: such a blow has none of the legs until it is over. The hips the legs hang on keep to the way they go; the pelvis turns
  on them after the chest, up to 34 degrees, by the law the hips had. The footwork is told that this is a stride.

It reads `moves`, `own`, `show`, `legs` and `speed` of the drive and wraps `legsShare`, `turnHips`, `standPose` and `swivel` of the
graph, which are private, and `Footwork.apply` of `duel-sidestep-footwork`. The test fails if they are renamed. No more garbage a tick
than without it.

## Limits

- Skills thrown on the move are not touched: how much of the legs they leave is told by the moves themselves.
- Sideways at a creep (1.1 m/s) a walk itself slides for most of the way, and so does a punch in it.

## Checks

```bash
npx vitest run tests/punch-on-the-move.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/punch-on-the-move/lab/check.cjs   # OWN=air WAY=back SIZE=390x844
```
