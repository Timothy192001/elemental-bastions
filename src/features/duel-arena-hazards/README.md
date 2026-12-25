# Arena floor reactions

Where two sides' elements clash in an arena fight, the floor round it answers in both of them for two to four seconds.
`registry.ts` finds it by `register.ts`; nothing outside this folder knows it. No page elements, no buttons, no CSS prefix,
nothing stored. **To look at only:** it hurts, slows and stops nobody, and the computer's fighters do not know of it.

| Faction | The floor |
| --- | --- |
| Flame | an ember vent: the ground splits, glows from orange to red, breathes sparks and closes to soot |
| Tide | a film of water with rings running out through it, and a few drops thrown up |
| Stone | the floor breaks into slabs that heave and settle askew; chips hop out of the cracks |
| Gale | a gust: dust drawn into long curved strokes that run round and out |

## What a clash is

The two sides' elements land within 1.1 s and 5.5 m of each other. "Lands" is a blow that takes 1.2% or more of somebody's
health, or an element's burst near the ground, so moves that miss or meet each other count too. After an answer the floor
rests for 2.4 s.

It is in every fight on an arena's ground: the Duel with its Dojo, its team sizes (1v1, 2v2, 3v3; `arena-team-modes`),
Trial and Trial 2. Everybody is known by their number and their side by their element, so all sizes are read alike.

The floor has a sleeping spot in every square of 2.1 m, the same in every match. A clash wakes those within 3 to 6.2 m, from
the middle outward: 2 to 8 of them by how hard it was, half in each side's element, each nearest to where that element landed.
A spot that is awake is left alone, and none is woken in a wall or on ground too bumpy for it.

## Cost

- **Two draw calls while the floor is awake, none while it sleeps** (ground and motes; both instanced, whatever kinds are awake).
- At most 10 / 16 / 24 spots awake at once and 4 / 6 / 8 a clash on Low / Medium / High, with 5 / 9 / 14 motes each; fewer
  motes while frames run late (`LOAD_SHED`).
- All movement is worked out on the graphics card from one clock: only a clash uploads anything. No lights, no textures of its
  own. Both programs are made before the first clash.
- Everything is disposed of when the match ends or the mode changes. Reduce motion: no motes, nothing turns or flickers.

Files: `register.ts` the plugin · `rules.ts` clashes, spots and pool (pure) · `watch.ts` reads the fight · `floor.ts` the two
meshes · `shaders.ts` how each kind looks.

## Limits

- The Harmonist fights with all four elements: a burst in the foe's own element is taken for the foe's.
- A blow is seen at most 0.1 s after it lands.
- Not tried on a real phone.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/duel-arena-hazards/duel-arena-hazards.test.ts
```

(`--experimental-transform-types`, for `src/game/ground-decals.ts` has a parameter property.) It is not in `npm test` yet:
`package.json` is not this folder's to edit. In the built game, `npm run build` first:

```bash
ELEMENT=fire FOE=earth OUT=/tmp/floor node src/features/duel-arena-hazards/lab/check.cjs
```

`SIZE=3` for a 3v3 through the menu, `MODE=trial` / `trial2`, `QUALITY`, `PHONE=1`, `UPRIGHT=1`, `TIME`.
