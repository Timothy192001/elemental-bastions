# Night watch in the base

From twilight to the end of the night two guards with lanterns walk along the foot of the starter base's walls, one on
each side, and the yard's own lantern and fire light turns warmer. By day nothing of it is there. No buttons, no setting,
nothing on the page. The hero's walk is not touched.

- **When.** The city's own hour (`AtmosphereLook.lamps`): out above 0.75, home below 0.62, so twilight and night. They come
  and go only where the camera does not look (coming out they wait at most 6 s for that).
- **Where.** From beside the War Gate round the front corner and up the side wall, 50-60 m, found on the ground as it is
  (`beatOf`): round stalls, doors, people who stand somewhere, and whatever is built in the way later. Only in the starter
  base: not in the Giant City, not while its walls are defended, not on a visit.
- **How.** They set off and stop softly, look out at each end, and wait for a player who stands in their way.
- **Warmth.** After dusk each of the city's lights leans 40% toward a deep amber (`WARM`), deeper than every faction's own
  flame, so none turns cooler. The city sets its colours anew each frame, so nothing adds up.

| File | What |
| --- | --- |
| `register.ts` | The plugin: meets the base as it is built, before its shaders are compiled |
| `rules.ts` | Pure: the hour, the beats, the walk (`Sentry`), the swing and breath of a lantern |
| `stride.ts` | Pure: a guard's walk and stand as recorded loops |
| `guards.ts` | The two figures: the townsfolk's own system (`living-citizens`) with guards alone in it |
| `lantern.ts` | The lanterns: one instanced mesh, and one of additive cards for flame, glow and light on the ground |
| `watch.ts` | `NightWatch`: puts it together, and wraps this one city's `people`, `place`, `update`, `dispose` |

**Cost.** Three draw calls, no light source (one would compile the whole city again), no shader made at dusk. The
townsfolk's skeleton makes about 2 kB of garbage a figure and frame, so the guards' walk is recorded from it once, in the
frame after the loading page, and played from an array: the hero's motion graph with the watch beside it stays under 6,000
bytes a tick (about 5,800, some 800 of them the watch's).

**Checks.** `base-night-watch.test.ts` (run by `npm test` through `tests/base-night-watch.vitest.ts`), and in the running
game `lab/check.cjs` (its header says how; `OUT=<folder>` takes pictures).
