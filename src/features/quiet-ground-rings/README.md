# Quiet ground rings

The ring under a fighter and the circles of the healing tents lie on the ground as light and a thin line. Before, both were
flat bands of one colour that no light and no shadow reached: at dusk a tent's circle flooded half the picture with neon
green, and the hero stood on a plastic hoop in every battle. Looks only; nothing on the page, no rule changed.

![Before (left) and now](preview.jpg)

| | |
| --- | --- |
| **The hero's ring** | three thin brush strokes in the element's colour, as large as before, with a dark edge so that it reads on pale stone; it stays on the ground when the hero jumps |
| **A tent's circle** | a line of small sprigs, the sign that hangs over the tent, where its reach ends; brighter while somebody recovers, as before; gone 70 m from the camera |

## How

The rings are `samurai.ts`'s and `siege-medic-tents`'. Their meshes, names and materials stay (other features know the player by
the ring, the tents brighten theirs by `opacity`); `signs.ts` only gives the materials another last step and another blend:
`colour + ground * alpha`, where an alpha above 1 lightens. So stones, grass and shade stay in view under the sign. That needs
the half-float picture a match is painted in; a plain 8-bit canvas shows the line without the light.

Two shaders in all, both made behind the loading screen. A frame costs some 75 bytes; the scene's list is looked through
four times a second for the fighters of a new match.

- `signs.ts`: both looks, every number. `register.ts`: finds the rings, hands them back.
- `tests/quiet-ground-rings.vitest.ts`.
- `lab/check.cjs`: the built game (`npm run build` first): `SIDE=attacker|defender OWN=gale FOE=flame SIZE=844x390 OUT=<folder>`.
