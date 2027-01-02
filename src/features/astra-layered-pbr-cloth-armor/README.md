# Layered cloth, leather and armour

Procedural physically based detail on fighters' outfits, in every mode (Base and Match): woven cloth with its yarns,
grained leather with stitch rows, brushed and scratched metal, and lacquered or painted plates worn through to bare steel
along their rims. `src/features/registry.ts` finds it by its folder; nothing outside this folder was changed.

| File | What it does |
| --- | --- |
| `register.ts` | The plugin: meets every full body where the game sets its level of detail, gives everything back on unmount |
| `rules.ts` | Pure: which material gets which layer (by name), real-world sizes, quality to level |
| `textures.ts` | Four seamless detail maps from seeded numbers: twill weave, pebbled hide, worked steel, and a soft macro noise |
| `edges.ts` | Pure: border and crease corners of a shape (`src/game/worn-edges.ts`'s rule, with numeric hash tables) |
| `shader.ts` | The GLSL layer and where it goes in three's physical material |
| `finish.ts` | Puts the layer on materials and the edge attribute on shapes, and takes both off again |
| `lab/shots.cjs` | Close and play-distance pictures in the built game, with and without (`?lpca=0`) |

## How it works

- **Who.** `CaptainLod.prototype.set` is wrapped. Every full body passes through it before it is first drawn (the
  menu warm-up sets a level before compiling, so the programs are compiled behind the loading screen), and every frame
  after, where only a pointer and a count are compared: armour, gauntlets and cloaks the character designer adds later
  (`gear_*` meshes beside the body) are layered when they come. The crowd's single merged material is left alone.
- **Which layer.** By material name: `coat`, `under`, `wrap`, `gear_cloth` are cloth; `leather` leather; `guard`,
  `armour`, `gear_plate`, `*_lacquer` plates; `metal`, `trim`, `gear_metal` metal. Skin, eyes and hair are not touched.
- **Where on the body.** Three projections of each corner's bind-pose position (metres), blended by its bind-pose
  normal, so the detail rides the skin through every clip and never stretches with a UV atlas. At Medium one projection.
- **Relief.** Each map stores its height's slope; the height's change across a pixel follows from the projection's own
  derivatives, and tilts the normal as a surface gradient (the same method as three's bump map, no tangents needed).
  Mipmaps fade it into its average far off, and roughness takes over (cloth duller, steel rougher where scratched).
- **Edges.** A float per corner (1 on a border or hard crease). Its gradient across a triangle gives the distance to the
  edge in millimetres, so worn rims (bare steel, or the paler ground under lacquer on non-metal plates, clear coat gone),
  burnished leather, rubbed hems and stitch rows have their real widths on any triangle size. A macro noise makes the
  worn line jagged.
- **Dust.** Cloth, leather and plates take a little dust towards the ground (bind height under 0.6 m), varied by the
  macro noise.
- **Cost.** One program per kind of material (four), compiled once; the maps are 256 px a side on a phone (512 on a
  computer) and made once (about 0.1 s on a phone, 0.4 s at 512 in node). No light, draw call or page element.
  At High a pixel reads six small texels, at Medium two.

## Quality and motion

- **Low**: nothing is patched; switched to Low later, the layer's uniform turns it off without a new program.
- **Medium / Auto on a phone**: one projection, 256 px maps. **High / Auto on a computer**: three projections, 512 px.
- Nothing moves, so Reduce motion has nothing to change; feet, strides and poses are untouched.

## Checks

```bash
npx vitest run tests/astra-layered-pbr-cloth-armor.vitest.ts
npm run build && PORT=47391 node server.mjs &
PORT=47391 OUT=/tmp/lpca-shots EL=earth,fire QUALITY=high node src/features/astra-layered-pbr-cloth-armor/lab/shots.cjs
```

## Limits

- Stitch dashes follow the direction along the edge per triangle, so a dash can step a little where two triangles meet.
- A hard crease that is a valley is treated like a ridge (worn too).
- One projection at Medium can show a seam where the dominant axis changes.
