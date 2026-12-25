# Hero hood and robe cloth

The robe of the hero at home (the walkable city, its walls in "Defend", visits), seen from close by. Looks only: no button,
no setting, no bone, no clip and no walk is touched, and nothing outside this folder was changed.

| What | How |
| --- | --- |
| Weave | Threads of about 2 mm over and under each other on robe and hood, drawn in the shader; gone before they are smaller than two pixels, so they do not shimmer |
| Folds | Valleys are darker and deeper in colour, ridges a little paler: worked out once from the robe's own shape; soft flutes down the skirt |
| Trim | Stitches that lie on the ribbon. Tide, Flame and Gale have theirs painted: they get relief. Stone's ribbon is plain: it gets a thread of its own |
| Hem | Up to 2 cm at a walk, outwards only (no leg comes through) and still under the sash ends; hardly any while standing, none with Reduce Motion |

| File | |
| --- | --- |
| `register.ts` | The plugin: wraps `BaseHero.update` and `dispose` |
| `rules.ts` | Every number, the folds and the sway (pure) |
| `cloth.ts` | The two materials (`coat`, `trim`) and the attribute `aHhcd` |
| `lab/` | The heroes alone on a floor, and pictures of them |

**Cost:** no picture, mesh, draw call or light. The hero is dressed at the first pose, before the city compiles its shaders.
The body's shapes are shared, so the attribute (4 bytes a point) is made once a fighter.

**Others on the same cloth.** The wardrobe's dyes and the city's materials add to these shaders too, in any order. If one of
them puts an older shader back, this one is sewn on again with the next frame.

**Limits:** matches have fighters of their own and are left alone. Shadows on the ground do not show the sway.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-hood-cloth-detail/hero-hood-cloth-detail.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. Pictures, with `npm run dev` running:

```bash
BEFORE=1 SPEED=1.4 OUT=/tmp/robe-cloth node src/features/hero-hood-cloth-detail/lab/shots.cjs
```
