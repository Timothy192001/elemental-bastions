# Back with your guards

A hero who falls **defending** their base, once the enemy is inside the walls, gets up beside their own guards. Until now they
always got up in the middle of the Spawn Plaza, which is the first place the enemy goes for.

![After a fall inside the walls: before, and now](preview.jpg)

| | |
| --- | --- |
| **Beside whom** | a squad of guards, with a clear way to them, 3.5 to 14 m off, the squad between the hero and the enemy; of all such places the one nearest to where the hero fell |
| **Safe** | 12 m from every enemy soldier and champion and from the breach they come in by, with room to stand |
| **No such place** | the quietest one near the Citadel; if even there an enemy is within 4 m, the siege's own place |
| **The wall just fell** | the Plaza ("Fall back to the Plaza!"), and not the gate the enemy is pouring in by |
| **Said** | "Back with your guards at the Workshop." or "Back inside your walls." |
| **Camera** | cuts to the hero, who looks at the nearest enemy |

The wait (4.2 s), the health (65%) and the short time nobody can hurt the hero are the game's, as before. So is the place while
the wall stands, and everything for whoever attacks (that is `siege-return-to-front`). No button, nothing that stays on the page.

## Measured

`lab/balance.ts`: 48 defenses a row, a stand-in who falls every 20 s inside the walls.

| Trophies | | An enemy within 5 m | Five or more within 8 m | No guard within 15 m | Struck in the first 2 s they can be | Won |
| --- | --- | --- | --- | --- | --- | --- |
| 800 | before | 31 of 88 falls | 35 | 32 | 85 | 16 |
| | now | 0 of 93 | 0 | 0 | 45 | 16 |
| 2000 | before | 36 of 88 | 39 | 40 | 87 | 11 |
| | now | 0 of 86 | 0 | 0 | 42 | 8 |

A defense is not easier for it: the hero is a little further from the fight. (The stand-in runs straight back at the enemy; a
player need not.) To bring them back nearer, lower `WITHIN.foes`.

## Files

`rules.ts` pure: every number and word, `placeWithin` · `register.ts` the plugin: lays itself over `Stage3`'s `spawn` and `update`,
and reads its private host `h` · test: `tests/siege-return-within.vitest.ts` (runs in `npm run test:features`)

Its name sorts after `siege-return-to-front`, which lays itself over the same two: so this one has the last word inside the walls.

```bash
npm run build && OUT=shots/within node src/features/siege-return-within/lab/check.cjs   # OWN FOE SIZE=390x844 FALLS
```
