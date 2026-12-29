# Siege words that can be read

Attack and Defend at the War Gate. The announcer says what to do next ("Stone cracks walls, not the gate: send them left or
right."), but its thin gold letters stood straight on the sky, and the clock ran over the edge of its card.

![Before and now](preview.jpg)

| Measured on the same still frames, built game | Before | Now |
| --- | --- | --- |
| Announcer against what is behind it, worst tenth of the pixels: Stone's base, 844x390 | 1.2 to 1 | 9.9 to 1 |
| Tide's base, 667x375 | 1.4 to 1 | 9.7 to 1 |
| Tide's base from inside, 390x844 | 1.9 to 1 | 10.9 to 1 |
| Clock past its row in the card, longest title ("Take the Citadel") | 19 px | 0 |

(WCAG asks for 4.5 to 1.)

- **A plate a line**, as long as its words, like a film's subtitles: a box round the whole line would cover much more.
- **The status card is as wide as its longest row**, 112 to 135 px on a phone. It keeps its right edge and grows into the free side.
- Looks only: no element, no button, the same words for the same time. Other modes' announcer is as it was.
- Upright with the Orders tray open a caption is still cut off by the tray, as before; `siege-compact-orders` (#513) hides it.

Files: `styles.ts` (`WORDS`: every number), `register.ts` (one `<style>`, nothing in a frame).

Tests: `tests/siege-clear-words.vitest.ts`. In the built game, the styles off and on in the same frame:

```bash
npm run build && node src/features/siege-clear-words/lab/check.cjs   # SIZE=390x844 SIDE=defender EL=tide FOE=gale OUT=<folder>
```
