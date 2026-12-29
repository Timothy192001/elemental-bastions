# Waist sash of real cloth

The hero's sash was one flat strip in one bright colour. Its material took no light at all, so at the hip of every hero, in
every mode, hung a glowing red, blue, green or yellow plank that ran straight through the legs. Now it is a knot and two
tails of folded, dyed cloth that take sun, shade and shadow like the robe beside them.

![The old strip (top) and the cloth](preview.jpg)

| | |
| --- | --- |
| Shape | a wound knot on the belt, two tails of 72 and 55 cm, gathered at the knot and opening into folds, hems cut on the slant |
| Dye | crimson and gold (Flame), blue and pearl (Tide), moss and ochre (Stone), saffron and cream (Gale): a trim with stitches down both edges, a woven band over the hem in each faction's own pattern |
| Light | the fighters' own cloth light (`dressGear`): sun, shadow, the ground's colour, scorch and damp marks, the hit flash, the fade |
| Legs | thighs, shins and the seat push it aside at once; it comes back in its own time |

Looks only: no button, nothing on the page, no clip, stride or speed touched. For the player's hero, in the walkable base and
in matches, as before.

## How it fits in

`astra-ref-ribbon-speed` made the strip and works out how it swings: the wind, the stream of a sprint, a turn. That stays as
it is. `Ribbon.step` and `Ribbon.dress` are wrapped; this feature lays its cloth along the same chain and hides the strip. It
hangs in the strip's own group, so it comes, goes and changes scenes with it. Switched off, the strip is back.

| File | |
| --- | --- |
| `rules.ts` | Every number and dye (pure) |
| `tails.ts` | The shape, frame by frame, in fixed arrays (pure) |
| `picture.ts` | The cloth's picture, 64 x 256, made once an element (pure) |
| `register.ts` | The plugin: material, wrapping, giving back |
| `lab/check.cjs` | The built game: PASS / FAIL, and pictures of both |

**Cost:** one draw call where there was one, about 700 triangles, one material for every body the hero has (its shader is made
behind the loading screen). In the sun's shadow it is drawn once more.

**Limits:** only the middle lines of the tails are kept clear of the legs, so an edge can still touch the robe. Foes and
soldiers have no such sash, as before.

## Checks

```bash
npx vitest run tests/hero-waist-sash.vitest.ts
npm run build && SIDE=water OUT=/tmp/sash node src/features/hero-waist-sash/lab/check.cjs   # WHERE=city: the base
```
