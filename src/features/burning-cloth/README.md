# Cloth that burns

Whoever was hit by fire turned one flat neon colour: the whole coat, orange for a moment and then red, for as long as they burned.
Tide's dark blue hero looked like a Flame fighter in plastic. Now their cloth burns: it chars in patches, a thin glowing edge creeps
round each, more of them toward the hem, and the coat keeps its own colour.

| | before | now |
| --- | --- | --- |
| As fire lands | the coat is flat orange | patches catch, their edges bright, and the fire lights the cloth round them |
| While they burn | the coat is flat red | the same patches glow and creep |
| Afterwards | nothing | the patches stay faintly dark, more so the more fire they took, and fade with the scorch mark the game has always kept |

Share of a box within a Tide fighter's coat that is flat red (Duel, `lab/check.cjs`): as fire lands 13-26%, now 1-5%; while they burn
20-48%, now 6-9%, which is embers and flames.

![Tide as fire lands and while burning, each before (left) and now; last, Stone burning now](preview.jpg)

- **Looks only.** Who burns, for how long and what it costs them are the game's. No button, nothing on the page, no light, no bone.
- **Everybody** who is drawn as a full fighter, the player too, in every mode. Frost, the pale flash of a plain blow, a downed hero's
  pulse and the Hollow Legion's glow are other colours and stay as they are.

## How

- `game.ts` lights a burning body's coat with one colour (`emissive`, 0xff4a10). `shading.ts` reads just that colour in the coat's own
  shader and draws the burning in place of the even light. So there is nothing to follow and nothing to do in a frame but a clock.
- The patches lie on the cloth's picture, so they move with it. Each character's picture is laid out differently: `uvPerMetre`
  (`rules.ts`) measures it once, and embers are as large on everybody.
- `register.ts` meets each fighter where a renderer asks for its meshes (`CaptainLod.parts`, `set`), before its shaders are made.
- `rules.ts` holds every number.

## Cost

No draw call, no triangle, no picture. Three small noises a pixel of a coat that burns or is scorched, none on any other. No shader of
its own in a fight.

## Limits

- Soldiers of the crowd are drawn by another shader and still glow evenly; they are small.
- Only the coat burns, as only the coat glowed: not boots, trousers or sash.

## Checks

```bash
npx vitest run tests/burning-cloth.vitest.ts     # in `npm test`
npm run build && OUT=shots/burning node src/features/burning-cloth/lab/check.cjs   # its head says FOE, EL, SIZE, ROOT, BEFORE
```
