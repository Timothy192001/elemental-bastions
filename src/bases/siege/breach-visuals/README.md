# Breach visuals (EB 3.16)

What a siege does to a base's walls on screen, for all four elements. Import from `index.ts`.

| Element | While it is under attack | When it falls |
| --- | --- | --- |
| Stone | cracks run out from where it was struck, deeper as its health goes | blocks are knocked inward, a bank of dust |
| Flame | fire creeps over the face and over the top, soot behind it, embers in the cracks | a fireball; it slumps in black pieces and the heaps burn on for 7 s |
| Tide | frost closes over it, ice crystals stand out of it | it shatters into ice, cold mist |
| Gale | a whirl turns in front of it, stronger with each blow | the whirl tears the pieces out, carries them up and throws them |

Any part shows its cracks, whatever strikes it. Soot stays. A gap keeps a small heap on each side; its middle clears
within about 6 s. The gate breaks into beams, walls into blocks of the walls' own colour.

## Wiring

It reads the live parts and the events of the siege walls (EB 3.6, `src/bases/siege/walls/`), by shape: that folder is
not imported.

```ts
const breach = new BreachVisuals(scene, { height: 7, ground: heightAt, tier: perf.tier, wallColor: theme.palette.wall })
breach.begin(walls.parts, walls.openings)            // once a siege
breach.hit(id, element)                              // before the events of that blow
breach.apply(hitWall(walls, id, damage, element).events)
breach.apply(stepWalls(walls, dt))                   // each tick
breach.update(dt)                                    // each tick
```

- Build it with the scene (before the shader warm-up), so nothing is compiled in the middle of a siege.
- It draws over the walls and hides nothing: on a `breach` event the walls' owner hides that part (`opening.width` of
  a wall, the whole gate). `walls.solids` gives the boxes that are left.
- `setTier(tier)` when the quality changes; `clear()` when the siege ends; `dispose()` with the scene.
- Soft flames, smoke, dust and wind come from the game's one pool (`plumes()`), stepped by the game as always. Without
  it (no `FireVisuals` in the scene) everything else still shows.
- The light is `WATER_LIGHT`, which `game.ts` already sets each frame.

## Cost

Five meshes, whatever the number of parts: at most 10 draw calls, shadows and both sides of the see-through ones counted. Nothing is allocated in `update`. Low / medium / high: 12 / 22 / 34 pieces a
fall, 45 / 110 / 190 soft cards a second over all parts, 1 / 2 / 3 whirls, no shadows of the pieces on Low (`BREACH_TIERS`).

## Checks

- Test, to be added to `npm test`: `src/bases/siege/breach-visuals/breach-visuals.test.ts`
- Lab: `npm run dev`, then `/src/bases/siege/breach-visuals/lab/`; pictures with
  `node src/bases/siege/breach-visuals/lab/shots.cjs <out dir>` (`KIND=gate`, `TIER=low`). Not in the build.
- `lab/breaches.jpg`: walls on High above, the gate on Low below.
