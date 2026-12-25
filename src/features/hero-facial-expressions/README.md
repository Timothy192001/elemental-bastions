# hero-facial-expressions

A living face for the hero, in the walkable city, the wardrobe and in fights.

| | what shows |
| --- | --- |
| always | a blink every 3-5 s (0.27 s, the lids and lashes roll over the eyeball); eyes that wander a little and never stand quite still; a sharper light on the cornea |
| at ease | brows let go of, lids a little heavy, the mouth not hanging |
| fighting, casting, blocking, a foe within 9 m, a wave at the walls | brows drawn together, eyes narrowed, lips and jaw set; lets go 1.6 s after the last of it |
| struck | a wince of a quarter of a second and a startled blink |
| won | one corner of the mouth goes up more than the other |
| felled | eyes shut |

## How

The game's heroes are character-forge's fighters, sculpted by `src/game/hero-face.ts` and lit by `src/game/hero-skin.ts`.
They have no bones and no morph targets in the face, and five sets of proportions.

- `face-shape.ts` (pure): measures the drawn head (the opening of each eye column by column, the line where the lips meet)
  and works out sparse offsets for eleven channels: lids, brows, corners of the mouth, jaw, the eyes' turn. Once a kind of
  fighter, about 50 ms.
- `mood.ts` (pure): which mood, how fast, the blinks and the gaze. On the body's own clock, seeded.
- `hero-face.ts`: one hero's own places and normals over the geometry they share with everybody, for each level of detail.
- `register.ts`: the plugin. No hook hands out the hero's body, so `BaseHero.update` / `dispose`, `CaptainAnimator.update`
  and `CaptainLod.set` are wrapped while the feature is on, and put back when it goes.

**What it does not touch:** bones (so no stance, lean or proportion), shaders, materials' programs, textures, triangles,
draw calls. The only material values it changes are the hero's own eyes' `clearcoat` and `clearcoatRoughness`, put back
afterwards. The highlight painted into the iris (`hero-skin.ts`) stays and turns with the eye.

## Limits

- The hero's face only: in a match the foe's stays as it is. In a visit up to four heroes have one.
- The samurai in `public/models/rigged` have a face of their own (`FaceRig` in `captain.ts`) and are left alone.
- There is no inside of a mouth on these heads, so nobody opens it.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-facial-expressions/hero-facial-expressions.test.ts
```

With `npm run dev` freshly started:

```bash
PART=city FACTION=stone OUT=/tmp/faces node src/features/hero-facial-expressions/lab/check.cjs
```

```bash
PART=fight FACTION=flame OUT=/tmp/faces node src/features/hero-facial-expressions/lab/check.cjs
```
