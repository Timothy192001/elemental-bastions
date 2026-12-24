# City QA harness

Draws the four faction cities (Tide, Stone, Flame, Gale) at tier 1 (Starter Outpost) and tier 5 (Giant City), at
1280x800 and 844x390 (pixel ratio 2), measures them and says pass or fail. The game does not use it.

```bash
node src/bases/city-expansion/city-qa-harness/lab/run.cjs --shots --out /tmp/city-qa
```

It starts its own dev server and writes `report.md`, `report.json` and, with `--shots`, a picture of every view. All
options are at the top of `run.cjs`. It ends with 0 for a pass, 1 for a failure, 2 when a city is missing, 3 when the
harness itself broke. On a software renderer it takes one to three minutes a source.

**60 fps needs a real device.** Headless runs draw in software: their frame times are shown and never judged. For a
verdict, run `npm run dev`, open `http://<this machine>:47321/src/bases/city-expansion/city-qa-harness/lab/` on the phone
and tap Run. The time of a frame there is update, submit and the graphics card's work one after the other, a little more
than the game would need.

## What is checked

| Check | Rule (`config.ts`) |
| --- | --- |
| draw calls, triangles | dearest of three views (aerial, gate, street), shadow pass included, the empty stage taken off: 220 / 450k on a phone, 600 / 1.8M on a desktop (OV-20's budget) |
| frame time | 95 of 100 frames within 16.7 ms while the camera looks round |
| look, for each view | the city fills enough of the picture, has grain, is not plain, burnt out or black |
| WebGL | no shader or WebGL error |
| growth | tier 5 is at least 1.2 times as wide as tier 1, or as rich in triangles |
| factions apart | no two factions share an average colour at one tier |
| same seed, next seed | the same city again; another one |
| dispose | a second city leaves no geometry or texture behind (a first may fill a shared cache) |

The look checks find a broken or untextured city. They do not say whether it is beautiful: look at the pictures.

## Cities

`factionKitSource` takes the kits in `src/bases/city-factions/`, `growingCitySource` the shell in
`src/bases/city-expansion/growth-tiers/`. The lab page finds whichever are there; the rest are reported as missing, and a
report with a missing city is never a pass. Another city, or the whole of them put together, is one object:

```ts
const mine: CityQaSource = { id: 'whole city', mount: ({ faction, tier, seed, profile }) => ({ root, update, dispose }) }
const report = await runCityQaChecks({ sources: [mine], seed: 7 })
console.log(report.passed, formatCityQaReport(report))
```

`--sources control` runs a city of bare grey boxes, a mesh each, which must fail.

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-qa-harness/city-qa.test.ts`
