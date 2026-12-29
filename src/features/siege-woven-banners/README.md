# Woven siege banners

The banners of a base siege (War Gate, Attack and Defend) were flat boards with a glowing white square. Now they are woven
cloth with the faction's emblem, braid and fringe, and they move in the wind. No button, nothing on the page; the siege's
rules are not touched.

| Where | Whose | What |
| --- | --- | --- |
| Front wall, four | the base's | wall hangings, set in the middle of the bare stone between the towers |
| Under the beam over the gate, two | the base's | small banners; they go wherever the gantry of `ov83-gatehouse-portcullis` goes |
| The camp's seven poles | the attackers' | swallow-tailed pennants on a staff |

A wall hanging tells how its wall is doing: with every bit of strength the wall loses, more of the cloth is sooted and eaten
away from the hem up; while the wall burns, the torn edge glows. When the wall falls the banner comes down with it, lies before
the gap for some seconds and is gone.

## How it works

- The cloth is that of the walkable city: `weave.ts`, `cloth.ts` and `sway.ts` of `city-banner-cloth-sway` are used as they are.
  `loom.ts` adds the wear to its material.
- `register.ts` lays itself over `Stage3`'s `init`, `draw` and `dispose` and gives them back. It reads private fields: `h`,
  `world.root` and `world.flags`. If they change, the test fails; in the game the siege keeps its boards and the console says so.
- The boards of the camp and the gate are part of larger meshes. `planks.ts` finds them by their size and leaves them out.
- Both armies' cloth is painted in one go behind the loading screen, and kept for a rematch until another mode begins.

## What it costs

One program, made behind the loading screen; no light. Four draw calls on the wall as before, one for the camp, one for the
gate. Three textures of 512 px a faction (1024 on High). About 35 bytes of garbage a frame.

## Limits

- The cloth casts no shadow into the shadow map: a banner falling into its reach mid-fight would need a program of its own.
- A change to Reduce Motion (which slows the wind) counts from the next siege on.
- From inside the walls only the gate's two are seen, from behind.

`rules.ts` pure: places, wear, fall · `planks.ts` · `loom.ts` · `register.ts` · `lab/check.cjs` the built game · test:
`tests/siege-woven-banners.vitest.ts` (runs in `npm run test:features`)
