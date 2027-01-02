# Squad standards

Every squad in a siege has a leader with a pennant on their back. It was a flat, glowing board on a red or green tube. Now it is
an embroidered standard: dyed cloth with a braided edge on a wooden pole with a gilt spearhead. No button, nothing on the page.

![Before (left) and now](preview.jpg)

- **Where:** Attack and Defend at the War Gate, and the raid on the walkable base; both sides.
- **It says the same as before.** Each faction keeps its cut, and the sign still shows the squad's formation: three shields
  (shield wall), a double chevron (wedge), three men apart (skirmish line). Before the first order, where the old cloth was
  empty, it bears the faction's emblem.
- **It flies as cloth does:** with the world's wind while its bearer stands, streaming behind when they run, coming round when
  they turn, and hanging lower the less air there is.
- **Looks only.** Who carries one, where, and which sign it shows are `squad-formations`' and are only read.

## How

`rules.ts` pure: which way each cloth flies (the wind less the bearer's own way, eased) · `paint.ts` pure: one 1024 x 512 picture,
a row a faction and a column a sign, in the city's own dyes and emblems · `standard.ts` pole, cloth and the shader that bends it ·
`register.ts` the plugin · `lab/check.cjs` the built game · test: `tests/siege-squad-standards.vitest.ts`

The plugin lays itself over `Pennants`' `end` and `dispose` and `Stage3`'s `init`, and gives them back. The pennants' own mesh
stays and only gets another shape and material, so `siege-clear-view`, which draws a flag before the camera in, works as before.

## What it costs

- The same one draw call, some 200 triangles a standard, one program, no light. In a siege the program is made behind the
  loading screen, and so are the pictures of the two factions (some 60 ms each); in the raid on the base, as the raid begins.
- 2.7 MB of graphics memory with its smaller copies, and next to no garbage in a frame.

## Limits

- They cast no shadow, as before.
- With Reduce Motion the cloth holds still.
