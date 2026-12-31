# Whole legs for soldiers further off

In a base siege every soldier more than a few metres from the camera had boots that stood apart from the body: the shin was
missing, and the ground showed between boot and robe. Now the leg is whole. Nothing on the page, no setting.

![Behind the hero in an Attack siege as Flame, 390x844: before (left) and now](preview.jpg)

## What was wrong

A soldier further off is a lighter copy of the near one (`src/game/lod.ts`): corners inside the same cube become one, and a
triangle whose corners become one is left out. For this copy the cubes are 45 cm wide and a shin is 12, so most of the shin went.
The copy was meant for 20 to 40 m. In a crowded siege it starts much closer (`src/bases/perf/near-band.ts`), and for the ranks
of an Attack siege at 8 m (`LIVING.detail`), only a few steps in front of the hero.

How much of the leg was missing, 20 to 40 cm above the ground, seen from six sides in the stance (built game):

| | Flame | Gale | Tide | Stone |
| --- | --- | --- | --- | --- |
| before | 46% | 35% | 17% | 5% |
| now | 0% | 0% | 1% | 0% |
| triangles of a far soldier, before | 1,605 | 1,456 | 1,781 | 1,838 |
| now | 1,710 | 1,611 | 1,904 | 1,904 |

## How

Both copies number the same corners. `legs.ts` (pure) takes the near copy's triangles up to 40 cm above the ground and the far
copy's above that, for every part but the robe. `register.ts` does it once a part, when it joins the crowd behind the menu. No new
corners, materials, shaders or draw calls, and nothing in a frame.

It works for every crowd soldier (sieges, Last Stand, the horde, large armies), and for the simple shapes of the ranks far down
the field, which are made from the same copy.

## Limits

- The swinging hem of the far robe is as rough as before.
- The right place for this is `crowd.ts`, with a smaller cube for the legs. It is a feature because features do not edit shared files.
  Once that is done, the test fails on purpose ("the fault this feature is for") and this folder can go.

## Checks

```bash
npx vitest run tests/soldier-whole-legs.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/soldier-whole-legs/lab/check.cjs   # OWN, FOE, SIZE=844x390, ROOT=<an older build>
```
