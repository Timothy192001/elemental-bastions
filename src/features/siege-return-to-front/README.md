# Back to the front

A hero who falls while **attacking** a base at the War Gate comes back behind their own squad. The siege put them back in the
camp, which since the road grew longer is some hundred metres from the wall, and on phones nothing said why: the line "You
fell" stands at the foot of the page, where phones hide it.

![After a fall at the wall: before, and now](preview.jpg)

| | |
| --- | --- |
| **Which squad** | the one nearest to where the hero fell; new squads that only just leave the camp count as well |
| **Where** | down that squad's road from 7 m behind it, the first place 15 m from every enemy, 6 m out of reach of every turret that still stands and of every trap, with nothing solid on it |
| **Never** | further on than where the hero fell |
| **The camp** | when no squad is left, the squad is still at the camp, or nowhere on the road is safe |
| **Said** | "You fell. Your squads fight on." (phones; computers have it already), then "Back behind your squad on the Gate Road.", "Back at the camp.", "Back at the breach.", "Back behind your gate." |
| **Camera** | cuts to the hero instead of flying across the field |

The wait (4.2 s), the health (65%) and the short time nobody can hurt the hero are the game's, as before. Inside the walls, and
for whoever defends, the place is as it was; only the words and the cut are new. No button, nothing that stays on the page.

## Is a siege easier?

For a player who falls often, yes. `lab/balance.ts`: 36 attacks a row, a stand-in who falls every 30 s:

| Trophies | Won, back in the camp | Won, back with the squad | Away from the squads, a fall |
| --- | --- | --- | --- |
| 800 | 22 | 30 | 13.5 s, now 6.3 s |
| 2000 | 19 | 24 | 13.2 s, now 6.6 s |

Who does not fall plays the same siege as before. A stand-in is no player. To make a fall cost more, raise `RETURN.behind`.

## Files

`rules.ts` pure: every number and word, `wayBack` · `register.ts` the plugin: lays itself over `Stage3`'s `spawn` and `update`, and
reads its private host `h` · test: `tests/siege-return-to-front.vitest.ts` (runs in `npm run test:features`)

```bash
npm run build && OUT=shots/return node src/features/siege-return-to-front/lab/check.cjs   # SIZE=390x844 SIDE=defender OWN FOE
```
