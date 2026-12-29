# Siege engine timber

The rams and trebuchets of a siege are hewn oak, forged iron, rope and dyed cloth. They were plain brown blocks with a bright
panel, on wheels that did not turn. Attack and Defend at the War Gate, and the raid on the walkable city. No button, nothing on the
page; how an engine rolls, strikes, throws and breaks is `siege-ram-catapult`'s and is not touched.

![A ram and a trebuchet before (left) and now, and below each side's own](preview.jpg)

| | |
| --- | --- |
| **Ram** | a roofed carriage with rafters and braces; a whole trunk, banded, that swings on its ropes (their tops slid along the beams) |
| **Its roof and head** | the side's own: shingles and a dressed block (Stone), wet hides and a prow (Tide), riveted plates and a flanged spike (Flame), sailcloth and a beak (Gale) |
| **Trebuchet** | trestles with iron shoes, a winch with hand spikes, a trough, an arm that thins to a leather cup, a chest of stones for its weight |
| **Colours** | a hanging and pennants in the side's dyes; each side's wood is weathered its own way |
| **Moving** | wheels turn by just the ground they cover, and back a little as the ram is shoved off by its own blow |
| **Broken** | one wheel comes off, the rest lean, all of it falls and sinks as before |

## How

- `rules.ts` pure: colours, where wheels and ropes are · `shapes.ts` the shapes, from the walkable city's building kit
  (`src/bases/city-details/modular-buildings`) · `dress.ts` puts them on · `register.ts` the plugin
- `dress.ts` lays itself over `EngineLooks`'s `engine`, `update` and `dispose`. The engines' five instanced meshes get a new shape and
  the kit's shared wood; iron and cloth are meshes of their own that read the same list of places. Wheels and ropes, once part
  of the blocks, are placed after each engine from where it was drawn. It reads private fields (`rams`, `trebs`, `body`): if they
  change the test fails, and in the game the engines stay blocks and the console says so.
- It gets along with whoever else lays themselves over the engines (`siege-strike-marks`), in any order.

## Cost

A ram is about 7,000 triangles and a trebuchet 6,600 (it was 1,000), under 60% of that on Low. 15 to 18 draw calls more
with both kinds on the field (about 8%; Medium, attacking Flame, shadows included), and 3 to 5% more triangles. No picture, light or shader of its own: the kit's surfaces are made behind the loading screen for the Citadel.

## Checks

```bash
npx vitest run tests/siege-engine-timber.vitest.ts     # runs in npm run test:features
OUT=shots/engines node src/features/siege-engine-timber/lab/sheet.cjs     # by themselves, no build needed, 5 s; its head says the rest
npm run build && OUT=shots/engines node src/features/siege-engine-timber/lab/check.cjs   # the built game
```
