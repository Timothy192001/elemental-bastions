# Field boulders

The rocks and ridges along the roads of a base siege (Attack and Defend at the War Gate) look like stone. They wore the shader of
the thrown rocks, whose beds and quartz veins are drawn for a stone of half a metre: on a boulder five metres wide they were black
contour lines, white squiggles and rows of glittering gold dots. No button, nothing on the page; the siege's rules are not touched.

![The same three views before (top) and now](preview.jpg)

| | |
| --- | --- |
| **Shape** | blocks split along flat faces, with stepped beds and worn rims; three shapes, turned and sized each its own way |
| **Surface** | two of the game's scans over each other, laid on from three sides: a cliff's cracks and relief, a boulder's grain up close |
| **Weather** | the defender's country: moss (Stone), frost (Tide), soot and ash (Flame), blown sand (Gale); soil splashed up the foot |
| **Foot** | loose stones where they fell; the thin bright line between a rock and its shadow is gone |
| **In the way** | a rock between the camera and the hero opens a hole, as walls and rocks do in every other mode |

They stand where the siege put its rocks, as wide and as high. Where a body or a shot stops is as it was.

## How

- `register.ts` lays itself over `Stage3`'s `init` and `dispose`: it finds the siege's two rock meshes, reads their places back from
  their matrices (`rockAt`) and hides them. It reads private fields (`h`, `world.root`); if they change the test fails, and in the
  game the siege keeps its old rocks and the console says so.
- **Why the dots came:** the old relief takes its slope from how much the height differs from one pixel to the next (`dFdx`). At a
  seam that is a jump, and every second pixel along it faces the sun. Here every slope is read from a mipmapped picture.
- A side is brought half the way to its circle (`BOULDER.round`), so nobody stops at thin air beside a deep split.
- The sunlit side casts the shadow (`shadowSide`): cast by the far side, the ground right beside it stayed lit.

`shapes.ts` pure: the sculpting · `rules.ts` pure: places, weather · `looks.ts` material and meshes · `register.ts`

## What it costs

Attacking Stone on Medium, two fixed views: 11 and 14 draw calls and 72,000 and 112,000 triangles more, shadows included (9% and
12%). Low cuts the boulders coarser. One program, made behind the loading screen; no light; nothing runs in a frame. One picture
is held a second time (the cliff's relief, about 5.6 MB on the card), for the ground keeps its own to itself.

## Limits

- Base sieges only. The raid on the walkable city has none of these rocks. The Earth moves' own stones look as before.
- Checked in a software-rendered browser at 844x390 and 390x844, not on a phone.

## Checks

```bash
npx vitest run tests/siege-field-boulders.vitest.ts     # runs in npm run test:features
npm run build && OUT=shots/boulders node src/features/siege-field-boulders/lab/check.cjs   # its head says the rest
```
