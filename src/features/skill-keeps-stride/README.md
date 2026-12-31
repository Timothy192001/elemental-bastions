# Running through a skill

Throw a skill while you run at a foe and you run on under it. Before, the hero stopped running the moment it began: they sank into
a crouch and were dragged along in it, both boots on the floor, at up to 9 m/s.

![Flame sprinting and throwing a fireball, a picture every 1/20 s: before (top) and now](preview.jpg)

- **Who:** every fighter the motion library moves, in every match mode: you, and the foes too.
- **When:** a skill that leaves a fighter their walk, thrown while running or walking ahead.
- **Looks only.** Speed, reach, damage and timing are the game's. No button, nothing on the page, no light, no sound.
- **Not touched, to the last bone** (test): standing, walking, jogging, sprinting and its arm swing, sidesteps, a guard, punches, a
  skill from a stand, one thrown while circling or backing off, one that plants the feet, and the hero of the walkable base (1.60 m/s).
- **One exception in the built game:** out of a sprint, `claude-ref-sprint-cast-flow` lets the hero run out for a third of a second
  under a skill that plants the feet. That run-out is a run now too (Stone Wall: boots slide 123 -> 29%, hardest jolt 85 -> 32 cm).

| Built game, Duel | Boots slide, % of the way | Hips lower than in the run before it |
| --- | --- | --- |
| Flame, Fireball, out of a sprint | 73 -> 22 | 17 -> 3 cm |
| Tide, Water Jet, out of a sprint | 79 -> 13 | 16 -> 2 cm |
| Stone, Slab Shot, out of a sprint | 57 -> 15 | 16 -> 2 cm |
| Gale, Wind Blade, out of a sprint | 41 -> 15 | 13 -> 3 cm |
| The same four, out of a run | 84, 114, 108, 78 -> 46, 38, 37, 30 | 12, 15, 13, 11 -> 1, 1, 0, 0 cm |

(Both boots together, no more than 2.5 cm up and faster than 0.5 m/s. How the run slows under a skill is as before.)

## What was wrong

While a skill has the feet, `game.ts` (`tellWish`) tells the body that nobody pushes the stick, though the skill leaves the fighter
their walk and they go on at full speed. The motion graph takes that for a stick let go of: `moving` ends, the stop begins, and the
stance is what the legs get to walk in.

## How

`register.ts` wraps `MotionDrive.moves`, the last step before the graph is told the way they want to go. While `runsOn` (`rules.ts`,
pure) holds and no wish came, the way they really go is their wish. It holds from the first tick of a skill that leaves them the
legs, for somebody who runs ahead, and until they first turn aside, stand, leave the ground, or the skill takes the legs back.

It reads `own`, `show`, `input` and `place` of the drive; the test fails if they or `moves` are renamed. No more garbage a tick.

**To the side and backwards it stays out.** There the steps out of the stance slide less than a stride would, for a skill turns the
hips and the stride with them. `cast-on-the-move` (its own pull request) is about that; the two go together.

## Limits

- The chest of a skill still pulls the hips round a little, so the boots slide more than in a plain run (1% there).
- Tidal Rush throws the whole body forward by itself: that part still slides.
- In the test the hardest jolt of a boot in one frame grows out of a run for Tide (22 -> 38 cm) and Gale (29 -> 38), and out of
  Gale's fastest sprint (29 -> 45): boots that are carried forward again instead of dragged. In the built game it is 10 to 26 cm
  before and 14 to 26 now for the four skills above; the most it grew is 7 cm (Fireball out of a run, 17 -> 24).

## Checks

```bash
npx vitest run tests/skill-keeps-stride.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/skill-keeps-stride/lab/check.cjs   # OWN=water SIZE=390x844
```
