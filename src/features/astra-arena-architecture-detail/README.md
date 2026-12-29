# Arena architecture detail

The one-on-one arenas' far surroundings in carved stone and wood, in every quality tier, in the Duel, the Trial and
Trial 2 (`rules.ts` `wanted`: from the match's intro until its end screen is left).

- **The ruined arcade** (`arcade.ts`, the Trial's Drowned Field at 72 m, Trial 2's Tide Meadow at 90 m and 1.25x):
  runs of bays on stepped footings, each pier with a fluted pilaster on a moulded base under a carved capital, round
  arches of voussoirs with a keystone, a two-fascia architrave, a carved frieze, a dentilled cornice, an upper storey of
  arched windows and a crenellated parapet where it still stands whole. Bays fall lower towards the broken end of every
  run (stumps, the lower arch only, a ragged upper storey); monumental fluted pillars stand at the ends (some broken, with
  fallen drums), and blocks lie in the grass under it. It leaves open the line behind each of the four gate arches
  (`ov85-faction-gate-arches`, so sky still shows through them), the Drowned Field's two torii, and every pool, prop and
  outcrop (`register.ts` `openings`, `takenOf`); nothing of it stands nearer than 42 m (`KEEP_CLEAR`), well past where
  the fighters are held (24 m) and the camera can go.
- **The coliseum's crown** (`crown.ts`, the Ruined Plain's Duel, only while `arena-coliseum-v2` has built its
  `coliseum-stone`): a parapet with merlons along the outer edge of its coping and a carved band between its half
  columns' capitals, laid on that feature's own plan (read only) so every merlon stands on its stone and none where the
  arcade has fallen.
- **The far ridges** (`ridges.ts`): two bands of wooded mountains all round, a ragged fir treeline along each crest, the
  farther one paler, mist in the valleys. Drawn round the eye behind everything near, as `city-skyline-vistas` and the
  field day's hills are, from the sky's own uniform objects (`skyOf`), so they are right at every hour.
- **Woods on the hills** (`forest.ts`): on the field day's green hills (`ref-vibrant-arena-atmosphere`, clear weather)
  clumps of round-crowned broadleaves and pointed firs where those hills paint woodland and in a few hedgerows, standing
  on the hill mesh as it is drawn (read from its position attribute), a hair nearer than the hill under them so nearer
  hills hide them; shown exactly while that backdrop is.

## How it is drawn

- `mason.ts`: a small builder of boxes, swept mouldings, arched walls (with intrados and sills) and lathed shafts, with
  a per-vertex `aCarve` (what the surface is: ashlar, relief, dressed, fluted, rough, dentils) and baked shade at feet and
  under ledges. Geometry in world space, merged per sector (six round the middle, so what is behind the camera is culled),
  `matrixAutoUpdate` off, no shadows (far outside the sun's shadow box; the shade is carved in).
- `material.ts`: one `MeshStandardMaterial` (program key `aad-masonry`) on the coliseum's own procedural ashlar
  (`src/art/surface-textures.ts`), with the carving worked out in the shader (a running scroll between rosettes on the
  friezes, flutes, dentils, rough breaks; screen-space bump so no tangents are needed), moss on what faces the sky, and
  dark streaks under ledges. Sun, sky light, fog and grading fall on it as on everything else.
- The ridges and woods are `ShaderMaterial`s placed with the same eye-centred depth trick as the field day's hills
  (`behind`: hills 0.9999-0.99998, woods a quarter ring nearer than their hill, ridges 0.999984 / 0.999988, clouds
  0.99999), render order 0.55 / 0.56 (ridges), 0.6 (hills), 0.62 (woods).

## Cost

- Built once per match and map behind the loading screen, at the tier it starts with. A tier change later only sets
  uniforms and the woods' instance count (no rebuild, no new program).
- A frame: one boolean copy (the woods follow the hills' visibility); every 2 s one `perfInfo` look. Well under the
  2,000 bytes a tick (`tests/astra-arena-architecture-detail.vitest.ts` measures it).
- Draw calls: up to six arcade sectors (fewer in view), one crown, two ridges, one woods mesh.
- Reduced motion: nothing here moves.

## Checks

`tests/astra-arena-architecture-detail.vitest.ts`: words, no buttons, lights or unseeded random numbers, where the arcade stands and
what it leaves open, sound geometry, tiers, the crown, woods on the drawn hills, the ridges, the plugin's coming and
going (everything freed), a map change, and the bytes a tick.
