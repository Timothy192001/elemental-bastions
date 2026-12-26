# Siege weather

The sky turns during a siege: every half minute or so another weather sweeps over the field, stays 22 to 30 s and passes.
While it is the weather of the player's own faction, the hero's blows count for 12% more. `registry.ts` finds it by
`register.ts`; nothing outside this folder knows it.

| Weather | In the air | Low over the ground | Strengthens |
| --- | --- | --- | --- |
| Rain squall | slanting streaks, spray | grey mist | Tide |
| Ember ashfall | torn ash, glowing embers | smoke | Flame |
| Dust storm | driven grit | thick sand | Stone |
| Gale gusts | long streaks of wind, leaves | thin haze | Gale |

**Where:** Attack and Defend at the War Gate, and Defend on the walls of the walkable city. (The city's own weather,
`city-weather-events`, keeps away from that one.) No other mode.

**When:** the first after 8 s, then 10 to 16 s of clear air between two. All four come before one comes again, and the
player's own is the first or the second, so that a short fight has it too. `TIMES` in `rules.ts` has the numbers. Another
fight has another order. The clock is the fight's own: it waits through the walk-up, before a raid's first wave and in a pause.

**The surge** is on from the moment a weather sets out until it begins to pass. It counts for the hero:
fists and moves in a siege, throws from the city's wall. Not for soldiers, turrets or cannons, and never for the enemy.
The line of the fight's own announcer is all there is on the page (it waits while the enemy champion's bar has its place): no button, no element, no CSS prefix, nothing stored.

## Cost

- One draw call and one program for all four, none in clear air. No light, no shadow, no texture of its own. The program is
  made behind the loading screen, or with the raid's.
- Phones (every touch screen): at most 320 small cards and 6 banks; medium 520 and 9, high 800 and 12. `FrameKeeper` and the
  game's own `LOAD_SHED` take from that when frames run late, Reduce motion leaves a third of it, slower and without gusts.
- Everything moves on the graphics card, in the air before the camera. A tick writes a few numbers.
- Memory: the motion graph with the weather at work in every tick stays under 6,000 bytes a tick (the test measures it).
- An error in here switches the weather off, not the fight.

## Files

`rules.ts` every number, the clock (pure) · `looks.ts` the mesh and its shaders · `surge.ts` the bonus, at the two fights' own
doors for the hero's blows · `register.ts` the plugin

## Limits

- The end page's total of damage dealt does not count the extra; the number over a struck foe does.
- Weather changes the air only: the field's light, fog and wet ground stay as they are, and nobody is slowed or hurt by it.
- Not tried on a real phone.

## Checks

```bash
node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-weather-hazards/siege-weather-hazards.test.ts
```

`npm test` runs it through `tests/siege-weather-hazards.vitest.ts`. In the built game, `npm run build` first:

```bash
PART=attack EL=tide OUT=/tmp/weather node src/features/siege-weather-hazards/lab/check.cjs
```

`PART=defend` / `raid`, `FOE=flame`, `SIZE=390x844`, `WANT=squall,dust` for some of them only.
