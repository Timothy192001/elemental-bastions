# Battle plans

Three more orders for an **Attack** at the War Gate, in which the squads work together instead of all doing the same thing. They
are in the Orders tray, behind **More**; nothing is added to the screen while the tray is shut.

| Plan | Key | What the squads do |
| --- | --- | --- |
| **Pincer** | 7 | half on the High Road, half in the Low Gully; both form up out of the guns' reach and strike both ends of the wall in the same moment |
| **Feint** | 8 | one squad behind shields down the gate road, until it is under the guns; then the others hit a side of the wall |
| **Shield March** | 9 | all of them close up behind shields down one road, then drop them and storm |

- The keys work while the tray is open. The Orders button says how a plan stands ("Pincer: forming", "Pincer: strike!") and lights
  up twice as the strike begins (not with Reduce motion).
- The main blow goes where the wall is most worn, else to the side road nearer the hero.
- Who is ready waits at most 14 s for the others. A squad that comes up from the reserve joins the plan.
- **The player's own word always wins**: an order to everybody ends the plan, one to a single squad takes it out for good.
- Outside the walls only, and only for the player's own attack. The tray says why when a plan cannot be had.

They are the siege's own orders (`SiegeMatch.command`), timed by where the squads are. Nobody's health, blows or pace change.

## Is it worth it?

`lab/balance.ts`: 24 whole sieges a row, every faction against every other, a stand-in for the hero beside the foremost squad.
"Split" is what the War Gate's Flank Assault does already.

| | Won (800 / 2000 trophies) | Wall holds | Own soldiers left |
| --- | --- | --- | --- |
| Charge, everybody at the nearest wall | 20 / 21 | 74 / 106 s | 50 / 40% |
| Split | 24 / 23 | 60 / 73 s | 71 / 56% |
| Pincer | 24 / 24 | 71 / 80 s | 73 / 59% |
| Feint | 23 / 22 | 77 / 92 s | 70 / 54% |
| Shield March | 24 / 24 | 89 / 94 s | 73 / 60% |

A plan costs time and saves soldiers; none is stronger than what could be had at the War Gate before. Tried and left out: squads
that relieve each other at the wall (half the army stood idle), and guns first, then the wall (47% left).

A stand-in is no player: how it feels has to be tried.

## Files

`register.ts` the plugin · `rules.ts` pure: every number and word (`PLAN`, `PLANS`) · `siege.ts` pure: one siege's plans, by
`joinSieges` · `tiles.ts` the tiles (`ebbp-` CSS), laid into `orders-drawer`'s tray; `clean-hud-orders` puts them behind More

## Checks

```bash
npx vitest run tests/siege-battle-plans.vitest.ts   # in `npm test`
npm run build && PART=pincer SIZE=390x844 OUT=<folder> node src/features/siege-battle-plans/lab/check.cjs   # PART=feint, keys; SIZE=844x390
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-battle-plans/lab/balance.ts pincer 2 800   # wall, split, feint, column
```

About 0.1 KB of garbage a tick. Frame rates on a real phone have not been measured (nothing is drawn).
