# Your back to a boulder in a siege

In a base siege (Attack and Defend at the War Gate) the camera took every boulder for a wall and stopped before it. With one right
behind the hero that put it over their head, looking straight down: a head, the soil, and nothing of the fight. Now the camera
keeps its distance, and the boulder is left out of the picture while it is in between.

![Before (top) and now, at a rock of the middle road, a ridge and a rock before the gate](preview.jpg)

- **Every rock and ridge of the field,** from any side. Walls, houses, the wagons and what else is solid stop the camera as before.
- **What a boulder does is untouched:** it stops the hero, soldiers and shots as ever. Its shadow stays on the ground.
- No button, nothing on the page. Looking about by hand tips and turns the view as before.

## How

| File | What |
| --- | --- |
| `rules.ts` | Pure: which circles are rocks (`isRock`), where the eye stands (`step`), which rocks go (`left`) |
| `cut.ts` | Two shared uniforms and a few lines in the shader of `siege-field-boulders` |
| `register.ts` | The plugin: comes in after the game has placed its camera (`AudioBus.setListener`), as `claude-ref-action-camera` does |

- The distance and the tip it keeps are the game's own, as last seen with nothing in the way.
- A rock goes as a whole, never in slices: the shader asks each stone's own middle. So there is no list and no limit to how many.
- The shader is changed while the siege is built, so none is made in the fight. No new mesh, light or draw call.
- If the boulders of `siege-field-boulders` are not there, the camera stays the game's own.
- It steps aside for a cutscene, a filmed moment (an Ultimate, the last blow) and a pinned camera (photo mode).

## Limits

- Base sieges only: not the raid on the walkable base, the arena or the other modes.
- Stakes, tents and engines are other features' and are drawn as before, also where the camera now stands.

## Checks

```bash
npx vitest run tests/siege-back-to-rock.vitest.ts   # in `npm test`
npm run build && SIDE=attacker EL=flame FOE=stone node src/features/siege-back-to-rock/lab/check.cjs
```
