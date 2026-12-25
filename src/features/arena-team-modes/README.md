# Arena team modes

A 1v1, 2v2 or 3v3 choice at every way into the arena, and real team fights behind it.

- **Duel** in the main menu: Start in the match setup asks for the size (tap, 1 / 2 / 3, arrows and Enter, Escape goes back). The Dojo starts as before.
- **The base's Arena doors** (from the walkable city or the base screen): the 2v2 and 3v3 doors, which said "not open yet", open. They pay what the doors promise (`arena-gate.ts`, `ARENA_MODES`).

1v1 is the Duel, untouched. In a team fight you and your allies are of your element, the rivals all of the opponent's. It is one round of three minutes: a side is beaten when all of it is down, so your allies fight on when you fall. When time runs out the side with more health left wins. Instant Rematch and Restart keep the size; a duel from the main menu asks again.

## How it works

| File | What |
| --- | --- |
| `rules.ts` | Pure: sizes, marks, damage and health, distance, the clock, who has won, words. Every number is here. |
| `doors.ts` / `picker.ts` | The two ways in, and the question. |
| `roster.ts` | Makes the fighters, through the game's own hooks. |
| `fight.ts` | One team fight from its first frame to its end screen. |
| `hud.ts` / `styles.ts` | The bars, put into the duel's own bar at the top. CSS prefix `ebtm-`. |
| `signs.ts` | A ring under everybody (whole: yours, broken: theirs) and a mark over allies. Three draw calls, no lights. |

`game.ts` is not touched. When a duel has just been set up, behind the loading screen, `makeTeams` calls a practice dummy (with one about, a duel has no rounds and no clock of its own), calls the fighters with `labRival`, takes the dummy and the duel's one foe off the field, and grades the rest as captains, so they have everything the game's captains have: chains, heavies, guards and parries, dodges, element moves, Surge. The live fighters come from the move kit's host (`watchKit`), because the hooks only give copies.

For the length of the fight a few shared tables hold other numbers and are put back after it (`lace`): `BRAIN` (they see the whole ring, go for the nearest standing foe, and not all for one), and Medium's bot skill (a captain who is not a rival always plays at Medium, so it holds the difficulty that was picked). On top of that they step back out of reach between exchanges, rest a moment longer, and are brought back from the ring's edge.

## Limits

- All of a side share one element: the duel tells sides apart by element.
- Molten Floor and High Wind (`duel-arena-modifiers`) act on the player and the duel's one foe, so in a team fight only on the player.
- Trial, Trial 2 and Online 1v1 stay fights of two.

## Checks

```
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/arena-team-modes/arena-team-modes.test.ts
PART=setup|base|fight|ends N=2|3 SIZE=390x844 node src/features/arena-team-modes/lab/check.cjs   # with a fresh npm run dev
```
