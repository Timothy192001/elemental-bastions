# Depth on the horizon beyond the base

The land between the outer city's wall and the mountains was empty. Now it is a country: four long aqueducts, four
citadels far out, watchtowers, banners on their walls and masts, clouds that drift between them, and haze that thickens
toward the ground. Round the outpost, the Giant City, "Defend" and visited bases. No button, no setting, nothing on the
page, and nothing outside this folder was changed.

![Gale: the yard, from above, from the wall, Defend](preview.jpg)

| | Towers | The aqueducts carry |
| --- | --- | --- |
| Flame | square, steep red spires | molten rock, a bright line day and night |
| Tide | round, blue cones with a crystal on top | meltwater |
| Stone | square, toothed, a low roof within | water |
| Gale | round, two roofs with far eaves | water |

- It really stands there (165 to 400 m out), so it shifts against the mountains and the roofs as one walks.
- `city-skyline-vistas` paints the mountains behind it and `open-starter-courtyard` builds the houses before it. The
  aqueducts are kept low enough that the craters and peaks still show over them.
- Light, colour of the air and clock are the sky dome's own uniform objects, and the fog is the scene's: every hour,
  faction and weather is right by itself. At dusk the far windows light up.
- With "Reduce motion" nothing drifts or beats.

## Files

`register.ts` when · `rules.ts` pure: looks, and where all of it stands · `shapes.ts` pure: the triangles ·
`horizon.ts` the four meshes and their shaders

## What it costs

Four draw calls (stone, banners, haze, clouds), 10,000 to 20,000 triangles, no light, no shadow, no texture of its own, and
no work in a frame. On Low: fewer towers, half the clouds, coarser arches. The shaders are compiled with the city's own,
behind its loading page. The arenas do not have it.

## Good to know

- The city is reached by wrapping `CityWorld.build`, as other city features do. It frees itself when the city takes it out
  of its scene.
- `SITE.wall` in `rules.ts` repeats where `open-starter-courtyard` puts the outer wall; the test holds everything clear of it.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/base-sky-horizon-depth/base-sky-horizon-depth.test.ts
npm run build    # then pictures, with the script of the vista behind it:
FACTION=flame WHAT=city,defend TIME=night OUT=/tmp/horizon node src/features/city-skyline-vistas/lab/shots.cjs
```

The test is **not in `npm test`** yet: `package.json` is not this folder's to edit (AGENTS.md).
