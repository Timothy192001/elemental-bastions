# Big armies on a phone (crowds)

Learned in Elemental Bastions MASTER_PLAN 8.3 (100 benders a team, 400 fighters, same look). Files there:
`src/game/army.ts` (pure rules, tested), `src/game/crowd.ts` (the renderer), `game.ts` (`lendCaptains`,
`drawCrowd`, `fillFighterGrid`, `fillArmy`), `tools/shots/army.cjs`, `battle.cjs`, `crowd.cjs`.

## 1. Measure first, the right way

- Add a hook that times one frame in parts: sim, visuals (animation), render, with `renderer.info.autoReset = false`
  for draw calls and triangles (`frameCost(n, simulate)`). Add one that fills every team to N (`army(n)`).
- Record "before" at every size you will report (5 / 25 / 50 / 100). The numbers decide the design.
- Time inside the page (`performance.now()` in one `evaluate`). Timing several `evaluate` calls from Node
  also counts the frames the page draws between them: one run read 2500 ms per game second when the sim
  was really 80 ms.
- Software rendering in the container is ~100x slower than a phone GPU: read render ms as relative, and
  draw calls and triangles as the real GPU load.

Before numbers (one full rigged captain per fighter): 25 a team = 1,826 calls, 2.5 M triangles, 16 ms of
animation; 100 a team = 6,678 calls, 8 M triangles, 98 ms of animation, 386 MB heap. Full captains do not scale.

## 2. The design that worked

- **Few full captains, everyone else a crowd.** The nearest N fighters (6 / 10 / 14 by quality, within 34 m)
  get a full rigged captain lent from a pool; the rest are drawn by the crowd. Pick with hysteresis (one
  already full keeps it unless another is 3 m nearer), and a falling fighter keeps its captain to the end.
- **Vertex animation textures (VAT).** Per element, once, while the menu is up: load the captain, simplify
  it (~4,600 triangles), play 5 clips (stance, jog, punch, hit, death) at 20 fps, skin every frame's vertex
  positions and normals on the CPU, and store them in two half-float textures (`RGBA16F`, `NearestFilter`,
  1024 vertices per row). The vertex shader reads two frames with `texelFetch` and blends them. One
  `InstancedMesh` per body part (each part keeps its own material and textures) shares one set of
  per-soldier attributes: matrix, frames + blend, armour glow. 100 soldiers of an element = 13 draws.
- **Keep the materials.** Clone the captain's material and chain its `onBeforeCompile` (Material.clone does
  not copy it), replace `begin_vertex` / `beginnormal_vertex`, add `aGlow` to the emissive light, and give
  `customProgramCacheKey` the old key + `|crowd`. Shadows need a `customDepthMaterial` with the same VAT code.
- **A far level.** Past 40 m, a second index buffer on the same vertices (~1,800 triangles), no shadow.
- **Cull per soldier on the CPU** (frustum sphere test while filling the buffers); set the meshes'
  `frustumCulled = false` and upload only `count` items (`addUpdateRange`).
- **Sim:** a 10 m grid of living fighters filled once a tick for "nearest foe" (range ≤ 60 m); a grid version
  of the push-apart pass (only same and neighbouring cells); far bots (> 45 m from the camera) in a battle of
  more than 60 pick their goal every 0.25 s instead of 0.1 s (they still move and fight every tick).
- **Army size option** scales the mode's numbers by size / 5: cap, opening army (60%), troop pool, the pace
  of reinforcements, and Conquest tickets (a ticket per death, so many more deaths).

After (100 a team, Low): 347-384 draw calls, ~1.5 M triangles, 2 ms of animation, 2-4.6 ms sim per tick.

## 3. Mistakes and fixes

- **Simplification stuck at 3x the target.** The captain's LOD clustering never crosses bones or 1/8 texture
  squares. For the crowd: fingers count as their hand (one bone group), and texture squares are 1/3 of the
  texture. With no texture limit at all, colours smeared into dark blotches at 10 m.
- **A pooled captain moved to another soldier kept its old animator's state** (foot locks hold boot
  positions in the world, springs, one-shot clips, hit counters → a flinch on arrival). Give it a fresh
  animator from the bind pose (`restartCaptain`) and mark its counters as seen (`animator.sync(state)`).
- **`process.env` inside `addInitScript`** runs in the page and throws: pass values as the second argument.
- **Bigger numbers find old bugs.** 400 fighters hit a flight with no settings (`fl!.duration` on null) that
  20 fighters never did. Run the big case for a minute of game time and watch for page errors.
- **Shots moved because `frameCost` also stepped the sim.** Give the hook a `simulate` flag; pictures render
  without stepping.
- **The vite dev server reloads the page when you save**: do not edit `game.ts` while a measurement runs.
