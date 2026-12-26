# Banner capture

In every **Attack** siege at the War Gate, one banner of the enemy stands in their Gate Court, the courtyard behind the gate.
Once the wall is breached the player can take it, once a siege. No button is added.

| | |
| --- | --- |
| Take it | stand within 4 m of it for 4 s, in the ring on the ground |
| Stopped by | a defender, or the enemy's champion, near it: the hold waits. Walk off or go down, and it runs out over 8 s |
| Then | the player's own banner goes up the pole |
| Morale, 10 s | squads within 26 m of the banner, and those that come there while it lasts: pace x1.2, blows x1.2 |
| Shown | the cloth comes down as it is held, the ring fills (orange while it is contested), and one line in the Orders drawer |

The drawer's line can only be looked at: *Inside the gate: breach first*, *Hold it, inside the gate*, *Capturing 45%*, *Clear the
defenders*, *Morale 7 s: 3 squads*, *Captured*.

## Files

| File | |
| --- | --- |
| `register.ts` | the plugin |
| `rules.ts` | pure: every number (`BANNER`, `MORALE`), the clock, the words |
| `siege.ts` | pure: one siege, told by `joinSieges` |
| `look.ts` | banner and ring: two draw calls, no light, in the scene from the siege's start |
| `row.ts` | the line in the drawer (`ebfb-`) |

## Good to know

- "Morale" here is pace and blows. The squads' own `morale` number belongs to the fight outside the walls; inside there is none.
- Squads are lifted only while the match takes its step and put back right after. So it goes together with the War Horn (both
  count) and leaves nothing behind.
- Only the player's side has it: a siege led by the computer, and Defend, are as they were.
- The motion graph is not touched. The feature's own tick is about 300 bytes; the test fails at 1,000.
- Reduce motion: the cloth does not wave.
- Without the `orders-drawer` feature the banner works, but its line is not shown.

## Checks

- `faction-banner-capture.test.ts`, run by `npm test` through `tests/faction-banner-capture.vitest.ts`.
- The built game: `SIZE=390x844 EL=tide OUT=<folder> node src/features/faction-banner-capture/lab/check.cjs`

## Limits

- Frame rates on a real phone have not been measured.
- It makes no sound of its own.
- It is not on the siege's small map.
