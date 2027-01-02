# Clothes that show the fight

Every hit by Stone leaves dust on whoever is hit, every hit by Tide leaves damp (`src/game/marks.ts`), and it takes a minute or half of
one until a mark is down to half. The game laid both over the whole outfit as one even film: after a few hits by Stone a crimson hero
was grey from hood to boots for the rest of the fight. Now both lie on the cloth where they would, and it keeps its colour.

![Tide clean, after a few hits by Stone, after many (front and back); Flame clean, after many (front and back). Before on top, now below](preview.jpg)

| | before | now |
| --- | --- | --- |
| Dust | the whole outfit goes towards one pale grey, armour and belt too | gathers on boots and hem, some on the shoulders, little on the chest; soft, grainy, darker on dark cloth |
| Damp | the whole outfit goes darker and glossy, like plastic | soaks in from the hem in patches drawn long the way water runs; only the wet cloth shines |
| Both | | wet dust is mud |

- **Looks only.** When a mark comes, how much of it and how fast it fades are the game's. No button, nothing on the page, no light, no
  bone, nothing per frame.
- **Everybody** who is drawn as a full fighter, the player, their armour and their sash too, in every match. Skin, hair and bare metal
  never took marks and still do not.
- **Scorch** is `burning-cloth`'s, **frost** and the flash of a blow are PR #645's (`struck-cloth`). They read other numbers and can all be on.

## How

- `captain.ts` (`addMarks`) reads a fighter's marks in the shader of each of their clothes. `shading.ts` takes out the four lines for
  dust and damp and lays patches just before the light is added up. If one of those lines changes, the shader is left as it is and
  the test says so.
- The patches are fixed to where a bit of cloth was when the fighter was made (arms out, in metres, the same for all of them), so they
  go with it in a jump or a crouch. By the height over the ground they would crawl.
- `register.ts` meets each fighter where a renderer asks for its meshes (`CaptainLod.parts`, `set`), before its shaders are made, and
  whatever is put on them later as it is put on.
- `rules.ts` holds every number.

## Cost

No draw call, no triangle, no picture. One varying: the fullest coat now needs 12 of the 15 slots every WebGL 2 phone has. Two noises a pixel for damp and three for dust, on clothes that have a mark; none on others.

## Limits

- Soldiers of the crowd show no marks, as before.
- The walkable base has no marks to show.

## Checks

```bash
npx vitest run tests/war-worn-cloth.vitest.ts     # in `npm test`
npm run build && OUT=shots/worn node src/features/war-worn-cloth/lab/check.cjs   # its head says OWN, SIZE, ROOT, BEFORE
```
