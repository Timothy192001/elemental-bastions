# Siege wall smoke

The dust, smoke and rubble of a battered wall, in the War Gate's sieges (Attack and Defend) and in the raid on the walkable
city. Until now they were see-through balls with facets, one flat colour each. Close to the breach one could cover a quarter of the
picture.

![Before (left) and now](preview.jpg)

| | Before | Now |
| --- | --- | --- |
| **A blow's dust** | pale balls that shrank away | soft clouds in the sun's light, ground from that base's own stone; every other one falls down the face and rolls out along the ground |
| **Smoke of a wall nearly through** | grey balls | a dark column that leans with the wind |
| **Stones at its foot, and those knocked out** | pale balls with twelve faces, the same at every base | broken blocks of the wall's own stone; sooty ones stay darker |

Looks only: when a wall smokes, how much it takes and who wins are as they were. No button, nothing on the HUD. With Reduce motion
fewer clouds are let go, as before.

## How

`siege-wall-damage` still decides when and where. This lays itself over its `SiegeWallDamageVisuals`: what its rules hand to
`sim.dust.spawn` goes to the game's one pool of soft cards (`plumes()`), and its two meshes of stones get another shape and
material. If anything in here throws, that fight looks as it did.

- A card is flat, so it is let go clear of the wall it comes from (`SMOKE.clear`); else the wall cuts it in a straight line.
- The cards fade right at the lens, so none hides the fight.
- The pool is the whole fight's. The walls get a share of it by quality (`SMOKE.rate`, `SMOKE.most`): 8, 18 or 30 cards a second.
  Smoke waits while a blow needs the cards.

**Cost:** no draw call, light or mesh more; the old balls' mesh is left with nothing to draw.

`register.ts` the plugin · `rules.ts` pure: every number · `smoke.ts` what is laid over one fight's walls · `lab/` the wall by
itself, before and now (dev server: `/src/features/siege-wall-smoke/lab/`, pictures `lab/shots.cjs`)

```bash
npx vitest run tests/siege-wall-smoke.vitest.ts   # in `npm test`
```

## Limits

- The cracks on the wall and the small embers are as they were.
- Frame rates on a real phone have not been measured.
