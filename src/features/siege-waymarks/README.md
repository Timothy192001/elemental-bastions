# Waymarks

The long road of an attack was lined with white plastic-looking posts, two every ten metres. They are hewn stones now, each split and
leaning its own way in packed rubble, with a strip of its side's cloth knotted round it; toward the enemy's wall some are broken off.

![Before (top), now (middle), and now in Gale's land](preview.jpg)

The posts were only the plainest sign of it: everything `astra-siege-long-approach-garrison` lays along the road (standards, stores,
the outer guard's shields and quivers) is made with the city's prop kit, whose colours are meant to dye a painted sheet of wood,
stone, cloth and steel. The sheet had been left out, so all of it was flat colour. Now it wears it.

- **Where:** attacks on a base at the War Gate. Nothing on the page, no button; nobody's way, blow or cover changes (the posts never
  stood in anybody's way, and do not now).
- **The stone is the land's**: the colours of `siege-field-boulders` for the base that is attacked, with its soil up the foot.

## How

- `stones.ts` pure: the sculpting, every number in `WAYMARK`. Seeded: the same siege has the same stones.
- `register.ts` sets `roadside.looks` (in `astra-siege-long-approach-garrison/approach.ts`), which `Dressing` reads once as it lays a
  road. Without this folder the old posts and the plain material are back.
- The material is the street props' own (`StreetPropLibrary`), let go of with the siege.

## What it costs

- One mesh and one material as before: no draw call more. 6,412 triangles along the road instead of 3,992 on Low.
- One shader program more in all (299 instead of 298 as play begins), made behind the loading screen. Nothing runs in a frame.
- The sheet is painted as an attack loads, if the city does not hold it already: about 0.2 s at a phone's 512 px on the computer it
  was measured on, longer on a phone, and about 4 MB on the card.

## Checks

```bash
npx vitest run tests/siege-waymarks.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/siege-waymarks/lab/check.cjs   # OWN=stone FOE=gale, PAGE=1
```

Looked at in a software-rendered browser, not on a phone.
