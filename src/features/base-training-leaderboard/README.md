# Personal bests (`base-training-leaderboard`)

A carved wooden plaque at the way into the walkable starter base's training yard, with the four records of this device's player.
A plugin (`AGENTS.md`). **No button, no CSS, nothing on any HUD**: one walks up and reads it.

![The plaque in a Flame base](preview.jpg)

| On the plaque | What counts |
| --- | --- |
| Fastest duel | A won 1v1 (Duel, Trial, Trial 2, or the Arena's 1v1 door): the seconds of all its rounds, without the pauses between them. The number of rounds stands beside it. Team fights and practice do not count |
| Ladder streak | Championship bouts won in a row at the Arena doors, a bout fought again included. A lost bout ends it, and so does one that is left or restarted. Other matches do not touch it, and it goes on after the page was closed |
| Longest defense | The most waves beaten in one raid on the walkable base ("Defend"); between equals, the longer stand. Written as each wave is beaten, so leaving the walls loses nothing |
| Fastest siege | A won Attack at the War Gate: outer siege and citadel together |

One set of records for the device, whichever faction is played; each line names the faction that did it. Defend at the War Gate has
no waves and is not counted, nor are Last Stand (its best is in the account) and Fortress Siege.

| File | What |
| --- | --- |
| `rules.ts` | pure: what is better, the words, what is stored |
| `watch.ts` | sees fights end, through the game's hooks alone |
| `place.ts` | pure: where the plaque stands |
| `carve.ts` | the face, painted into one canvas that is both its colour and its relief |
| `plaque.ts` | the two meshes in a base, and what is solid; loaded with the first base that is opened |
| `register.ts` | joins them; the team size and the bout come from `arena-team-modes` and `arena-tournament-ladder` |

**Save:** `eb_training_records_v1` = `{ version, duel, streak, defend, siege }`. A damaged record reads as not set and the others
stay. "New game" does not clear it. Without storage the records last until the page is closed.

**Where:** in the starter base only; not in the Giant City, not on the defended walls, not in somebody else's base.

**Cost:** two draw calls, under 4,000 triangles, no light. The face is painted when a base is built and when a record falls,
never in a frame. A frame takes no memory of its own; the duel's clock is asked four times a second. The motion graph is not
touched (the test measures it with this beside it: limit 6,000 bytes a tick). Not measured on a real phone.

## Checks

```bash
node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/base-training-leaderboard/base-training-leaderboard.test.ts   # in npm test, by tests/base-training-leaderboard.vitest.ts
npm run build
PART=yard OUT=<folder> node src/features/base-training-leaderboard/lab/check.cjs   # pictures; SIZE=390x844, EMPTY=1, TIME=night
PART=duel node src/features/base-training-leaderboard/lab/check.cjs                # also ladder, siege, raid
```
