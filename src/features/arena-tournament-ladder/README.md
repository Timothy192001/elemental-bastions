# Arena Championship Ladder

**Championship** in the head of the base's Arena doors turns the doors into a ladder of twelve bouts and back. A plugin
(`AGENTS.md`); CSS prefix `eblt-`. Nothing on any HUD and nothing on the menu: the button lives and goes with the doors' screen.

| Tier | Skill | 1v1 | 2v2 | 3v3 | All three |
| --- | --- | --- | --- | --- | --- |
| Tide | Easy | bronze | silver | gold | Tide trophy |
| Stone | Medium | bronze | silver | gold | Stone trophy |
| Flame | Hard | bronze | silver | gold | Flame trophy |
| Gale | Master | bronze | silver | gold | Gale trophy |

- Each bout opens with the one before it. One that is won can be fought again. All twelve: Champion of the Arena.
- **Your own faction's tier** is held by a guest (Tide and Flame stand in for each other, and so do Stone and Gale): a duel tells
  its two sides apart by their element, so nobody can fight their own.
- The challengers speak in the ladder and, for 4.5 seconds, as the match begins. The end screen says what was won and what is next.
- A bout is an ordinary Arena match: the same rounds, pay, rematch and way home. A rematch or restart is the same bout.

| File | What |
| --- | --- |
| `rules.ts` | pure: bouts, locks, medals, challengers, words, the save's shape |
| `save.ts` | the save on this device |
| `board.ts` / `styles.ts` | the ladder in the doors' screen, its keys |
| `callout.ts` | the challenger's card at the start |
| `ladder.ts` | from a bout into its match, and the medal after it |

## How a bout gets its foe

The doors choose size and skill, and the base draws the foe at random as Enter is pressed (`stage2/in-game.ts`). There is no way to
name one, so `givenDraw` answers that one `Math.random` call, for the length of the press, with a number that draws the right
faction. Afterwards the ladder looks at the fight the base has queued: if it is any other, it wins no medal and the console says so.
Should the base ever take a foe, this is the one place to change.

**Save:** `eb_arena_ladder_v1` (`{ version, won }`; anything damaged is dropped). It is one ladder for the device, whatever faction is
played; "New game" and the save file (`src/leaderboard/save.ts`) do not know of it.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/arena-tournament-ladder/arena-tournament-ladder.test.ts   # in npm test, by tests/arena-tournament-ladder.vitest.ts
npm run build && PART=board SIZE=390x844 OUT=<folder> node src/features/arena-tournament-ladder/lab/check.cjs   # PART=1v1 | 2v2 | 3v3 for a bout
```
