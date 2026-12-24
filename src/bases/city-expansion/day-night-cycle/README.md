# City day and night

The clock of a faction city: Dawn, Noon, Golden Hour, Dusk and Starlit Night running into each other, with braziers, torches, lantern posts and windows that catch one after another at dusk. Nothing in the game uses it yet; `index.ts` is the door.

```ts
const city = createCityDayNight({ scene, faction, seed, quality, spots: cityLampSpots(layout) })
city.follow(player.x, player.y, player.z) // shadows and real lights gather there
city.update(dt)                           // once a frame, seconds
city.setTimeOfDay('dusk', { over: 4 })    // a phase or an hour 0..24; the day runs on until it is there
city.dispose()
```

- **Night by faction:** Tide has the aurora and pale blue fire, Flame smoke lit red from below, Stone amber, Gale a big silver moon. `phases.ts` holds every colour.
- **One key light:** the sun, then the moon; it is out while they change places, so shadows never swing round. Cast shadows are tinted by the sky light (`light.shadowTint`), and `shadowDepth` thins them toward night.
- **Lamps** (`ignite.ts`) are lit from the gate to the Citadel as it darkens, flare as they catch and waver. Some windows stay dark, the others go out through the night.
- **Lamplight** is a patch that brightens what is under it (`makePools`), so it costs no light. A few real lights (0 / 2 / 4 by quality at the start) move among the lamps nearest the player; their number never changes, so no shader is rebuilt.
- **More districts:** `city.addLamps({ spots, seed, faction?, x, z, yaw })` under the same sun. Same faction and seed, same lamps.
- **Other kits' windows:** `city.adoptGlow(material, { day, night })` drives their `emissiveIntensity`; pass `windows: false` to `cityLampSpots`.
- **With `faction-weather`:** only one of the two may draw the sky. Here `sky: false`, or there.
- The patches of light are flat: `pools: false` for a set on uneven ground. They need the game's half-float picture target; drawn straight to the page they are weak.

`preview/` is a yard to look at it in (dev only): `npm run dev`, then `/src/bases/city-expansion/day-night-cycle/preview/?faction=tide&time=dusk&quality=high`.

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/day-night-cycle/day-night-cycle.test.ts`
