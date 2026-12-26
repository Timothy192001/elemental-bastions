# Defense wave preview

"Scouts' report": shown once a raid, before the first wave of City Defense ("Walk your city", then "Defend"). A plugin (`AGENTS.md`);
nothing outside this folder was changed.

- **Who and what comes**, wave by wave: blades, fire throwers, the siege champions, rams, trebuchets, ladders, grappling lines.
- **The ways they take**, on a plan: up the gate road to the gate, the line they throw fire from, the wall beside the gate.
- **One order to give first**, by the name and key it has in the Orders drawer.

The raid's countdown stands still meanwhile and has its full length afterwards. The report goes by itself after 12 seconds. A touch on
it keeps it there until it is sent away: by its button, a tap beside it, Enter, Space or Escape. Any other key sends it away and
still does what it always does (5 gives the order at once, N calls the wave).

## Files

| File | What |
| --- | --- |
| `register.ts` | the plugin: finds the raid (hook `cityRaid`), holds its countdown, hands on frames and keys; all that is in the first download |
| `forecast.ts` | pure: who comes when, by which way, and the tip |
| `siblings.ts` | reads what other features add to a raid, by path: `combat-siege` (who is in a wave, the champion), `siege-champion-bosses` (the waves between that are led), `siege-ram-catapult` (trebuchets), `upper-wall-tactics` (ladders and lines), `orders-drawer` (names and keys of the orders; without it `siege-commander-orders`) |
| `report.ts`, `styles.ts` | the page (`ebwp-` CSS) |

## Good to know

- While it is up, the rest of the city's page is hidden (`.ebct-root.ebwp-on`), so that it covers nothing.
- A sibling that is gone, or no longer has what is read, leaves its part out and the raid's own numbers stand. The test
  fails if one of the six has changed.
- Who picks a tactic at the War Gate does not see it: `war-gate-tactics` sends it away, for the order is given already.
- **The numbers are a plan.** `combat-siege` makes a wave up to a fifth smaller or a tenth larger by how the last one
  went, and `upper-wall-tactics` makes its climbers of blades that are counted here, with a few more left at home.
- **The tip is always the cannons.** Raids were played without a picture, in all four cities, with one order each: with the cannons
  the gate was whole after the first wave and nobody was lost; with any other order it stood at 0.52 to 0.86, or (Sally
  Forth) 6 or 7 of 20 soldiers were gone. Change a wave or an order, and this wants measuring again.
- It adds nothing to the 3D scene: no draw call, no light, no shader. The page is written to once a second.
- No controller button sends it away; it goes by itself. Start leaves the walls, as always.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/defense-wave-preview/defense-wave-preview.test.ts
```

In the built game: `node src/features/defense-wave-preview/lab/check.cjs` (`SIZES`, `NOTCH=1`, `FACTION`, `OUT=<folder>` for pictures).

A script that goes to "Defend" and then presses the raid's own buttons or Escape has to send the report away first
(`.ebwp-go`): `siege-commander-orders/lab/check.cjs` and `tools/shots/city-defense.cjs` do not yet. With that step added
the first of them passes whole.
