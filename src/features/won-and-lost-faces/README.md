# The faces of a decided fight

When a fight is over the camera comes round to look at your fighter, and the face did not know it.

![Before (top) and now: Tide, beaten, spent and then gathered; Flame, who has won](preview.jpg)

| | Before | Now |
| --- | --- | --- |
| **Whoever lost** gets up onto one knee, catches their breath, straightens up and lifts their head | all of it with their eyes shut and a blank face, as if asleep | the eyes open as the hand pushes off the ground; brows drawn, the mouth goes with the heaving breath; then the lips close and a grave, steady look stays |
| **Whoever won** salutes | the set face of the fight, then a blank one | the same set face through the flourish, and a slight smile, one corner of the mouth first, as the salute comes to rest |

- **Who:** both fighters of a Duel, Trial or Trial 2, and the hero of a raid on the city that is lost. (One that is held had its smile.)
- **Looks only.** Pose, camera, timing and rules are untouched. Nothing on the page, no buttons.
- **Reduce Motion** and **Low** graphics keep the mouth still, as they do for every other breath. The eyes open all the same.

## Why it was so

- `FaceClock` shuts the eyes of whoever is not `alive`, and a beaten fighter stays that way while `hero-victory-emotes` gets them up.
- The smile waited for the short stance of a round's winner (`flairInfo().me`), which `hero-victory-emotes` calls off to make room
  for its salute.

## How

`register.ts` knows from `Act.lay` which body is in which figure and how far it is. While that figure is on, `HeroFace.update` is told

- of a beaten fighter: awake, nobody near, nothing to do. It is an object that reads through to the real state, which is never written to;
- of a winner, for the last 0.9 s of the salute and after: won.

So blinks, gaze and the skin's folds are the face's own. `rules.ts` holds the strain laid on top, by the second of the figure;
the mouth goes with the figure's own breath. When the next fight begins the figure is gone, and all of this with it.

## Checks

```bash
npx vitest run tests/won-and-lost-faces.vitest.ts
npm run build && EL=water END=lose OUT=shots node src/features/won-and-lost-faces/lab/check.cjs
```
