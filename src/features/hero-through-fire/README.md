# Your hero, seen through fire and smoke

Flames, smoke and dust between the camera and your hero thin out where they would hide them. Looks only: no button, nothing on the
page, no rule of a fight is touched.

![Three moments before Flame's gate, each before (left) and now](preview.jpg)

## How it works

Every flame, roll of smoke, spray and puff of dust is made of soft cards from two pools (`plume-visuals.ts`, `earth-debris.ts`).
One card is hardly in the way; when a gate burns, dozens lie over each other and are as good as a wall.

- A card's points that lie nearer to the camera than the hero, and before their body as seen from the camera, keep 5% of their
  strength. It comes back over a soft rim, so no hole is seen. What burns beside or behind the hero is as it was.
- Where camera and hero are comes from `SEE`, which `game.ts` sets each frame to make walls and trees see-through. It is off in
  filmed moments, with a pinned camera and in menus.
- `sight.ts` puts a few lines round the two shaders' own `main`. It happens behind the loading screen: no program is made in a fight,
  there is no `update`, no mesh, no light and no draw call.

`rules.ts` pure: `SIGHT` (every number) and the same sum as the shader's · `register.ts` the plugin

## Measured

`lab/check.cjs`, an attack on Flame's base as Gale at 390x844, one moment every 1.5 s of the fight at the gate. "Shows": what the
hero changes in the picture, against what they change when no card is drawn.

| | Before | Now |
| --- | --- | --- |
| Hero that shows, on average | 78% | 89% |
| At the worst moment | 34% | 62% |
| Moments with less than half | 2 of 8 | 0 of 8 |

Away from the fire nothing changes. A fight is never the same twice, so the numbers differ from run to run.

## Not covered

- The walkable base, its raid ("Defend" there) and visits: they have a renderer and pools of their own, and nothing sets `SEE`.
- Effects that are not cards of these two pools: rings on the ground, a turret's stream, the shapes of a move.

## Checks

```bash
npx vitest run tests/hero-through-fire.vitest.ts     # runs in npm run test:features
npm run build && OUT=shots/fire node src/features/hero-through-fire/lab/check.cjs   # its head says the rest
```
