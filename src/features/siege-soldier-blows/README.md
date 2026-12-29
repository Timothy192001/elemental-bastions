# Soldier blows

In a base siege (Attack and Defend at the War Gate) every soldier of both armies used to throw the same punch, over and over.
Now they fight with their element's whole chain, the five blows the hero has: punches, kicks and the finisher. No button and
nothing on the page.

![Three Flame and three Stone soldiers at their blows: before (top two rows) and now](preview.jpg)

| Role | Strikes with |
| --- | --- |
| Vanguard | the whole chain in order, from the first blow to the finisher |
| Shieldbearer | short hand blows and a kick |
| Ranged | the hands only |
| Breacher | the heavy end of the chain: the second kick, a cross, the finisher |

- **Neighbours are at different places in it**, so a rank never strikes as one.
- **A blow takes as long as the hero's** (0.34 to 0.92 s). It always took 0.6 s before.
- **Who walks on, is hit or falls leaves it**; a blow is never cut off for the next one.
- **Looks only.** When a blow counts, what it does, reach, health and who wins are the siege's own and are not touched.
- Champions and the hero fight as before.

## How

`crowd.ts` keeps each element's soldier as pictures in a texture, with one blow in it. As a siege begins, behind the loading
screen and in the walk-up, a fighter of each of the two elements strikes the five blows as the hero does, and their pictures
are put behind the ones that are there. While one soldier is drawn, the crowd's `punch` is the blow that soldier is at. So whoever
draws them (`ai-soldier-realism-armies`, or `Stage3` itself) blends in and out of it as before, and what is put in their fists
goes by the same pictures.

## What it costs

- No mesh, light, shader or draw call.
- About 1 KB of garbage a picture for 120 soldiers all striking (`tests/siege-soldier-blows.vitest.ts`).
- Memory: some 3 to 4 MB of texture for each of the two armies, taken with an element's first siege and kept. The
  other elements stay as they are.

## Files

`rules.ts` pure: who strikes with what, and how long · `turns.ts` whose turn it is with which blow · `striker.ts` the fighter
who shows them · `bake.ts` into the crowd's texture · `register.ts` the plugin: `Stage3`'s `init`, `draw`, `figure` and
`dispose` are wrapped, and given back · `lab/check.cjs` the built game

## Limits

- What the ranged throw still leaves as the blow begins, not from the hand as it opens (`match.ts`).
- Only base sieges. Last Stand and the other modes keep the crowd's one punch.
- It reads `Crowd`'s and `Stage3`'s own fields, as `ai-soldier-realism-armies` does; the test fails if they change.

## Checks

```bash
npx vitest run tests/siege-soldier-blows.vitest.ts
npm run build && OUT=shots/blows node src/features/siege-soldier-blows/lab/check.cjs   # SIZE=390x844, SIDE=defender
```
