# Soldier squads (EB OV-65)

Squads of soldiers for a base's city: the hero's own hooded fighter in battle armour, with a weapon, a shield and colours of
their faction, marching in step from the barracks (the training ground) to the walls, standing watch there, and marching home.

![The four factions](preview.jpg)

| Faction | Weapon | Shield | Colours |
| --- | --- | --- | --- |
| Stone | halberd | tall slab, iron bands | moss green, gold trim |
| Tide | trident | shell | blue, silver trim |
| Flame | glaive | round | crimson, gold trim |
| Gale | winged spear | leaf | ivory and orange, gold trim |

Shields and banners carry the city's own emblems (`banners-emblems-water`). No new files are downloaded: the body is the
exported fighter `createBaseHero` already uses, the armour is the game's `wearGear`, everything carried is made from numbers.

## Use

```ts
const squads = createSoldierSquads({ faction, layout: plan.layout, open: openGroundOf(plan.layout, plan.taken), quality: 'high', groundAt })
scene.add(squads.group)
// each frame
squads.update(dt, player.position, camera)
// circles for the walker's collision
squads.colliders(player.position)
// when the city closes
squads.dispose()
```

- `ready` resolves true when the soldiers are there (routes and bodies are made a few milliseconds at a time), false when the
  fighter's files could not be had. Nothing throws, and nothing is drawn until then.
- Default: 5 squads of 12, two abreast. If the lanes are too narrow for `files`, fewer march abreast.
- `marches` are plain numbers: keep them and pass them in to skip the planning.
- `sound()` sends out the squads that wait at the barracks. Columns halt for the player and for `others`.
- For an army on a field: `const mesh = new SquadUnitMesh(await bakeSoldier(faction, quality))`, `massed(600)` for who stands where,
  `mesh.draw(dt, soldiers, camera, groundAt)` each frame; advance `soldier.stride` by metres walked / `strideLength`.
- In the running game pass `stage`, as for `createBaseHero`.

## Wiring it in (not done here)

Nothing outside this folder was changed. It belongs in `src/bases/integration/city-details/city.ts` (`CityWorld`): make it with
`plan.layout`, `plan.taken` and `groundAt`, call `update` beside the other modules, and add `colliders()` to what the
walker is kept out of. The test is not in `package.json` yet either:

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/soldier-squads/soldier-squads.test.ts
```

## How it works

- `openGround.ts` (pure): how much room there is everywhere in the city, and ways from the training ground to posts along the
  walls that a column of this width and length can march, with bends no tighter than it can wheel through.
- `formationMarch.ts` (pure): the drill. A soldier's place is the way's own point as far back as their rank and as far aside as
  their file, so nobody drifts. All go out before anybody comes home, and who set out first has the road, so columns never lock.
- `soldierBake.ts`: walks the hero, sets both arms (two-bone reach) round the shaft and the shield, films one stride and a
  breath at attention into two half-float textures, puts all the body's pictures in one texture array, and makes four levels of detail.
- `simplify.ts` (pure): edge collapse by quadric error, with hems and picture seams held.
- `squadUnitMesh.ts`: one instanced mesh a level, one material. Each soldier is culled by itself; height, skin and dye differ.
- `gear.ts`: weapons, shields, banners, and a raised hood for Flame, whose fighter wears theirs down.

## Cost

| | high | low |
| --- | --- | --- |
| Triangles a soldier, per level | 14,200 / 6,100 / 1,340 / 510 | 8,700 / 3,900 / 1,080 / 400 |
| Levels change at | 8 / 22 / 48 m | 5 / 13 / 30 m |
| Textures, however many soldiers | ~44 MB | ~14 MB |

A thousand soldiers of one faction take 1 to 4 draw calls (again for the levels that cast shadows) and about 0.3 ms of
JavaScript a frame; 0.5 to 1.9 million triangles depending on how near they are. Making one faction's soldier takes about 2 s in the
background, once. These were measured headless on a desktop processor with a software renderer: **frames per second on a real
graphics card or phone have not been measured.**

## Lab

`npm run dev`, then `/src/bases/city-expansion/soldier-squads/lab/` with `?faction=stone|tide|flame|gale`,
`&view=city` or `&view=army&count=600`, `&quality=low`. `window.squadsLab` steps it by hand.
