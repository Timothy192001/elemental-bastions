# Army morale

In **Attack** and **Defend** each of the player's squads has a morale. Victories nearby and the War Horn lift it, losses nearby
lower it, and with quiet it goes back to the middle. It is shown in one row of the Orders drawer and nowhere else: no button, and
nothing on the screen while the drawer is shut.

| | |
| --- | --- |
| Lifts | an enemy, an enemy squad, champion, turret or ram falls within 24 m; a wall comes down or a place inside is taken (Attack); a wave is beaten (raid); the War Horn, for those who answer it |
| Lowers | the squad's own losses most; losses of a squad beside it, one that breaks, or the hero going down within 24 m; a wall or place lost (Defend) |
| High | up to 8% faster; a shove moves its men 30% less (siege), or they are back in line 35% sooner (raid) |
| Low | up to 8% slower, and it falters: every 4.2 s it all but stops for 0.7 s |

It changes no damage and no health. A squad that is broken and running is not held up. The enemy has no morale of this kind. The
siege's own morale (`SQUADS.morale`: when a squad breaks) is another number and is left alone.

In a siege the squads have the numbers of the siege's own cards; in the raid they are Spears, Bows and Staffs. High, steady and
low differ by shape (up, bar, down) as well as by colour.

## Files

| File | |
| --- | --- |
| `register.ts` | the plugin: finds the siege or the raid |
| `rules.ts` | pure: every number (`MORALE`, `FELT`), one squad's `Heart` |
| `siege.ts` | pure: a base siege, told by `joinSieges`; laid over `army.step`, `army.hit`, a shield's `step` and, inside, `match.step` |
| `raid.ts` | pure: the raid; laid over the garrison's `step` and `hurt` |
| `horn.ts` | hears the War Horn by its `info()`, asked twice a second; without that feature it is silent |
| `row.ts` | the row (`ebaw-`) |

Everything laid over a battle is taken off by `dispose`; if another feature has laid its own on top since, what is left only
passes on. The motion graph is not touched; a tick of a siege makes about 170 bytes (the test fails at 1,000).

## Checks

- `army-morale-waves.test.ts`, run by `npm test` through `tests/army-morale-waves.vitest.ts`.
- `lab/balance.ts`: whole sieges with and without morale (`SIDE=attacker` / `defender`).
- The built game: `PART=attack` (`defend`, `raid`) `SIZE=390x844 EL=tide OUT=<folder> node src/features/army-morale-waves/lab/check.cjs`

## Limits

- It needs the drawer's `.ebod-drawer`. Without the `orders-drawer` feature morale still works but is not shown.
- Held sideways the four order tiles are a little flatter, so that the drawer grows by 3 px at most (upright by 24).
- The balance runs have no hero on the player's side. Nobody has played it on a real phone.
