# siege-open-shade

Whoever defends a siege stands behind their own wall, on the side away from a low sun. That shade was all but black: as Flame half
of the picture was, and Stone's and Tide's was dark too. Now walls, soldiers and faces in it can be seen, and it is still shade.

- **Why it was black:** a siege is lit by a sunset. The features that lean its light give the sun more and the sky less, and what
  the ground throws back, which is half of what lights a wall or a face in the shade, came to a sixteenth of the sun for Flame.
- **What it does:** brings the light from the sky up to `SHADE.sky` and the light thrown back by the ground up to `SHADE.ground`.
  Whatever is brighter already stays as it is. What is added is a paler shade of the light's own colour, or Flame's red would be all there is.
- **When:** defending a siege, while the sun is up. Attackers stand in the sun, where it would only make white robes glare. As it sinks this fades with it, and at night it does nothing.
- **Not touched:** the sun, exposure, the sky, attacking, every other mode, and the walkable base with its raids (another scene).
- **Cost:** two colours a draw. No light, shader, texture or draw call.

| File | What |
| --- | --- |
| `rules.ts` | Pure: how much light, how much of it under which sun |
| `shade.ts` | Lays it on for one draw and takes it off again, outside the hooks of the features that come before it by name |
| `register.ts` | On for the defender of a siege, off elsewhere |
| `lab/check.cjs` | PASS / FAIL and pictures in the built game |

The sun is read before the other features' hooks run: `astra-sunlit-arena-rim` makes a sun of the strong moon it is handed.

Test: `tests/siege-open-shade.vitest.ts`.
