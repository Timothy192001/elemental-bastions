# The army fights in the streets

When the wall falls in your attack on a base (War Gate, Attack), the squads go in and up to 20 soldiers of the large army behind them
storm in as well. Inside they now fight. Before, they stood in a block behind the squads, guard up, until the siege was over, often
between your hero and the camera.

![Before (left) and now: behind the hero, and twice from above](preview.jpg)

| The squad they go with | They |
| --- | --- |
| meets guards or enemy elemental fighters | go for one each, three to a foe at most, coming round from the side |
| fights a tower or the Citadel's core | stand round it in rows and strike at it |
| holds a place, or fights with no foe left for them | cover it all round, or its sides and back, looking outward |
| marches | follow the way it took, in pairs, right behind it |

| Eight simulated sieges, whoever is inside | before | now |
| --- | --- | --- |
| Share of the time they are in a blow while the nearest squad fights | 0% | 24% |
| How far they are from the nearest squad | 8.8 m | 3.9 m |
| Left more than 15 m behind | 7.5% | 2.3% |

(Somebody who strikes without end is in a blow about half of the time.)

- **Looks only.** They are seen and not reckoned with, as ever (`large-attack-armies`): no damage given or taken, no order, not on
  the HUD. A test plays the same sieges with and without this: same end, same survivors, same health of every squad.
- **Outside the walls** nothing is changed, nor in Defend, in raids and in the other modes. No button, nothing on the page.

## How

`LargeArmy` moves its soldiers and strikes for whoever has a foe, but looked for foes only outside the walls (`decide`,
`m.stage !== 'inner'`). `register.ts` lays itself over its `decide` and says where they go, look and whether they strike once they
are 6 m inside. `streets.ts` decides that, `rules.ts` has every number and the way a squad has gone (`Way`), so that whoever
follows goes round the same corners. Both are pure.

It reads private fields of `LargeArmy` and `SiegeMatch.innerBodies`; the test fails if they are renamed. Enemy elemental fighters
come from `siege-bf-enemy-elemental-fighters`, if it is there.

## Limits

- When a siege is decided its clock stands still, so an army that lost stands where it was with lowered heads. It does not run.
- Of the army only the first 20 storm in (`TICK.storm`), as before; the rest hold the field.

## Checks

```bash
npx vitest run tests/siege-streets-fight.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/siege-streets-fight/lab/check.cjs   # OWN=tide FOE=gale SIZE=390x844
```
