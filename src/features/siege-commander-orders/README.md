# Siege commander orders

A command bar for the raid on the walkable city ("Defend"), in place of wall-defense's round Orders button. `registry.ts`
finds it by `register.ts`; without it the old button is back. The raid's clock and the wait behind the gate are
`war-gate-army-orders/raid-watch.ts`'s, shared with the army's switch.

| Key | Order | wall-defense's order | What the bar adds | Again after |
| --- | --- | --- | --- | --- |
| 1 | Hold Ramparts | `hold-ramparts` | | 4 s |
| 2 | Volley Wall Cannons | `man-cannons` | every crewed cannon gets one shell loaded at once (not the player's own) | 24 s |
| 3 | Shield Wall Gate | `lockdown-gate` | timber behind the doors as soon as they are shut and all are in, once | 6 s |
| 4 | Sally Forth | `forward-sally` | nobody sets out until the gate is clear (they went round by the back of the city) | 12 s |
| 5 | Focus Siege Champion | `focus-breachers` | the champion before the rams; the rams while there is none | 8 s |

- **Giving one**: tap the button and an order, or press, slide and let go. Q opens the drawer, 1-5 work at any time.
- **Squad banners** on the button: how many bows, staffs and spears stand, how full each squad still is; they wave while a
  squad marches, and have a gold edge at the cannons. The line under them is the share that is in place.
- **On an order**: three dots for how it would do now (`rate` in `orders.ts`; why is in its title and its label), the
  seconds it still cools, or for the standing one how many are in place and then how many raiders fell since.
- Cool-downs go by the raid's own time: they stand still when it does.

## Where it is

Held sideways: bottom left, three columns that end before a cannon's Fire (under
760 px the orders have their short names while there is a cannon). Upright: on
the left, over the four rows at the bottom, left of the throws. The drawer opens round its button, which does not move.
While the bar is there it also moves wall-defense's order flag off the top row (sideways) and the state card (upright).

## Files

`register.ts` the plugin · `commander.ts` one raid's orders, no page · `orders.ts` pure rules and words · `bar.ts`,
`styles.ts` the page (`ebtc-`)

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-commander-orders/siege-commander-orders.test.ts
npm run build && SIZE=390x844 node src/features/siege-commander-orders/lab/check.cjs   # SIZE, NOTCH=1, OUT=<folder>
```

The test is not in `npm test` yet: `package.json` is not this folder's to edit. `tools/shots/city-defense.cjs` presses
`.ebwd-open` and `.ebwd-pill`: with the bar these are `.ebtc-open` and `.ebtc-pill` (same `data-order`).
