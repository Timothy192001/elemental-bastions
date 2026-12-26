# The sun from morning to dusk

One path for the sun over the walkable city and its defended walls: crisp in the morning, warm in the golden hour, low and
red at dusk while braziers and lanterns take over. No controls and nothing on the page. `src/features/registry.ts` finds it;
nothing outside this folder was changed.

## What it adds to what was there

The city already has five hours (`lighting-atmosphere`), and `day-night-cycle` turns them. This changes neither. It adds:

- **One path.** The city by itself puts the sun of Flame, Stone and Gale out between some hours and lights it again on the
  other side. Here it goes on round, always the same way, at full strength. The golden hour begins exactly where each
  faction's own sky has the sun; the night and its moon are the city's.
- **No hour stands still.** While one lasts, its light leans about a third of the way toward the next (45 to 75 s): the
  morning clears, the golden hour deepens.
- **Late dusk.** The sun sinks to 3.5 degrees at 80%, braziers burn at 1.2 (the city's twilight has 0.85) and lanterns at
  1.05 (0.9). Windows and the lanterns of `city-warm-lantern-glow` follow by themselves, for they read the same numbers.
- **Defend.** The hour used to stand still on the walls. Now a raid runs on to dusk and stays there: from the golden hour in
  110 s, from morning or midday through the golden hour in about three minutes. Twilight and night stay as they are. An hour
  picked with the Time button up there is left alone for a minute. Back in the yard it is as late as the raid made it.
- **Readable.** While the sun is up, the light from all round never falls under a floor (`READABLE`), higher on the walls,
  where no brazier stands near.

**The switch** is the one there is: "Day and night in your city" (Settings, Display). Off: the hours stand still here too, on
the walls as well.

## How

The city has one look (`CityAtmosphere.look`) that its lights, sky, shadows, fires, windows and the other light features
read. This writes into that one right after the city has stepped it. Numbers only: no light, mesh, texture, shader or draw
call. The fog's density is left alone, for `faction-atmosphere` reads off it how far a change has come.

The city's look is the one word on its sun, sky light, fog, exposure and environment: this marks the city (`SUN_OWNED`), and
`faction-atmosphere` then lays none of its tokens over it. While the moon is up this writes nothing: the night is the city's.

`register.ts` the plugin · `rules.ts` pure: path, leaning, floor, the raid's pace · `sun-arc.ts` one city's day

## Limits

- It reads `CityWorld`'s own `air` and `sky`, and the names of the city's lights. If they change, the city opens in its own
  light and the console says so.
- The city makes its sky reflection again after each change of hour (its own work, with one small shader): in a raid that
  is one longer frame, two if it began by morning. The first dusk of a visit also draws the city's own lamp patches and
  lamp shadows for the first time, two small shaders, which can now happen in a raid. Not measured on a phone.
- Other players' bases, and matches, are not touched.
- `day-night-cycle/README.md` still says that the hour stands still in Defend.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/dynamic-day-dusk-lighting/dynamic-day-dusk-lighting.test.ts
npm run dev     # a fresh one: after an edit the page has two copies of a plugin
FACTION=flame OUT=/tmp/sun node src/features/dynamic-day-dusk-lighting/lab/check.cjs     # PORTRAIT=1, QUALITY=medium
```
