# What the wind lifts

When a Gale fighter's gust sweeps the ground, it lifts what lies there: blades of grass off turf, small crumbs of the ground's own
colour off paving, clay, soil and ash. Before, it threw bright green pebbles everywhere, on the paved arena too.

![Gusts on open grass, before (top) and now](preview.jpg)

- **Who:** the fighters whose Gale moves are drawn by `AirVisuals`, such as a Gale opponent in a Duel and the captains of the open
  field. The player's own moves in a Duel or a siege are drawn by other code and are not touched.
- **Looks only:** as many pieces as before (none off planks), thrown as hard. No button, mesh, light or shader is added.
- **Not touched:** the red and gold leaves, the dust, the wind lines.

## What was wrong

`AirVisuals.bit`, "a bit of cut grass", used the particle of Stone's blows: a chip of rock 7 to 15 cm across, painted one of three
light greens. It never asked what ground it was on.

## How

- `rules.ts` (pure): what each ground gives, and a blade's colour, a third of it that of the ground it grew on.
- `register.ts`: stands in for `AirVisuals.bit`. The ground is the one the footsteps and the dust of the boots go by
  (`foot-kick.ts` `groundOf`), asked once for each patch of 1.5 m. A blade is the leaf Stone's own moves throw up with the soil.

## Limits

Open water counts as the ground beside it, for the plugin has no way to ask the water.

## Checks

```bash
npx vitest run tests/gale-lifted-ground.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/gale-lifted-ground/lab/check.cjs   # AT=0,-24 SIZE=390x844
```
