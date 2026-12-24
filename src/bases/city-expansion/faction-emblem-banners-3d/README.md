# Sculpted War Gate crowns (EB OV-85)

A sculpted portal for each faction's War Gate, fitted over the gate that `city-details/walls-gates-towers` builds.
Everything is made in code from a `FactionId` and a `seed`; no image or model files. In the game on
both walls of the walkable city (`city.ts` `dressWarGate`).

![The four crowns](./preview.jpg)

| Faction | Crown | Panels at eye level |
| --- | --- | --- |
| Tide | two frosted ice crests breaking apart over a sea-marble arch, foam, icicles, a frozen drop | swells rising to a coil |
| Stone | granite voussoirs with stepped joints, a joggled lintel dovetailed into one tall keystone | ranges over locked blocks |
| Flame | obsidian shards driven into melt, ringed horns, a lit forge mouth under a basalt hood | a crucible and its sparks |
| Gale | three cedar tiers with lifted eaves over pierced limestone screens, ribbons of wind | turning winds and feathers |

The signs are the city's own (`banners-emblems-water`): Twin Crests, Split Keystone, Forge Spark, Feather Kite.

## Wiring

In `integration/city-details/city.ts`, after `buildCityPerimeter`:

```ts
const crown = dressWarGate(walls.colliders, { faction, seed, kit, detail: quality === 'low' ? 'lite' : 'full', shadows: q.shadows })
scene.add(crown.group) // walker solids: crown.colliders; each frame: crown.update(seconds); on leaving: crown.dispose()
```

`kit` is the city's theme kit (only Gale's cedar uses it); without one the module takes its own. Dispose the crown before
the kit. Add the test to `test` in `package.json`:

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/faction-emblem-banners-3d/crowns.test.ts
```

## Exports (`index.ts`)

- `dressWarGate(colliders, options)`: both faces of a gate, one set of materials. Takes the colliders of
  `createFrontWarGate` or `buildCityPerimeter` and reads the gate's size and place off them. The gate must look along +z.
- `createGateCrown(options)`: one face by itself, z = 0 on the wall. `side: 'inner'` leaves out the piers and everything
  the doors could strike as they swing.
- `measureGate(colliders)`, `createCrownMaterials(faction, options)` (to share between crowns), `CROWN_LOOKS`,
  `reliefHeight(faction, x, y)`, `PANEL`.

## Files

`gateArchways.ts` the four designs · `factionReliefMeshes.ts` signs and panels · `carving.ts` the tools (bevelled slabs,
sweeps, mouldings, shards, reliefs) · `archMaterials.ts` stones and their shader · `lab/` viewer and pictures.

## Cost

| Both faces, `full` / `lite` | Tide | Stone | Flame | Gale |
| --- | --- | --- | --- | --- |
| Triangles | 102k / 31k | 46k / 12k | 57k / 16k | 89k / 29k |
| Draw calls | 6 | 6 | 8 | 8 |

One shader program for all the stones of all factions; no lights are added. Frame rate has not been measured on a phone.

## Lab

`npm run dev`, then `/src/bases/city-expansion/faction-emblem-banners-3d/lab/?faction=flame`. Pictures and a watch for
shader errors: `node src/bases/city-expansion/faction-emblem-banners-3d/lab/check.cjs <out dir> [views] [factions]`.
