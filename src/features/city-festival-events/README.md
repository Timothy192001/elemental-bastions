# City festival

After a defense that was held, the walkable city celebrates: lanterns and pennants on cords over the plaza, lanterns let go into
the sky, confetti with each faction's own flakes (Flame embers, Tide drops, Stone leaves, Gale petals), townsfolk who cheer, wave, clap
and jump, and a victory chest in the middle of the plaza.

## What the player gets

- **When**: "Defend" in the city held to the end, or the base's own siege won as the defender. Not practice, not a match from the menu.
- **How long**: `FEST.lasts` 240 s of walking about (only while the city is on the screen), remembered between visits. Losing a raid ends it.
- **The chest**: walk up, press the prompt (or E). It holds what a held base siege of that level pays (`siegePayout`), half of it
  after a siege, which has paid already, and half again from the second win of a day on. It pays into the base's vault, once; what
  the vault has no room for waits in it, and so does a chest nobody has opened.
- Over the ramparts, once the raid is held, confetti and sky lanterns fly already.
- Reduce motion: a third of the confetti, slower, nobody jumps. The settings' particle share counts for the confetti.

## How it is made

| File | |
| --- | --- |
| `register.ts` | the plugin; meets the city and its walker where they take their steps, and puts everything back on unmounting |
| `watch.ts` | which defenses count (pure) |
| `rules.ts` | the book: seconds left and chest per faction (pure; storage `elemental-bases-festival-v1`) |
| `site.ts` | where everything stands: out of the avenue, the townsfolk's ways, prompts and whatever is built there (pure) |
| `fair.ts` | runs it in the city on the screen; `foothold.ts`: solid, and with a prompt |
| `festival.ts` | the picture: `crowd.ts` + `cheer.ts`, `lanterns.ts`, `confetti.ts`, `chest.ts`; numbers and colours in `looks.ts` |
| `notice.ts` | the one line (`ebfx-`), put where it covers nothing |

Nothing is drawn or made until there is something to celebrate. Shaders are compiled beside the running picture before the first
frame that shows them. No lights are added. On a phone it is about 8 draw calls and 65,000 triangles.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-festival-events/city-festival-events.test.ts
```

With `npm run dev` running (`NODE_PATH=$(npm root -g)` if Playwright is a global package):

```bash
FACTION=flame SIZE=844x390 OUT=/tmp/festival LOOK=1 node src/features/city-festival-events/lab/check.cjs
```

## Limits

- Not a sound: the city's own audio cannot be reached from a plugin.
- `crowd.ts` replaces the mind of `living-citizens`, and `foothold.ts` reads the walker's private lists. The test fails if either changes.
- Only your own city celebrates: somebody who visits it sees nothing of it.
