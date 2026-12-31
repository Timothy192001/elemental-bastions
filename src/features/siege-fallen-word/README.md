# A fallen hero is told so, and when they are back

When your hero fell in a base siege (Attack or Defend) on a phone, nothing said so. They lay there for 4.2 seconds, every button
stayed lit and did nothing, and then the camera was suddenly at the camp or behind the gate. The game does have a line for it, but
`#hint` is hidden on phones (`src/style.css`).

![Before and now: down, on a phone held sideways and upright](preview.jpg)

- **The line:** "You are down. Your squads fight on", with the seconds left and a ring that runs out. Then "Back in the fight", for
  1.6 seconds. It takes no taps, and there is no new button.
- **The seconds are the game's own:** they go by the match's clock (`SiegeMatch.t`) and the mode's `respawnDelay`, so a pause or a
  slow second is counted as the game counts it.
- **The fight's buttons go dim** while they do nothing. The stick and Orders stay lit: a thumb held on the stick walks on as the
  hero gets up, and squads take orders all the while (all but Rally, which needs a hero to go to).
- **Orders is free again:** on a phone the list of who fell lay on that button, and all it ever said in a siege was "You". It is
  hidden there.
- **Who:** base sieges only. Bastion Siege, Conquest and Combat Depth hide the same `#hint` on phones and are as they were.
- **Looks only.** How long a hero lies there and where they come back are not touched.

| File | |
| --- | --- |
| `rules.ts` | down, back, and what is left (pure) |
| `line.ts` | the line; it writes to the page only when something has changed |
| `styles.ts` | `ebyf-`: its place at each size, and the dim buttons |
| `register.ts` | asks the match each frame |
| `lab/check.cjs` | the built game: the seconds against the real return, both phone sizes, pictures |

Tests: `tests/siege-fallen-word.vitest.ts`. In the built game: `npm run build && node src/features/siege-fallen-word/lab/check.cjs`
(`SIDE=defender`, `OUT=<folder>` for pictures).
