# A clear view of the deciding blow

When a round of a duel or a whole match was decided, the picture stayed full of buttons that did nothing any more: the beaten
opponent lay under them, a stray "Sound" button came up in the place of Pause, and on an upright phone "K.O. · You win the round"
stood in four lines over the fighters. Now all of that makes room, as it already did for the winner's pose at the end of a duel
(`hero-victory-emotes`). No button, nothing new on the page.

![Before (left of each pair) and now: a round's K.O. on its side and upright, and below it the last seconds of a siege](preview.jpg)

| When | What goes | For how long |
| --- | --- | --- |
| a duel's round is over ("K.O.", "Time", "Draw") | moves, stick, stamina, tips, orders | 2.5 s, until the next round is called |
| any match is over | the same, and the "Sound" button | 1.3 s, until the end card |

- **Stays:** health bars, clock, round marks, radar, Pause, the siege's own words.
- **The call** ("K.O. · You win the round") stands under the fighters in one line.
- **Out of sight, not gone.** Every button keeps working as before, so a thumb that waits on the stick for the next round walks as
  soon as it starts. (Between rounds the game holds both fighters still.)
- **Looks only.** How long it takes, who wins and what can be pressed are the game's own and are not touched.

## How

`DuelHud.say` is how the game calls a round. It is joined, and a class goes on `body` from the call that ends a round to the next
one. The end of a match is the game's own `data-state` on `body`. The rest is one style sheet: nothing runs per frame.

`rules.ts` which calls end a round, and the sheet (pure) · `register.ts` the plugin · `lab/check.cjs` the check in the built game

## Limits

- The Arena's two and three a side have a round call of their own: there only the end of the match counts.
- The raid on the walkable city has its own end card (`hero-victory-emotes` makes room for it).

## Checks

```bash
npx vitest run tests/deciding-blow-view.vitest.ts     # in `npm test`
npm run build && WHAT=duel node src/features/deciding-blow-view/lab/check.cjs   # WHAT=siege; OUT=<folder> for pictures. One at a time
```
