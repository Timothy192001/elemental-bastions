# Fighters leave themselves behind

Whoever slips out of a combo (Dodge, pressed while a blow still has hold of them) is gone and leaves something standing in their place
for a second. A perfect dodge leaves an after-image. Both were a capsule with a ball for a head. Now they are the fighter: their own
body, in their own clothes, in the pose they were in at that moment.

![Before (top left) and now: Stone, Flame, Tide and Gale as they are left and as they go; bottom left, the after-image of a perfect dodge](preview.jpg)

| Who | What stays | How it goes |
| --- | --- | --- |
| Stone | a statue | cracks, and falls down in lumps |
| Flame | a burnt shell, embers in its cracks | burns away from the feet up |
| Tide | a body of water | slumps into a puddle |
| Gale | a body of wind | wound up and torn into strands |
| a perfect dodge | an after-image in the element's colour | fades |

- **Who:** you, your opponent and other full fighters, wherever the game has these two moves.
- **Looks only.** When it comes, where, and for how long (1 s and 0.3 s) are the game's own (`src/game/evade.ts`). Nothing on the page.
- **Low quality** has a puff of smoke in place of the first four, as before; the after-image is there on every setting.
- **A fighter who is not drawn as a full body** at that moment leaves nothing.

## How

`EvadeVisuals` (`src/game/evade-visuals.ts`) goes on as it was, but its plain shapes are hidden. As it puts one down, `bodyAt` finds the
drawn body of whoever stood there, and `Decoy` draws the same meshes once more with a copy of their bones. No vertex is worked out on
the processor, and nothing is made in a fight.

- **One shader for all five** (`skin.ts`), made behind the loading screen; they differ by uniforms. It is drawn in a single pass and throws
  its shadow with the back faces, or three.js would make further shaders in the middle of a fight.
- **Cost:** up to 11 draw calls and about 60,000 triangles for the second that one stands there; nothing otherwise.

```bash
npx vitest run tests/true-decoys.vitest.ts
npm run build && EL=earth OUT=shots node src/features/true-decoys/lab/check.cjs
```
