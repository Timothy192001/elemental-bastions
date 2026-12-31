# The winner smiles

When a duel is over the camera comes round to look at the winner's salute. Their face stayed as set as in the fight, or went blank.
Now they smile, slightly and one corner of the mouth first, as the salute comes to rest.

![Flame, who has won, as the salute comes to rest: before (left) and now](preview.jpg)

- **Who:** whoever wins a Duel, Trial or Trial 2, you or your opponent. (A raid that is held had its smile.)
- **Looks only.** Pose, camera, timing and rules are untouched. Nothing on the page, no buttons.
- **Why it was so:** the smile waited for the short stance of a round's winner (`flairInfo().me`), which `hero-victory-emotes`
  calls off to make room for its salute.
- **How:** `Act.lay` tells which body is in which salute and how far it is. For its last 0.9 s and after, `HeroFace.update` is told
  "won"; the smile, its way in and the blinks are the face's own. When the next fight begins the salute is gone, and this with it.

The face of whoever lost is not touched here.

```bash
npx vitest run tests/winner-smile.vitest.ts
npm run build && EL=fire END=win OUT=shots node src/features/winner-smile/lab/check.cjs
```
