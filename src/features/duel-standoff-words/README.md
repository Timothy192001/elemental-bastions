# The standoff in words

A duel's round opens with a standoff: hold Punch, let go when the foe's foot slides. Whoever lets go too soon loses a fifth of
their health and is stunned for 0.8 s. The hint for it and "Hajime!" came in the same moment and in the same place, on a phone
held sideways one over the other, with the start card over both. So the one thing to be read was a big "go!", the natural
answer to it is a tap on Punch, and a tap is letting go too soon.

![Before (above, and left of the two upright ones) and now](preview.jpg)

| | |
| --- | --- |
| **One voice at a time** | the hint first; "Hajime!" waits, and is still said to whoever walks out of the standoff at once. "K.O." and every other call go before the standoff's words |
| **On a plate** | under the clock (sideways), beside the radar (upright), left of the moves (very low screens); the start card is out of sight for as long |
| **What to do now** | "Standoff: hold Punch", and once it is held "Steady…", without "Move to skip", for then there is no skipping any more |
| **Punch is lit** | the button that was always there has a gold ring and breathes; steady once it is held, and with Reduce Motion |
| **Why it was lost** | "Too soon: Hold Punch until their foot slides", "Fooled: A feint", "Too late" |

- **Words and looks only.** When the blow comes, how long there is to let go, what it costs: all the game's own (`src/game/standoff.ts`).
- Duel, Trial, and the Challenge in Combat Depth. Trial 2 has no standoff.
- No button is added.

## Files

`rules.ts` pure: who speaks and what is said · `line.ts` the page: listens to the game's two lines and shows one · `styles.ts`
CSS (`ebdu-`) · `register.ts` the plugin: `Input.sample` tells it whether Punch is down, whatever it is pressed with.

It hears of a change before the picture is painted (`MutationObserver`), so the two never flash over each other. A frame costs a few
comparisons. Without this feature the game's own line and call are as they were.

## Checks

```bash
npx vitest run tests/duel-standoff-words.vitest.ts   # in `npm test`; fails if the game gives its standoff a title this does not know
npm run build && OUT=<folder> node src/features/duel-standoff-words/lab/check.cjs   # five phone sizes in one page; SIDE, MODE=trial
```
