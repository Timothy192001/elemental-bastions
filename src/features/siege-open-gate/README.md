# The open War Gate

Defending in a base siege (Defend at the War Gate) begins in the yard, before a gate whose doors go up for the hero. In Lockdown,
which every defense begins with, the rules took that gate for shut all the same: the hero ran against nothing in the middle of an
open gateway, while the outer guard fought on the road. Now what is drawn open is open.

![Before (left) and now, after three seconds of running on](preview.jpg)

| | |
| --- | --- |
| **Doors up** (the hero within 11 m) | the hero walks through, out and home again |
| **Portcullis down** | nobody passes, as one can see. The winch, or its line in the Orders drawer, draws it up |
| **Portcullis comes down on the hero** | they can still step back into the yard, not out |
| **Fighting from the gateway** | who is struck from the sill strikes back; soldiers used to strike only at who is on their own side of the wall's face |
| **The attackers** | still have to break the gate or the wall. Their hero is stopped by the gate as before |

It also ends a trap: a hero who came home while the gate was sealed was held fast 1 m inside it, for it shut around them.

No button, nothing on the page. Squads, orders, the gate's health and the damage it takes are not touched.

## How

- `Stage3.solidsKey` is odd when the gate's own solids are left out for the player; `register.ts` makes it odd for a defending hero
  whenever `SiegeWorld.doors` (what is drawn) are up and no iron hangs there. `rules.ts` is pure and holds every number.
- The iron is read from `ov83-gatehouse-portcullis` (`Portcullis.step`); that folder is not changed.
- `SiegeMatch.blows` and `stepChampions` see a hero on the sill as standing at the wall's face, for the length of the call.
- If one of those private names changes, the test fails.

## Limits

- An open gateway does not let the attackers in: that would be another siege. They stop at the wall's face, doors up or not.
- While the hero is in the gateway or just before it, the gate watch keeps the portcullis up, as it always has for its own.
- The raid on the walkable city ("Defend" there) has a gate of its own and is not touched.

## Checks

```bash
npx vitest run tests/siege-open-gate.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/siege-open-gate/lab/check.cjs   # OWN, FOE, SIZE=390x844; ROOT and BEFORE=1 for an older build
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-open-gate/lab/balance.ts flame 4
```
