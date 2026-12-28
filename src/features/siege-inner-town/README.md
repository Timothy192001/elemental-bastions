# Inner town

Behind the wall of a base siege (Attack and Defend at the War Gate) lay an empty paved yard, 74 by 80 m, with a keep, a smithy
and three stalls in it: the whole second half of every siege was fought there. Now a town stands round it.

| Where | What |
| --- | --- |
| behind the Training Ground | the soldiers' lodge |
| behind the Arena | the inn, with its veranda |
| either side of the Citadel | tall homes, three in all |
| by the side walls, between the squares | a home each |

- **The same houses the walkable city is built of** (`src/bases/city-details/modular-buildings`), under the roofs of the siege's
  own keep. Every faction has its own look on the same ground plan, so the ground is learnt once.
- **The rules know nothing of them.** They stand where soldiers do not go: 232 whole sieges without a picture were laid over one
  another to find that ground. Damage, ways, orders and who wins are what they were. About one place in a hundred thousand lies
  in a house all the same (a squad sent to and fro, a foe at the hero's heels): whoever stands there is drawn beside it.
- **Solid for the hero** and so for the camera. The slits behind and between the houses are shut.
- No button, nothing on the page, no light. Far off a house is a mere shape (two draws for each kind).

## Files

- `plots.ts` (pure): where they stand, what they take up, what is solid. Every number is in `TOWN`.
- `register.ts`: the plugin. `Stage3` hands out nothing, so its `init`, `draw`, `figure`, `circles` and `dispose` are wrapped.
- `mend.ts` (pure): the lodge has a few corners that face nowhere. Lit, one of them turns the whole picture black (the glow
  spreads it), so they are given a facing as the houses are built.

## Checks

```bash
npx vitest run tests/siege-inner-town.vitest.ts
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-inner-town/lab/walked.ts 40
npm run build && OUT=shots/town node --disable-warning=ExperimentalWarning src/features/siege-inner-town/lab/check.cjs   # its head says SIDE, OWN, FOE, SIZE, BEFORE
```
