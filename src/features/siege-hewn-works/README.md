# Hewn works

The rams, catapults, stakes, standards, medic tents and supply wagons of a siege were flat colour, like plastic toys, next to
textured walls and soldiers. Now beams are weathered wood with the grain running along them, tents and wagon covers are canvas that sags
and has stains and seams, bands are forged iron, ropes are twisted, and mud climbs up whatever stands on the ground.

![Before (top) and now](preview.jpg)

- **Where:** both sides of a War Gate siege, and the raid on the walkable city, which builds the same things.
- **Looks only.** Where things stand, what they block, their health and their orders are untouched. Nothing on the page, no buttons.

## How

- `seam.ts`: the one line each set of looks calls when it is built (`hewn.dress?.(this.group)` in `siege-ram-catapult`,
  `siege-field-works`, `siege-medic-tents` and `siege-supply-wagons`). Without this folder's plugin they look as they did.
- `dress.ts`: finds each beam, board and cloth again in the merged shape (corners that touch), tells its stuff from its colour,
  lays the sheet along its longest side, and cuts thin cloth into cells so that it can hang. **A new colour in one of the builders
  must still be told right by `stuffOf`**; the test lists those in use.
- `sheet.ts`: one painted 512 px sheet (tint, relief, roughness and metal) in four strips: wood, canvas, iron, rope. Seeded, no files.

## What it costs

- No mesh, material or draw call more, and nothing runs in a frame.
- The sheet is painted behind the loading screen of the first siege: about 0.3 s on the computer it was measured on, longer on
  a phone. It is kept after that (3 MB; about 4 MB on the graphics card, only while a siege is on).

## Checks

```bash
npx vitest run tests/siege-hewn-works.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/siege-hewn-works/lab/check.cjs   # SIDE=defend, PAGE=1
```

Looked at in a software-rendered browser, not on a phone.
