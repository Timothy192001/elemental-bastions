# Hit in the middle of a run

A blow that stops you as you run is caught on your boots: the one that swings comes down ahead, the other behind, the hips give a
little, and you run on from there. Before, the body fell onto its haunches between one step and the next.

![Flame, stopped out of a sprint: before (top) and now](preview.jpg)

- **Who:** you, your opponent and every other full fighter, in every match mode. Not crowd soldiers, who have their own animations, nor
  fighters so far off that they are drawn as small as the crowd (`animator.lite`).
- **When:** a blow lands that holds somebody (`stunned`) who was going 3 m/s or faster: any unguarded one of Stone's, and a stagger by
  anybody. Stone runs on through light blows. In a Duel nothing holds *you* again for a moment after you were held, so most blows you take
  on the run do not stop you, and look as they did; your opponent has no such moment.
- **Shoved back** by a hard one, they step after it.
- **Looks only.** How long a blow holds, how far it shoves, damage and speed are the game's. No button, nothing on the page.
- **Not touched, to the last bone:** a run without a blow, a blow at a walk or standing, the hero of the walkable base, and everything
  from 0.2 s after they are let go. A blow that throws them off their feet, and a knockdown, stay what they were.

| Built game, a Duel, six moments of the stride each | before | now |
| --- | --- | --- |
| Flame, out of a sprint: lowest the hips come (85 cm in the run itself) | 57 to 62 cm | 82 to 84 cm |
| Tide | 55 to 59 cm | 77 to 79 cm |
| Flame, out of a jog | 69 to 75 cm | 83 to 89 cm |
| Flame, hardest jolt of a boot in one frame, sprint / jog | 45 / 44 cm | 23 / 15 cm |
| Flame, both boots together along the ground, sprint / jog (mean) | 32 / 20 cm | 32 / 14 cm |

Out of a sprint the boots still skid as far as they did. Stone, staggered and shoved back at 6 m/s, drags them a little further than
before (from about 20 to 30 cm), on hips that stay up and with half the jolt.

## What was wrong

Three things each lower a struck body a little: the clip's crouch, the reaction's own drop (`src/combat/hit-reactions`) and `groundBoots`,
which pulls a body whose boots are in the air down onto them. On the run all three come at once, while the legs swap clips.

## How

- `rules.ts` (pure): how a boot comes down, how high and how far a step goes, how far the hips give.
- `catch.ts`: remembers hips and boots while somebody runs. From the blow on it lays hips and legs anew, after everything else has:
  hips on a spring from where they were, boots onto the ground and held there, thigh and shin for them. Chest, arms and head stay the
  clip's and the reaction's. 0.18 s after they are let go the legs are the library's again.
- `register.ts`: after `CaptainAnimator.groundBoots`, joined at the first mode so that it comes after the other features.

## Checks

```bash
npx vitest run tests/hit-mid-run.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/hit-mid-run/lab/check.cjs   # EL=water; EL=earth FOE=water HIT=30,8
```
