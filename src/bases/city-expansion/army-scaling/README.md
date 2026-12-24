# The city's visible army

How many soldiers a city shows, what its Skill Points do for them, and the soldiers themselves. Import from `index.ts` only.

```ts
const army = new GarrisonScalingController({ faction, seed, layout, quality, state: { cityLevel: 1, barracksLevel: 1 } })
scene.add(army.group)
army.update(dt, camera, player.position) // every frame
army.setState({ cityLevel: 3 })          // newcomers march in, others stand down
army.allocate('mastery')                 // false when the city has not earned enough points
army.dispose()
```

- **Count** (`computeVisibleArmyCount`): city level 1 shows 8-16 soldiers, 5 shows 150-300. The barracks' level fills 60% of the room between, Garrison Capacity 40%. City levels may be fractions; `cityLevelFromBase` turns the upgrades' 1-10 into 1-5. Phones draw at most 200, medium 260.
- **Skill Points** (`applySkillPointBonuses`): five tracks of five ranks (1, 1, 2, 2, 3 points). A city earns 3 a level and 1 a barracks level, so it cannot have everything. `stats` are plain multipliers; nothing in the game reads them yet.
- **What shows**: Morale and Mastery raise banners, Drill Speed quickens drills and the march, Capacity adds soldiers, Wall Readiness moves more of them onto the walls, Mastery gives veterans elite trim and, from rank 2, an aura.
- **Posts** (`posts.ts`): an ordered list, so a growing army keeps every post it had (a change of Wall Readiness re-deals some). `siteFromLayout` reads a base layout; hand in a `site` for any other city. Its `blocked` keeps parades off doors, people and streets: give your own once buildings stand on the muster fields.
- **Columns** halt for the player. `colliders()` has a circle for everybody standing on the ground; ask again after `setState` once the newcomers are in.
- **Drawing**: joints solved at load into a texture the graphics card reads; three levels of detail, soldiers out of view skipped. No picture files and no lights. Metal needs `scene.environment` to look like metal.

Look at it with `npm run dev`, then `/src/bases/city-expansion/army-scaling/lab/?faction=tide&level=5&skill=5`.
