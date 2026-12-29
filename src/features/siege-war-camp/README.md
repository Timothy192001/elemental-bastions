# War camp

The attackers of a base siege (Attack and Defend at the War Gate) used to march out from between seven plain cones, the first
thing seen in every walk-up. Now they come out of a real camp. No button, nothing on the page; the siege's rules are not touched.

| What | How many | Where |
| --- | --- | --- |
| the commander's tent, with an awning, a map table and the army's disc over the way in | 1 | in the middle, at the back |
| round officers' tents and long ridge tents, ropes and pegs, open in front | about 11 | two rows to either side |
| cooking fires with a pot, flames and smoke | 4 | between the tents |
| war drums, weapon racks, stores | up to 7 | in front of the tents |
| sharpened stakes | up to 18 stretches | along the back and at the corners |

Cloth, trim and wood are the attacking army's own (`DYES`), so a defender sees whose camp it is.

## How it works

- `campPlan` makes the camp from the siege's seed. What has no room is left out: a rock, a soldier's place, the medics' tent,
  the poles, or one of the ways the squads take from the middle of the camp to the head of their road.
- `register.ts` lays itself over `Stage3`'s `init`, `draw`, `circles` and `dispose` and gives them back. It reads private
  fields: `h`, `world.root` and `world.flags`. If they change, the test fails; in the game the siege keeps its old camp and the
  console says so.
- The cones are in one mesh with the pennants. `cones.ts` finds them by their size and leaves them out; the pennants stay.
- The hero cannot walk through a tent. The rules know nothing of the camp: whole sieges without a picture (`lab/walked.ts`)
  showed where squads walk, and the camp was laid out round that.

## What it costs

Three draw calls and up to about 40,000 triangles, only while the camp is in view, and two more calls into the shadow map while
the hero is near it. Two programs of its own, made behind the loading screen; no light. Next to no garbage in a frame. The smoke
comes from the game's own pool, and only within 70 m.

## Limits

- About one soldier's place in 700 in the camp still lies at the edge of a tent, nearly always the inner one of the front row.
- No real phone was at hand: checked in a software-rendered browser at 844x390 and 390x844.

`rules.ts` pure: places, solids · `shapes.ts` geometry · `looks.ts` · `cones.ts` · `register.ts`

## Checks

```bash
npx vitest run tests/siege-war-camp.vitest.ts     # runs in npm run test:features
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-war-camp/lab/walked.ts 30
npm run build && SIDE=attacker OUT=shots/camp node src/features/siege-war-camp/lab/check.cjs   # its head says the rest
```
