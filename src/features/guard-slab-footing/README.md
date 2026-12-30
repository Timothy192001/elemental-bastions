# Stone's guard stands in the ground

Raise your guard as Stone and three slabs burst out of the ground. They were boulders: each closed to a point just above the paving,
so the whole wall seemed to hover on its tips. Now every slab goes straight on down into the ground, and the ground is broken open
round its foot.

![Before and now: from the side and the front (each before, then now), and from the player's camera (before above now)](preview.jpg)

| A slab in a duel (`lab/check.cjs`) | before | now |
| --- | --- | --- |
| width where it meets the ground | 3-10 cm | 103-104 cm |
| width at its waist | 101-106 cm | 104-106 cm |

- **Whose:** everybody who guards with Stone, in every mode that uses the game's own guard walls.
- **Looks only.** What a guard stops, and the height of the slabs, are as they were. No button, nothing on the page.
- **In the air** nothing is broken open.

| File | |
| --- | --- |
| `shape.ts` | the two shapes and their numbers, built once behind the loading screen |
| `register.ts` | gives the slabs their foot, and lays the broken ground under each slab after `guard-wall.ts` has placed it |
| `lab/check.cjs` | PASS / FAIL and pictures in the built game |

- The upper half of the slab is the same to the last corner, so whoever reads its top (or lowers a slab) still can.
- Where the ground opens is read from where each slab *is*, not worked out again, so it follows a slab that another feature has moved.
- One draw call more while somebody guards with Stone, in the slabs' own material: no new shader. At most 18 pieces of 720 triangles.
- The height of the ground is asked for only where a slab has moved: about 100 bytes a tick with six such guards up, none without.
- It reads a private part of `src/game/guard-wall.ts` (`rocks`). If that is renamed, `tests/guard-slab-footing.vitest.ts` fails.
