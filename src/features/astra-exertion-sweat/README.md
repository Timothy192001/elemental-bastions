# Perspiration on each captain

The walkable Base hero and match captains build a sheen as they run or fight. The plugin uses the existing skin material
and lights. It adds no controls or draw calls.

- `rules.ts` smooths the effort from ground speed, moves and hits. Walking at a relaxed pace lets the skin dry. A strike
  counts for another 1.25 seconds between blows. Sustained exertion fills the sweat level in about six seconds. After
  exertion settles, drying takes another 18 seconds. Beads disappear first.
- `track.ts` keeps one record per body. The animator supplies game time and the plugin checks the pause state. A new
  animator, a pool sync or a return to life clears the old level.
- `face.ts` measures regions in millimetres from the eye line on the bind mesh. The lids stay clear. The cheeks get at
  most 35% of the film and keep their pore normals. Only the temples and upper forehead get beads.
- `shader.ts` anchors two grids of uneven drops to the head. Each dome perturbs the normal inside its footprint, so the
  highlight moves with the light. The shader fades each grid as the drops approach pixel size. Low skips both grids
  and the noise, retaining the broad film. Changing quality or exertion only changes uniforms.

Run `npx vitest run tests/astra-exertion-sweat.vitest.ts` for the timing, five head meshes, shader integration, pool,
pause and allocation checks.
