# City wildlife and banners

Moving life for the walkable city (outpost and Giant City) and for visits. `src/features/registry.ts` finds it by its
folder; nothing outside this folder was changed.

| | Flame | Tide | Stone | Gale |
| --- | --- | --- | --- | --- |
| In the air | embers climbing, flakes of ash | snow, thin mist on the ground | dust hanging in the sun | petals and leaves on the wind |
| Overhead | crows | gulls | hawks, mostly gliding | swift parties |

**Banners** wave on the walls' yard side, in the arches that `walls-gates-towers` leaves bare (it hangs stiff cloth in every
second one), and on four standards round the outpost's market. The Giant City's plaza has standards of its own already.

- Every colour is one of `src/art/faction-tokens.ts`; the emblems are those of `city-details/banners-emblems-water`.
- **Particles** in the settings drawer (35 / 65 / 100%) changes how many are drawn at once, without a shader. **Reduce
  motion**, read as the city opens: a third of them, and everything slower.

## What it costs

Three draw calls in the Giant City, four in the outpost; no lights, no shadow maps. A frame writes one number (the time) and
allocates nothing: cloth, particles and birds move in their vertex shaders. The particles share the box of air round the
camera, so none is drawn where nobody looks. `BUDGET` in `looks.ts` has the counts; a phone always gets `low`.

The birds are drawn first and hand over the renderer; banners and particles show once `compileAsync` has their shaders.

## Good to know

- The scene of the city is not handed to features. `seek.ts` finds it through `Scene.updateMatrixWorld` until it has been
  seen once. Not through `onBeforeRender`: two features listen there and undo it in turn, and a third would get between them.
- Light and fog are read during the draw, so the token light of `faction-atmosphere` counts.
- The standards' poles are not solid (a feature cannot add to the walker's colliders). They stand out of the streets and at
  least a metre from every citizen's way; the test holds them to it.
- `bases/city-expansion/city-wildlife` (not in the game) has birds and petals too: whoever wires that in drops one of them.

## Files

Pure: `looks.ts` numbers and colours, `places.ts` where banners hang. `emblem.ts`, `cloth.ts` banners, `drift.ts` particles,
`birds.ts`, `air.ts` light and fog, `seek.ts` finds the city, `life.ts` one city's whole, `register.ts` the plugin.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-wildlife-banners/city-wildlife-banners.test.ts
npm run dev    # freshly started (an edit leaves the page with two copies); then OUT=<folder> makes pictures instead, TIME=night, PHONE=1
FACTION=gale node src/features/city-wildlife-banners/lab/check.cjs
```

The test is **not in `npm test`** yet: `package.json` is not this folder's to edit (AGENTS.md).
