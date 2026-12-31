# Order signals

In a base siege (Attack and Defend at the War Gate) the hero shows the army each order you give. Before, you tapped an order and the
hero stood there as if nothing had been said. No button, nothing on the page.

![Before (top) and now: Hold as Flame, attacking; Flank and Hold Line as Tide, defending](preview.jpg)

| Order | Signal |
| --- | --- |
| Charge, the gate | the arm goes up and is thrown at the wall (defending: out of the gate) |
| Flank, a lane, Center, Focus Turrets, Shield March, Man the walls | an arm held out along that road, head and chest turned after it |
| Hold | a raised fist |
| Rally, Retreat | an open hand circling overhead |
| Volley Fire | a raised hand that drops as the arrows go |

- **When:** an order that was taken, right after a press of yours. A refused one, and what a battle plan orders by itself later on, is
  not signalled.
- **Only the arm, chest and head.** Legs, pace and the other arm's own turns are the motion library's to the last bone, so it also works at a walk
  and a jog. A blow, block, dodge, jump or hit takes the arm back within a tenth of a second.
- **A sprint is never touched:** from 5.9 m/s on nothing is laid on the body; an order given there has no signal.
- Reduce Motion: the arm goes straight to its place, without wind-up and circling.

## Files

| | |
| --- | --- |
| `rules.ts` | which signal, its keys (`KEYS`), when it shows (pure) |
| `lay.ts` | one arm of a finished pose raised (pure) |
| `orders.ts` | hears the orders: `SiegeMatch` `command`, `send`, `setStance` and `OrdersDrawer.give` are wrapped, and given back |
| `register.ts` | the plugin: finds the hero's body, lays the signal after the motion library, shuts the fist through `hero-hand-detail` |

## Limits

- Not in the raid on the walkable base, whose hero is moved by other code, nor for formations (Line, Wedge, Phalanx) and the War Horn.
- Inside the walls Charge points straight ahead of the hero: there are no roads there; Retreat and Focus have
  no signal there.

## Checks

```bash
npx vitest run tests/siege-order-signals.vitest.ts
npm run build && node src/features/siege-order-signals/lab/check.cjs   # its head says SIDE, OWN, FOE, SIZE, OUT, ROOT
```
