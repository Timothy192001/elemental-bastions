# One word at a time

PARRY, GUARD BREAK, FLOW: the words over a fighter's head all rise from the same point. The game says a parry in two (`PERFECT
DEFLECT` for the stamina it gives back, `PARRY` or `PERFECT PARRY` for the parry), in the same tick, so the two lay over each other and
neither could be read. Now one of them is said, and two different words stand under each other.

![A parry in the Duel, before (top) and now](preview.jpg)

- **One word for one moment.** Of a parry's two the better one stays: `PARRY` < `PERFECT DEFLECT` < `PERFECT PARRY`. The same word twice
  at once (`GUARD BREAK` has two places that say it) is one.
- **Two different words** (`FLOW` and then `PARRY`) stand under each other, the newer one below, all the way up.
- **None over the Duel's bars, name or clock,** and none half out of the picture. The word of a fighter who is out of the picture stays out of it.
- **Every mode** that has these words. No word is new, and no button. What a parry or a break does is not touched.

## How

`rules.ts` pure: which word gives way (`givesWay`), where each stands (`place`) · `register.ts` stands beside `show` and `update` of the
game's `ReactionWords` · `lab/check.cjs` the built game

- The game places a word in each picture; only one that has to stand elsewhere is written again. The page is asked for the foot of the
  bars once a word, never in every picture. While no word is there it looks at six places and is done.
- Features that listen to the words (sparks, sounds of a parry) still hear each of them: it is only what is seen that is one.
- It reads the words' private `slots`; the test fails if they change.

## Limits

- Damage numbers, "OPEN" over a broken guard and the round's call have places of their own and are not moved.
- The widths are reckoned from the number of letters, a little on the wide side.

## Checks

```bash
npx vitest run tests/one-word-at-a-time.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/one-word-at-a-time/lab/check.cjs   # SIZE=390x844, OWN=water, FOE=air
```
