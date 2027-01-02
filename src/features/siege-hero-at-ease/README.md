# Hero at ease

In a base siege (Attack and Defend at the War Gate) the soldiers stand easy while nobody of the other side is near
(`siege-ranks-at-ease`). The hero in the middle of the picture went on crouching behind raised fists, alone on an empty field and
all through the wait on their own wall. Now they stand as they do at home, tall and with their arms hanging, until there is a reason not to.

![Before (top) and now](preview.jpg)

| When | What the hero does |
| --- | --- |
| no living enemy within 24 m, no fighting for 4 s, 1.4 s on the spot | the fists come down in 0.8 s, the boots step in under the hips one after the other |
| an enemy within 24 m (they are forgotten past 29 m) | the guard is up within 0.3 s |
| a step, a jump, a blow, a skill, Block, Dodge, a hit | that, at once; the arms are there within 0.12 s |
| the siege is decided | at ease, whoever is near |

- **Looks only.** No button, nothing on the page. Speed, reach, damage and orders are not touched, and a run is the run it was.
- **Only the player's hero, only in a base siege.** Duel, Last Stand and the other modes keep the guard, as do champions.

## How

- `rules.ts` pure: when, and every number. The distances are the soldiers' own (`EASE` in `siege-ranks-at-ease/rules.ts`).
- `register.ts` finds the hero's body and tells the motion library `calm`, the stance of the Base (`calm-stance.ts`), for as long as
  they stand at ease. The library does the footwork. `CaptainState.calm` stays as it was, for features take that to mean the Base.
- `arms.ts` pure: carries the arms over. The library sets hanging arms clear of the robe in a single tick, which jerked a
  forearm by up to 50 degrees; now no joint turns more than about 6 degrees a tick on the way down.

## What it costs

No mesh, light, shader or draw call. No measurable garbage a tick in the test; the field is looked over three times a second.

## Checks

```bash
npx vitest run tests/siege-hero-at-ease.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/siege-hero-at-ease/lab/check.cjs   # SIDE=defender OWN=tide SIZE=390x844
```

Looked at in a software-rendered browser, not on a phone.
