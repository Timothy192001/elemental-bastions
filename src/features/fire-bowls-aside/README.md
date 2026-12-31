# Fire bowls make room for the duel

Twelve fire bowls stand a step outside the duel ring. With your back to the edge the camera stands among them: a bowl took up to a
third of the picture, stood in front of the hero, and its fire was so near that the glow bleached the rest. Now a bowl is left
out of the picture while it is in the way, and its fire with it.

![Sideways: before (top) and now. Upright: before (left) and now](preview.jpg)

- **Only bowls nearer to the camera than the hero** go: those close to the line between the two, and any within some five metres of
  the camera. Those behind the fight and across the ring burn on.
- **Softly:** a bowl fades by where the camera is, never from one frame to the next.
- **To look at only.** The ring, the camera and every blow are as before. No button, nothing on the page.
- Photo mode's own camera has every bowl.

## How

| File | What |
| --- | --- |
| `rules.ts` | Pure: how much of a bowl is left out for an eye and a hero (`aside`) |
| `cut.ts` | The same rule in the bowls' shader. It reads the game's own sight line (`SEE` in `src/game/see-through.ts`) |
| `register.ts` | The plugin: gives the bowls that shader as a duel is set up, and dims a bowl's fire by the same rule |

- The bowls and fires belong to `astra-combat-realism`. This reads its mesh `combat-braziers` and wraps `Effects.torch` and
  `Effects.draw`. If those change, `tests/fire-bowls-aside.vitest.ts` fails; in the game the bowls would be whole again.
- No new mesh, light or draw call, and no shader is made during a fight.

## Limits

- Duels only (1v1, 2v2, 3v3), which is where these bowls are. The braziers of the Trial are others.
- Fire that a move leaves on the ground is not touched.

## Checks

```bash
npx vitest run tests/fire-bowls-aside.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/fire-bowls-aside/lab/check.cjs
```
