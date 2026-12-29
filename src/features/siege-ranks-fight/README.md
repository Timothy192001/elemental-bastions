# The ranks fight their way forward

When the player attacks a base at the War Gate, 96 to 192 soldiers march along in ranks on the three roads
(`astra-siege-grand-army-tactics`). As soon as an order was given they ran for the wall, straight through the garrison that stands
outside it, and waited at its foot in rows while the squads were still fighting 30 to 40 m behind them. Now they advance with the
battle. No button, nothing on the page.

![The same moments before (left) and now](preview.jpg)

| Where | How far the first row goes |
| --- | --- |
| a road of their own | level with the foremost squad (3 m ahead) |
| any road with foes still standing on it | 7 m before them, until they fall or give ground; foes the squads have left 9 m behind hold nobody up |
| the hero's own road | 14 m behind the hero, behind the camera: the view of the fight stays clear. Not if the hero is more than 30 m behind the squads |
| the squads within 9 m of the wall | the wall: everybody storms |

- **Retreat, Hold and Rally** are the army's own. Nobody is ever sent back by this; it only holds up.
- **They make room** for the squads that come through them, by the rule they already have for each other.
- **What they carry** is drawn in before the camera, where `siege-clear-view` already leaves the soldiers themselves out.

Looks only: health, damage, orders and times are the siege's. The test plays 70 s of the same siege with and without it, and they match
step for step. Two things of the army's own go by where its ranks stand, and so come out differently: a Volley Fire goes at the foes
before them (it used to be loosed from the foot of the wall), and shields raised with Shield Wall cover the squads close by.

## Numbers

`lab/field.ts`, twelve whole sieges an order (every faction against every other), Medium:

| Order, formation | Ranks past foes who still stand | Rows waiting at the wall while the squads are over 24 m from it |
| --- | --- | --- |
| Charge, Line | 42.8% -> 2.0% | 15.7% -> 0.7% |
| Flank Left, Line | 54.7% -> 0.3% | 11.5% -> 0.0% |
| Gate, Phalanx | 44.7% -> 1.9% | 7.2% -> 0.2% |
| split over both sides, Wedge | 43.8% -> 0.1% | 7.1% -> 0.0% |

Who won, when the wall fell and how many were left are the same in all of them.

## Files

- `rules.ts` (pure): every number, and how far each road is free.
- `register.ts`: the plugin. It wraps `advance` and `place` of `Army` and `Stage3.draw`; about 2 bytes a step.

## Checks

```bash
npx vitest run tests/siege-ranks-fight.vitest.ts
npm run build && OUT=shots node src/features/siege-ranks-fight/lab/check.cjs   # SIZE=390x844, OWN, FOE; BEFORE=1 ROOT=<older build>
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-ranks-fight/lab/field.ts after 1 charge line
```
