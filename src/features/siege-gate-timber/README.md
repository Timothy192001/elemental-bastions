# The siege gate's timber and iron

Every base siege (Attack and Defend at the War Gate) is fought at the gate, and it was its plainest thing: doors of flat brown
blocks under pale bands, a portcullis of grey sticks, a winch with bright cubes for handles in the middle of the defender's view.

| | |
| --- | --- |
| **Doors** | twenty planks with their edges taken off, iron bands with a bolt through every plank, iron down the edges and along the foot |
| **Portcullis** | the same bars, dents and gaps in forged iron that rusts from below and shines where it was struck; its chains have links |
| **Gantry** | hewn beams, braces lapped and bolted, collars, grooved sheaves, a drum with rope on it |
| **Winch** | two trestles, bearings, a toothed wheel with its pawl, rope on the drum, hand spikes worn dark. No coloured cubes |

Each side has wood of its own: grey-brown oak (Stone), wood the sea has dried (Tide), sooty wood (Flame), honey-coloured (Gale).

![Before (left) and now](preview.jpg)

- **Looks only.** The doors are as wide, high and deep as they were, the portcullis's corners are where they were. How the gate opens,
  falls, wears and breaks, and what it stops, are not touched.
- **No button, nothing on the page, no light, no picture of its own:** the surfaces are the city building kit's, which the siege's keep
  (`siege-citadel`) has already loaded.

## Files

- `rules.ts` (pure): measures, colours, the chains' links. Every number.
- `shapes.ts`: the triangles, from the kit's pieces (`MeshKit`). `forge` gives the portcullis's own leaves a surface.
- `dress.ts`: puts them in the place of the blocks. The meshes stay the ones the siege and `ov83-gatehouse-portcullis` made, so whatever
  moves, hides or breaks them still does; the iron hangs on them as a second mesh.
- `register.ts`: the plugin. Wraps `SiegeWorld`'s `buildWalls` and `dispose`, and the portcullis looks' `place`, `update` and `dispose`.

The boards that stand for flags stay on the gantry, at their size: `siege-woven-banners` finds them by it and hangs its cloth there.
`siege-gate-marks` goes by the doors' own `scale.y` and `position.y`, which stay the siege's.

If the shapes cannot be made, the siege keeps its blocks and the console says so.

## Cost

About 8,200 triangles (2,600 on Low), and up to 8,000 in links while the portcullis is down. Three more draw calls
(four with the links, less the four boxes that stood for chains). Its shaders are made behind the loading screen. It runs only while the
portcullis moves, and leaves next to nothing behind.

## Checks

```bash
npx vitest run tests/siege-gate-timber.vitest.ts
OUT=shots/gate node src/features/siege-gate-timber/lab/sheet.cjs     # the gate by itself, no build needed, 15 s; VIEWS, DOWN, WEAR, OPEN, FACTIONS, BEFORE=1
npm run build && OUT=shots/gate node src/features/siege-gate-timber/lab/check.cjs   # its head says SIDE, OWN, FOE, SIZE, QUALITY, ROOT, BEFORE
```
