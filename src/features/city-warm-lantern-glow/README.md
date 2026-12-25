# Warm lanterns and lit windows

Warm light in the walkable city, in both of its districts and also when it is visited. No controls and nothing on the
page. `src/features/registry.ts` finds it; nothing outside this folder was changed.

![Stone without and with; Tide; Gale](preview.jpg)

- **Hanging lanterns.** Every street lantern carries a stem that hangs a second one over the way. Where two face each
  other over the avenue a chain runs between them with two more. Four hang on brackets by the War Gate, two in the yard
  and two outside. Stone and Flame forge theirs of iron, Tide and Gale cast them of bronze, each in a shape of its own.
  They stand on posts that are there already or hang over people's heads, so nothing new is in anybody's way.
- **Windows.** The houses' own panes, read off their geometry, so the light lies in the real recess behind the real bars.
  Rooms that are dark stay dark. In the Giant City the recesses round the towers of the upper wards are lit too.
- **When.** They follow the city's own lantern level (`AtmosphereLook.lamps`): none at midday, the first few in the golden
  hour, nearly all at twilight, all at night. Each has its own moment, lanterns roughly from the gate inward.
- **Flicker.** Eight wavering numbers a frame, shared by all flames; hardly any movement with Reduce Motion.

## Cost

| | Draw calls |
| --- | --- |
| By day | 1, and 1 more in the sun's shadow (medium and high) |
| After dusk | 2, and 1 more in the shadow |

Never more than 3 (the limit asked for was 4). No light source, no texture, nothing allocated in a frame. Both shaders are
compiled behind the city's own loading page. In Defend nothing of it is drawn.

## Files

`register.ts` the plugin · `rules.ts` pure: looks, when each is lit, flicker, where they hang · `ironwork.ts` lanterns,
stems, chains and brackets as one mesh · `panes.ts` the windows · `glow.ts` everything that shines, one additive mesh ·
`city.ts` joins them for one city

## Limits

- It reads `CityWorld`'s own `air` and `districts`, and the mesh names `<prefab>:glow`; a change to them breaks it. The
  city then opens without lanterns and the console says so.
- `TOWERS` in `panes.ts` repeats where `highCity` puts its towers. The test looks for the recess behind the panes.
- The outer quarter's windows are `day-night-cycle`'s.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-warm-lantern-glow/city-warm-lantern-glow.test.ts
npm run build && FACTION=tide TIMES=night,twilight OUT=/tmp/lanterns node src/features/city-warm-lantern-glow/lab/shots.cjs
```
