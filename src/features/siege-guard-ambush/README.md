# Ambush: a fourth order for the outer guard

When the player's own base is besieged at the War Gate ("Defend"), 24 to 36 of their soldiers stand outside the wall
(`siege-outer-guard`). Until now they could hold the roads, make a sortie or fall back. Now they can also lie in wait.

![The tray, and the strike](preview.jpg)

**Ambush** (key 0 while the tray is open) lies beside the other three in the Orders tray, behind More. Nothing is added to the screen.

1. **They hide.** Every squad leaves the road and goes 16 to 21 m beside it, by the lower ends of the ridges, 11 to 25 m before
   the wall. That is out of the soldiers' notice (9 m) and throws (15 m). They choose the road most of the enemy is on, and
   change with it while there is time.
2. **They strike** once the foremost squad is 6 m past them, or at once if somebody finds them. For 7 s from the first contact
   their blows count 2.5 times and they take half, and the squads they come upon lose heart (0.4 of 1): a shaken one runs.
3. **They fall back** under the turrets after 16 s, and need 25 s before they can hide again. Until then the tile says how long.

With the enemy closer than 16 m to the place it is refused, and the tray says why. Another order ends it at any time.

## What it is worth

`lab/balance.ts`: whole sieges, every faction against every other, two seeds (24 a row), 800 trophies, rams and trebuchets included.
*Idle*: the hero stays behind the gate. *Active*: a stand-in goes out and strikes the foremost.

| | Attackers felled in the first minute | Guards lost in it | Before the wall is through, or the siege won | Wall breached | Base held |
| --- | --- | --- | --- | --- | --- |
| Idle, Hold Roads | 0.3 | 14.9 | 100 s | 24 | 10 |
| Idle, Ambush | 3.3 | 13.0 | 134 s | 22 | 9 |
| Active, Hold Roads | 1.3 | 14.6 | 200 s | 11 | 22 |
| Active, Ambush | 5.1 | 9.7 | 180 s | 9 | 22 |

It costs the attackers men and time. It does not decide a siege by itself: about as many bases are held as with Hold Roads. With 24
sieges a row, a difference of two or three says nothing. A stand-in is no player: it has to be tried.

## Files

`rules.ts` pure: every number (`AMBUSH`), the hiding places, the way round a ridge · `ambush.ts` pure: one siege's ambush, and
`teach`, which gives the order to every guard · `register.ts` the plugin and the tile (`ebgx-`) · `lab/balance.ts` · `lab/check.cjs`
the built game · test: `tests/siege-guard-ambush.vitest.ts` (runs in `npm run test:features`)

- `siege-outer-guard` is not edited. The order is added to its list `ORDERS`, so its row, keys and announcer carry it by
  themselves; `step`, `give`, `stand` and the tiles' `show` are laid over and given back. If one of its private parts goes,
  the test fails, and in the game the plugin is switched off and the guard keeps its three orders.
- A squad walks straight at its place and would stand against a ridge on the way: `wayTo` leads it round the end.
- Hold Roads, Sortie and Fall Back are as they were: the test plays the same siege with and without and compares.
- About 0.1 KB of garbage a tick in hiding and 0.4 KB in the strike.

```bash
npx vitest run tests/siege-guard-ambush.vitest.ts
npm run build && SIZE=390x844 OUT=/tmp/pics node src/features/siege-guard-ambush/lab/check.cjs
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-guard-ambush/lab/balance.ts stand ambush 11
```
