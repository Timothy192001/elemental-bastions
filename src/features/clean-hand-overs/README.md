# Clean hand-overs

When one blow or skill gives way to the next, or to the stance, a boot that is off the ground goes on from where it is. It used to
be in the new move's place within a single frame, up to 1.2 m away.

![Frame by frame, before (top) and now: Gale's first blow into the second](preview.jpg)

- **Who:** every full fighter (you, a duel's opponent), in every match mode. Not crowd soldiers, who have animations of their own.
- **Looks only.** Reach, damage, timing and speed are the game's. The boot that kicks is where it was as the blow lands (3 cm), the
  hands to 4 cm. No buttons, nothing on the page.
- **Not touched, to the last bone:** standing, a guard held up, walking, jogging, sprinting, the hero of the walkable base.

| The hardest jolt of a boot at a change, 60 frames a second (cm; test, chains of five cut at 60, 80 and 100%) | before | now |
| --- | --- | --- |
| Flame | 121 | 25 |
| Tide | 103 | 26 |
| Stone | 65 | 21 |
| Gale | 118 | 29 |

("Jolt": how far a boot is from where its own way of the last two frames would have it. A kick has some of that by itself.)

## What was wrong

A clip that is played planted tells the legs where it has its feet (`Legs`, `src/game/motion-legs.ts`), and a foot in the air is
shown there plus what is left of its way. That remainder was measured anew when the kind of footing changed (a stride into a
blow), but not when one planted clip came after another. The body flowed from clip to clip; its boots did not.

## How

- `rules.ts` (pure): is this another clip, or the same one begun anew or cut, and has it the feet elsewhere?
- `register.ts`: listens to which clip has the feet (`aimAt` of the graph). At a change it has `Legs` do what it does out of a stride:
  measure both feet from their new places, with the speed they have, and let them flow there. A foot that stands stays standing.

It reads `aimAt`, and `home`, `fresh` and `feet` of `Legs`, which are private; the test fails if they are renamed.

## Checks

```bash
npx vitest run tests/clean-hand-overs.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/clean-hand-overs/lab/check.cjs   # OWN=fire FOE=earth SIZE=390x844
```
