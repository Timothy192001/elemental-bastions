# Marching orders

In an attack on a base, a squad that is ordered away from the hero now goes.

The hero has ten places round them for the soldiers nearby (`siege-bf-player-in-line`). They took anybody near, whatever their
squad had been told. A squad whose road began beside a standing hero never got to its first turn, so its order never went on:
"All squads · Left" from the camp sent two squads and left two standing there for as long as the hero stood.

| All squads, hero standing in the camp | Metres gone in 16 s before (squads 1-4) | Now |
| --- | --- | --- |
| Left | 17, 6, 6, 37 | 36, 29, 26, 37 |
| Right | 38, 6, 5, 25 | 38, 26, 28, 33 |
| Gate | 17, 35, 39, 46 | 27, 38, 40, 45 |

What stays as it was:

- With no order, and on Rally, the soldiers near the hero stand with them. On Hold a squad first gets to the place it holds.
- A hero who goes the squad's way (2.4 m/s or more) has its soldiers beside them.
- A hero cut off among foes is helped, and the surge past a beaten elemental fighter is joined by all. Both last seconds.
- Once a squad has arrived, or its objective is within 13 m of the hero, it may stand with them again.

No button, nothing on the page. Orders, blows and health are the siege's own.

## How

`rules.ts` (pure) says whether a squad is off. `register.ts` wraps `Line.prototype.choose`: while the places are given out (four
times a second) soldiers of such squads carry a number that the line has no use for, and get their own back at once. About
10 bytes a choice.

```bash
npx vitest run tests/siege-marching-orders.vitest.ts
npm run build && ORDER=left SIZE=390x844 OUT=/tmp/orders node src/features/siege-marching-orders/lab/check.cjs
```
