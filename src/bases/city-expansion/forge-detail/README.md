# Blacksmith Forge (EB OV-13)

A walk-in smithy for a faction's base: open hearth, a smith at work, the player's own gear on the racks, and a Forge
panel that pays in Gold and Essence. Everything is made in code; nothing outside this folder is changed.

```ts
import { createBlacksmithForge, forgePlacement, triggerForgeSparkBurst } from './bases/city-expansion/forge-detail/index.ts'

const forge = createBlacksmithForge({ faction, seed, ...forgePlacement(layout), host: { read, write } })
scene.add(forge.group)
// each frame
forge.update(dt, { x: player.x, z: player.z })
// leaving the base
forge.dispose()
```

- `faction`: `'stone' | 'flame' | 'gale' | 'tide'`. `seed`: clutter, roof and shades; the same two always give the same forge.
- `host`: `read()` gives the Blacksmith's `Bench` (faction, workshop level, Gold and Essence, items) and `write(bench, order)`
  gets it back once an order is paid. Pieces, prices and refusals are `src/bases/blacksmith`'s. Without a host the forge
  keeps a bench of its own.
- `prompt`: an element for the forge's own prompt with E / Enter. Leave it out where the base's walker has prompts, give
  that `forge.interactionPoint()`, and call `forge.open()`.
- `colliders()` for the walker; `showcaseView(aspect)` is a camera for the open panel (plinth beside the sheet).
- `onStrike`, `onQuench` for sounds (no sound of its own), `onForged`, `onOpen`, `onClose`.
- `quality: 'low'` on phones (left out: by the pointer). `smith: false` saves the one skinned body; the anvil is then silent.

| File | |
| --- | --- |
| `plan.ts` | pure: where things stand, colliders, the smith's round (7 blows, water, fire) |
| `bench.ts` | pure: which tier hangs where, orders |
| `surfaces.ts` | painted colour / normal / roughness pictures per faction, shared between forges; firelight and coals |
| `shapes.ts`, `smithy.ts`, `gear.ts` | the shapes: building and tools, and 36 pieces in five tiers each |
| `fx.ts` | flames, embers, sparks, steam and smoke: one pool, one draw call, no allocation |
| `smith.ts` | the faction's fighter as smith: arms and legs solved to the tools, elbows never straight |
| `panel.ts`, `styles.ts` | the Forge panel (`ebfd-`) |
| `forge.ts` | all of it as one module |

The hearth's light is a term in the forge's own materials, not a `PointLight`: a real light would make every material in
the base compile again.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/forge-detail/forge-detail.test.ts
```

With `npm run dev` running: `lab/` is a page to walk about in (`/src/bases/city-expansion/forge-detail/lab/?faction=tide&seed=1`),
`node src/bases/city-expansion/forge-detail/lab/check.cjs [out]` plays it on a phone, upright and on a desktop, and
`lab/shots.cjs <out> <faction>` takes pictures.
