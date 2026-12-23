# Map Forge arenas

Arenas in the [map-forge](https://github.com/Timothy192001/map-forge) format, playable from the match setup's **Arena** row (Duel, Trial, Stone and Tide, Last Stand).

## Drop one in

1. Make a folder in `src/maps/arenas/`, for example `src/maps/arenas/my-arena/`.
2. Put the export in it as it is: `map-manifest.json` and `scene.glb`.
3. Run the game. `registry.ts` finds the folder at build time; no other file has to change.
4. Optional: a preview at `public/maps/<id>.jpg` (320x180), from `VIEWS=preview node tools/shots/forge-arenas.cjs`.

`npm test` checks every folder (`arenas.test.ts`). A folder that is not usable is reported in the console and left out; it does not stop the game.

Look at an arena on its own at `/tools/arena-lab/?arena=my-arena` (`npm run dev`).

## Two kinds of arena

| | Ground | Looks |
| --- | --- | --- |
| **Baked** (Map Forge's export) | `heightmap` in base64 | `scene.glb`, merged and instanced by Map Forge |
| **Procedural** (the three starters) | `heightmap.encoding: "procedural"`: a list of features | the `procedural` block: layers, paving, water, placed and scattered assets, clouds, embers |

A procedural arena is about 8 kB; everything it shows is made on the device from the scans in `public/textures/arena/` (CC0) and Map Forge's asset generators. Every field is described in `format.ts`. A baked arena may add a `procedural` block for water or clouds.

What the game reads from either kind: `bounds.arena` (where fighters may go), `colliders`, `environment` (sun, sky, fog, exposure) and the heights. Keep the middle 30 m open and roughly level, with its centre at (0, 0). 

Spawn points (`spawns.ts`): a duel starts round the middle between the two `player` spawns (one per `team`, tagged `duel` when there are more; within 13 m of the arena's middle), and Last Stand's horde comes in at the `enemy` spawns in turn. Without them the modes use their own places. Stone and Tide always uses the middle.

## The files

| File | What it does |
| --- | --- |
| `MapForgeArenaLoader.ts` | `arena(source)` gives the game a `MapDef` at once; its `forge.load()` does the heavy part when the arena is picked, `build` puts it in the scene, `release` lets it go. Budgets per tier and device: `ARENA_BUDGET`, `ARENA_DEVICE`. |
| `registry.ts` | Finds `arenas/*/` and puts them on the map list (called from `main.ts`). |
| `format.ts` | The format and its checks (`arenaProblems`). Pure. |
| `recipe.ts`, `layout.ts` | Heights from features; where assets stand and what blocks. Pure, the same on every device. |
| `spawns.ts` | Where the spawn points put duellists and the horde. Pure. |
| `arena-def.ts` | A manifest as the game's `MapDef` and `SkyLook`. Pure. |
| `render/` | Scans, ground, water, clouds and embers. |
| `forge/` | Map Forge's runtime and asset code, copied from its repo (commit 9b2c593) with `.ts` import endings. Changed here: `ScatterField` (`retune`, `fillAround`), scans for asset materials, and the arena kit (`generators/arena-kit.ts`: basalt, obsidian, temple pieces, lanterns). |

## Kept light

Assets are instanced per kind with three levels of detail, picked by distance within the tier's triangle budget. The ground is split into chunks that get coarser away from the arena. Changing the quality tier only changes distances, so no shader is compiled during a match. Leaving an arena disposes of everything it made.
