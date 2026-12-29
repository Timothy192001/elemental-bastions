# The country round a siege

The field of a base siege (Attack and Defend at the War Gate) ended in a box: a straight dike with a level top all round it, nothing at
all behind that, and then a flat grey cut-out of a wood. One saw it in every picture of every siege. Now the field lies in a valley.

| | |
| --- | --- |
| **The valley's sides** | rise from 84 m either side of the middle road, closer at the attackers' camp, in the field's own grass and earth |
| **The hills** | 25 to 85 m high all round, no two backs alike, in front of the defender's far mountains |
| **The woods** | about 4,800 trees: groves on the slopes, woods with clearings on the hills, a wood at the camp's back |
| **Each faction's own** | autumn oaks (Stone), dark spruce (Tide), scorched reds (Flame), pale gold and green (Gale), whoever defends |

- **Looks only.** Roads, solid things, orders, damage and times are not touched. Nobody can go there: the hero is held to x +-59.4 and z -172.4
  (`Stage3.update`), and the new land begins outside of that.
- **No button, nothing on the page, no light, nothing stepped in a frame.**

## How

- `plan.ts` (pure): the heights, the woods, the colours. Every number.
- `looks.ts`: the shapes and three materials.
  - The land wears the field's own ground material (the same patch, its painting carried on as in a mirror), so there is no seam where it comes out
    of the floor. On top of that the far haze of `backdrop.ts`: with the field's fog alone the hills were white.
  - Trees within 58 m of the floor have the game's own crowns of leaves; behind that a tree is one solid shape (106 triangles, 11 to 20 from 118 m), a
    sector's wood one draw.
- `register.ts`: `Stage3.init` and `dispose` and `SiegeWorld.setTier` are wrapped.
  - The field's ground is *drawn* lower where the country covers it, the dike with it. `heightAt`, which everybody walks by, still has the dike.
  - So that nobody is seen walking on a dike that is gone (the last ranks of the walk-up start there), the siege's `surfaceAt` tells the new ground.
  - Trees, bushes and grass that stood out there are lifted on to the slope. All of it is put back when the siege goes: a rematch uses the same field.

## Cost

Stone's field on Medium, same views before and after (`lab/check.cjs` prints them): 9 to 18 more draw calls and 27,000 to 57,000 more
triangles (3 to 5%). Loading took the same time. Three shaders, made behind the loading screen. Low draws half of the far trees, Medium 80%.

## Checks

```bash
npx vitest run tests/siege-far-country.vitest.ts
npm run build && OUT=shots/country node src/features/siege-far-country/lab/check.cjs   # its head says SIDE, OWN, FOE, SIZE, QUALITY, ROOT, BEFORE
```
