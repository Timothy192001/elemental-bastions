# Cloth that is struck or frosted

Whoever was hit had their whole coat turn one flat colour: peach for a blow, so that a fighter in dark cloth seemed to stand there
undressed, and blank white for 2.6 s after ice. In a siege, with turrets firing at the hero, it hardly stopped. Now the coat keeps its
colour and its folds.

| | before | now |
| --- | --- | --- |
| A blow lands (0.14 s) | the coat is flat peach | the cloth lights up in its own colour, with a thin bright edge |
| Ice lands (2.6 s) | the coat is flat white | rime in patches, most on shoulders, hood and hem, the cloth's colour between them; it melts back |

Flame's red coat in a Duel (`lab/check.cjs`): a blow took its colour 130 steps of RGB from what it was, now 87, most of which is the
burst in front of it. Under frost 66% of the skirt was blank white, now 18%.

![Flame in a duel: at rest, as a blow lands, under frost. Tide in a siege as a blow lands, on a phone sideways and upright. Left of each pair before, right now](preview.jpg)

- **Looks only.** Who is hit, frozen or slowed, and for how long, are the game's. No button, nothing on the page, no light, no bone.
- **Everybody** who is drawn as a full fighter, the player too, in every mode. Fire is `burning-cloth`'s; a downed hero's pulse and the
  Hollow Legion's glow stay as they are.

## How

- `game.ts` lights a body's coat with one colour (`emissive`: 0xffb080 for a blow, 0xa8dcff for frost). `shading.ts` knows the two by
  their shares of red, green and blue, in the coat's own shader, and draws the flash or the rime in place of the even light. So there
  is nothing to follow and nothing to do in a frame.
- `captain.ts` also mixes an even paleness into whoever is frosted (its marks layer). The coat has rime instead, so that one line is
  taken out of its shader; boots, belt and armour keep it.
- `register.ts` meets each fighter as `burning-cloth` does: where a renderer asks for its meshes, before its shaders are made.
- `rules.ts` holds every number.

## Cost

No draw call, no triangle, no picture, nothing a frame. Three small noises a pixel of a coat that is frosted, none on any other. No
shader of its own in a fight.

## Limits

- Soldiers of the crowd are drawn by another shader and still flash evenly; they are small.

## Checks

```bash
npx vitest run tests/struck-cloth.vitest.ts      # in `npm test`
npm run build && OUT=shots/struck node src/features/struck-cloth/lab/check.cjs   # its head says FOE, EL, SIZE, ROOT, BEFORE
```
