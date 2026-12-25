# Rampart repair crew

Four engineers stand ready up on the front wall during a raid on the walkable city ("Walk your city", then "Defend"). The
sixth order of the Orders bar, **Mend Ramparts** (key 6), sends them running along the wall walk, in two pairs, to its most
damaged sections, the War Gate's head among them. Sparks fly from their hammers, and a ring over each section fills as it
is mended. A plugin (`AGENTS.md`): nothing outside this folder was changed.

| | |
| --- | --- |
| One order | each pair sees to two sections at most, then runs back; again after 30 s |
| A wall section | gets up to 35% of its health back, about 7 s of work |
| The gate | up to 10%, about 8 s, once an order |
| No further than | what field repairs reach anyway: 80% of a wall, 75% of the gate (`WALL_DAMAGE.mendTo`) |
| They stop | while a raider who has climbed over stands within 6 m; and go home when the raid is over |

The button says how things are: one to three dots for the damage, "OK" when there is nothing to mend, the share done while
they work, then the seconds until the next order. An order with nothing to mend is refused and costs nothing.

The crews that come out of the smithy between waves (`wall-damage-repair`) are others, and go on as before.

## Files

`register.ts` the plugin, all that is in the first download · `rules.ts` pure: who runs where, what a hammer gives; every
number in `CREW` · `detail.ts` the crew on one raid · `marks.ts` sparks and rings · `button.ts` the order in the bar (`ebrc-`)

## How it is joined

- The raid comes from the hook `cityRaid`. Mending goes through the raid's own `city.damage.mend`.
- The crew's clock is the raid's, read from a cannon's `since` as `siege-commander-orders` does: it stands still when the raid does.
- The button is put into `siege-commander-orders`' drawer on the page, found by `.ebtc-open`, and follows its `aria-expanded`.
- The figures are `CrewFigures` from `wall-damage-repair`, the same shader as the yard's crews.

## Limits

- Without `siege-commander-orders` there is no bar to be in, and so no order.
- The ramparts' masonry does not show scars (`wall-defense` draws it), so damage is seen on the button, the ring and the Walls bar only.
- The crew cannot be hurt and blocks nobody. No controller button.
- Under 760 px held sideways, the raid's passing line is hidden while the drawer is open: there is no room for both.

## Balance and cost

With nobody else given an order, sending the crew whenever it can go holds the gate 2 to 3 seconds longer: a help, not a
defense. At most 10 draw calls (without shadows), no light, and no shader made after the order.
**Frame rates on a real phone have not been measured.**

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-wall-repair-crew/siege-wall-repair-crew.test.ts
npm run build && SIZE=390x844 node src/features/siege-wall-repair-crew/lab/check.cjs   # SIZE, NOTCH=1, FACTION, OUT=<folder>
```
