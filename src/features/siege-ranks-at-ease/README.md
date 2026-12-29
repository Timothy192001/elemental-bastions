# Ranks at ease

In a base siege (Attack and Defend at the War Gate) every soldier who was not walking or striking crouched behind raised fists,
also with nobody to fight for a hundred metres, and went on so when the siege was won or lost. Now they carry themselves by
what goes on. No button and nothing on the page.

![Before (top) and now: waiting for an order, the base taken, the attack beaten off](preview.jpg)

| When | What a soldier does |
| --- | --- |
| nobody of the other side within 24 m, and no blow for 4 s | stands easy: upright, arms hanging, breathing, the weight from leg to leg, a look to either side |
| an enemy comes near, or a blow | the fists are up within a third of a second |
| the wall falls | attackers who stand cheer, and storm on |
| the siege is decided | the winners cheer (a fist, or both arms), the beaten let their fists sink and then their heads |

- **Nobody in step:** each has their own moment, pace and place in it.
- **Behind raised shields** (Shield March) nobody stands easy.
- **Nobody walks on the spot any more** when a siege ends: its clock stops there, and whoever was walking kept walking.
- **Looks only.** Reach, damage, health, orders and who wins are the siege's own and are only read. Champions and heroes stand
  as before.

## How

`crowd.ts` keeps each element's soldier as pictures in a texture. As a siege begins, a fighter of each of the two elements
stands in the figures (`poses.ts`: made from the game's own guard and its own calm stance), and the pictures are put behind
those that are there. While one soldier is drawn, the crowd's `punch` is the figure they stand in, so whoever draws them
(`ai-soldier-realism-armies`, or `Stage3` itself) blends in and out of it as of a blow.

`rules.ts` pure: who does what, and when · `poses.ts` pure: the figures · `body.ts` the fighter who shows them · `bake.ts` into
the texture · `register.ts` the plugin: `Stage3`'s `init`, `draw`, `figure` and `dispose` and `Crowd.prepare` are wrapped, and
given back · `lab/` all figures on a sheet, and the check in the built game

## What it costs

- No mesh, light, shader or draw call; about 130 bytes of garbage a picture for 120 soldiers.
- Memory: some 3.5 MB of texture for each of the two armies, taken with an element's first siege and kept.

## Limits

- Until the figures are there (a moment after the first siege of an element begins) soldiers keep the old guard.
- Only base sieges. Last Stand and the other modes keep the crowd's guard.
- The end card comes 1.3 s after the siege is decided, as before: that is how long the cheer is seen in full.
- It reads `Crowd`'s and `Stage3`'s own fields, as `ai-soldier-realism-armies` does; the test fails if they change.

## Checks

```bash
npx vitest run tests/siege-ranks-at-ease.vitest.ts     # in `npm test`
npm run build && OUT=shots/ease node src/features/siege-ranks-at-ease/lab/check.cjs   # SIDE=defender, WINNER=, SIZE=390x844
```

`npm run dev`, then `/src/features/siege-ranks-at-ease/lab/?el=water&yaw=35` draws every figure of an element (`one=fist`: close by).
