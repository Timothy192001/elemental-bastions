# Awakened fighters stay in sight

Awakening is the biggest moment of a fight, and it stood the hero in a glowing glass bell on a neon ring. Stone's hero could not be
seen in it at all. Now the element itself goes round the body, and the fighter is seen.

![Stone, Tide, Flame and Gale awakened, each before (left) and now](preview.jpg)

| Share of the hero covered, Duel at 844x390, three cameras (the game's own, behind, before) | before | now |
| --- | --- | --- |
| Stone: broken rock held off the ground, which cracks | 86, 86, 64% | 9, 10, 2% |
| Tide: four strands of running water, ripples round the feet | 56, 68, 90% | 11, 21, 19% |
| Flame: fire at the hero's back, embers on the ground | 74, 46, 56% | 12, 14, 12% |
| Gale: streaks of wind that come and go, dust drawn round | 63, 60, 56% | 12, 13, 18% |

- **Looks only.** How long an Awakening lasts, what it does and costs, its shock, echoes and dash trails are the game's. No button,
  nothing on the page, no light, no bone, no sound.
- **Everybody** who awakens, in every mode that has it (Duel, Trial, Combat Depth), at most four at once, as before.
- It still swells in, breathes, flares with each blow and flickers in the last two seconds: the game's `auraLevel` says how strong it is.
- What is round a running body trails behind it. With Reduce Motion it goes round slowly.

## How

- `register.ts` stands beside `AwakenRunner` (`src/game/awaken-run.ts`): after its `update` it reads where each awakened body is,
  hides the bell and the ring, and lays out the element. The loose flames of a body of Flame come off behind it, seen from the camera.
- `looks.ts` draws. Water is the game's own running water (`strandBatch`); rock, wind, flame and ground have small shaders, lit by the
  same sun as the water. Only the far wall of the flame is drawn, so a body always stands before its fire.
- `rules.ts` holds the numbers.

## Cost

Two draws while somebody is awakened, as before. The five meshes are in the scene from the start, empty, so none of their shaders is
made in a fight. No more garbage a tick than without it (the test measures both).

## Checks

```bash
npx vitest run tests/awakened-in-sight.vitest.ts     # in `npm test`
npm run build && EL=earth OUT=shots/awakened node src/features/awakened-in-sight/lab/check.cjs   # its head lists what it takes
```
