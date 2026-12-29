# The light on who cannot be hit

For a moment after some things nothing can hit a fighter. The game showed it as arcade machines did: it switched the whole body off and
on, about four times a second, its shadow with it. The hero was missing from the picture for 0.12 s at a time. Now they stay, with a pale
light on their edges that comes up in 0.1 s and goes out over the last 0.4 s, just as they can be hit again.

![Back on the field in a siege, and let go after a fall in a duel: before (top) and now](preview.jpg)

| When | For how long |
| --- | --- |
| Back on the field after a fall, in every mode with a respawn (sieges too), and a hero revived in Last Stand | 1.8 s |
| A Duel lets go of a player who was held by blows for 0.9 s | 0.45 s |
| After the Harmony Storm's landing | 0.6 s |
| Rolling out of a broken guard, Shed Step (Combat Depth) | a moment |

In the built game, a still camera at 30 frames a second (`lab/check.cjs`), how often the hero went out of the picture or came back:

| | Before | Now |
| --- | --- | --- |
| Back on the field in a siege, 1.3 s of it | 10 | 0 |
| Let go after a fall in a duel, 1 s | 4 | 0 |

- **Looks only.** Who can be hit, and for how long, is the game's. No button, nothing on the page, no light, no shader, no draw call.
- **Everybody:** the player, foes and allies who are drawn as full fighters. Soldiers of the crowd never blinked.
- **Paused**, the old switching went on. The light goes by the game's own clock and stands still with it.
- The white flash of a hard blow is stronger and is still seen over it. Once a fight is decided the light is out.

## How

- `game.ts` `updateVisuals` writes a figure's `visible` once a picture: after it has set the body's edge light (`rimU`), before it lays the
  shadows under the boots. `register.ts` stands in the place of that one field and knows the fighter it belongs to: while `guard` runs it
  answers "seen", and sets the edge light if it is stronger than what is there.
- Somebody who is hidden for another reason (the Arena's teams send a fighter off the field) has fallen or has no `guard`, and stays hidden.
- `rules.ts` is pure: every number, and how the light follows what is left of the time.

## Limits

- A fighter without a captain's body (while it is still loading) stays drawn, but has no light.
- Being untouchable in a Dodge or while getting up has never been shown, and is not now.

## Checks

```bash
npx vitest run tests/untouchable-light.vitest.ts     # in `npm test`
npm run build && OUT=shots/untouchable node src/features/untouchable-light/lab/check.cjs   # WHERE=siege, EL, FOE, SIZE; ROOT and BEFORE=1 for an older build
```
