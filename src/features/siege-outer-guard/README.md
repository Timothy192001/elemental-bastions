# Outer guard

When the player's own base is besieged at the War Gate ("Defend"), part of their army now stands on the roads outside the wall:
24 to 36 soldiers, by the level of the base. Three orders for them lie in the Orders tray. It is the other side of
`siege-field-army`, which does this for the base the player attacks.

| Order | Key (tray open) | What they do |
| --- | --- | --- |
| **Hold Roads** | 7 | as the siege begins: a squad on each road 50 m before the wall, the rest 24 m before it. The first line gives ground when half of a squad is gone or the attackers are past it; the second closes on the road they use |
| **Sortie** | 8 | everybody goes for the nearest squads of the enemy, at most two for one, up to 88 m out. It ends after 14 s, and they need 20 s before the next |
| **Fall Back** | 9 | to the wall's foot under the turrets, all of them before the road that is attacked, in two ranks |

- **No button is added to the screen.** The orders are behind the tray's More, with a line that says how many still stand. An order
  given shuts the tray; one that cannot be given leaves it open and says why.
- The garrison's own three squads and the tray's other orders (Charge, Hold Line, Flank, Rally, Man the walls) are as they were.
- The enemy marches with **one squad more in reserve** for it, levies as well. If it was never needed when the wall falls, it stays outside.
- They are levies with 55% of a soldier's health: nobody's loss at the payout. When the wall falls, those who are left fight on
  inside with the garrison, as every defender does.

## Is a defense easier?

`lab/balance.ts` plays whole sieges, every faction against every other, 24 a row. *Idle*: the player's hero stays behind the gate.
*Active*: a stand-in goes out and strikes the foremost attackers. *Orders*: a sortie whenever they come within 60 m, back under the
turrets after it. Figures are for 800 / 2000 trophies.

| | Base held, of 24 | Wall breached, of 24 | Own soldiers lost |
| --- | --- | --- | --- |
| Idle, before | 10 / 7 | 22 / 19 | 69 / 51% |
| Idle, Hold Roads | 12 / 8 | 21 / 18 | 62 / 52% |
| Idle, Fall Back | 11 / 9 | 24 / 21 | 72 / 61% |
| Idle, orders | 15 / 6 | 22 / 20 | 63 / 56% |
| Active, before | 24 / 24 | 3 / 2 | 1 / 2% |
| Active, Hold Roads | 24 / 24 | 8 / 1 | 13 / 2% |
| Active, orders | 24 / 24 | 4 / 0 | 5 / 0% |

About as hard as before for whoever does nothing; at 800 trophies the enemy's extra squad costs an active defender more, unless
the orders are used. With 24 sieges a row, a difference of three or four says little. A stand-in is no player: it has to be tried.

## Files

`register.ts` the plugin · `rules.ts` pure: the orders, places and every number (`GUARD`) · `siege.ts` pure: one siege's guard ·
`tiles.ts` the three tiles (`ebou-`) · `lab/balance.ts` whole sieges · `lab/check.cjs` the built game · test:
`tests/siege-outer-guard.vitest.ts` (runs in `npm run test:features`)

- It comes in by `joinSieges`. A squad's place is written as one of the siege's own stance orders (`match.stances.orders`), so the
  match moves them, lets them turn on foes within 9 m, and the squad list, rings and map show them like the others.
- They take the field a moment after the siege's other setup (`post`, in a microtask), for the War Gate's tactics place every
  defender they find.
- Two private things of `SiegeMatch` are used: `join` and `all`. If they go, the siege is fought without the guard and the
  console says so; the test fails.
- Roads, posts and when a line gives ground are `siege-field-army/rules.ts`'s: without that folder this one does not build.
- The squads' row beside the tray (`siege-minimap-orders`) keeps to the garrison's own squads; the guard has its line in the tray.
- Drawn by the siege's own crowd: no mesh, material or light. About 0.6 KB of garbage a tick.

```bash
npx vitest run tests/siege-outer-guard.vitest.ts
npm run build && SIZE=390x844 OUT=/tmp/pics node src/features/siege-outer-guard/lab/check.cjs
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-outer-guard/lab/balance.ts stand 2 800 hold
```
