# Citadel War Room, Faction Showcase and Trophy Hall (OV-12)

A walled court of 19 x 17 m, its entrance on +z:

- **War Table** in the middle: a model of the city as it stands now. Walls lose their parapet as they are damaged, turrets that are not ready stand dark, one gaming piece stands for three soldiers.
- **Trophy Hall** across the back: seven cups, one a league. Won ones shine in their metal, the rest are black iron, a ring of light marks the current one.
- **Faction showcases** along the sides: crest, banner and something of what each faction is made of.
- **War Table panel** (`ebwr-`): army power, defense readiness and a plan of the city; the factions' bars, strengths and weaknesses; the trophy ladder. It only reads; it changes nothing.

The same faction and seed build the same court. Another seed changes the showcases' order, table legs, banner pattern, floor inlay, bench and rack places, and the stones.

```ts
const room = createWarRoom({ faction, seed, position, yaw, detail: phone ? 'low' : 'high', city, read: () => status })
scene.add(room.group)            // its floor lies 12 mm over `position.y`
room.update(dt)                  // each frame
room.refresh()                   // army, defense or trophies changed
updateTacticalTable(room, city)  // the city changed: the table is set out anew
room.interact(zoneId)            // from BaseWalker's onInteract; true if it was one of ours
room.setDaylight(0)              // night: the braziers light the court
room.dispose()
```

- `room.colliders` and `room.interactions` are in the city's coordinates, for `BaseWalker`.
- `city` is a `TacticalCity` (`city.ts`): plain pieces, roads and yards in metres. `cityFromLayout(layout, turrets)` makes one from a `BaseLayout`; any other layout needs a small translation of its own.
- `detail: 'low'` is for phones. No lights are added, so putting one up never rebuilds the game's shaders.
- Defense readiness is walls 45%, turrets 30%, garrison 25% (`DEFENSE_WEIGHT`). Its wording is the War Gate's own `defenseReadiness`.

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/war-room/war-room.test.ts`

Lab (`npm run dev`): `/src/bases/city-expansion/war-room/lab/?faction=tide&seed=3&low&night`; `lab/shots.cjs` takes pictures, `lab/check.cjs` tests the panel in a page.
