# Spires of broken rock

When Stone's power breaks out of the ground (Awakening, the ultimate, a grab, the Surge strike), what came up was a smooth pyramid.
Now it is a crag: stepped beds, broken corners, a split-off top, and shards that came up with it. No button, nothing on the page;
who is hit, and when, is not touched.

![Going into Awakening on a phone: before (left), now (middle), and now together with `stone-moves-rock` (right)](preview.jpg)

## How

- `shape.ts` (pure): the spire, 301 triangles (the game's spike has 60; at most 16 stand at once, and the rings of small ones). No
  wider and no higher than the spike it stands in for. Its facings are worked out for the height it is drawn at.
- `register.ts`: gives that shape to the game's two spike meshes, once, when the game is built. They keep their material, so no
  shader is added.

Nothing runs in a frame.

## Limits

- The rock's surface is not touched here: the rows of dots and dark lines on it belong to `stone-moves-rock` (PR #658).
- `siege-trap-looks`, `siege-tower-traps` and the base's traps build their own spikes and keep their shape.
- Checked in a software-rendered browser at 844x390 and 390x844, not on a phone.

## Checks

```bash
npx vitest run tests/stone-spires.vitest.ts     # runs in npm run test:features
npm run build && OUT=shots/spires node src/features/stone-spires/lab/check.cjs     # its head says the rest
```
