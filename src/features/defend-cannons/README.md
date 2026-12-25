# Defend cannons

In the raid on the walkable city ("Defend") the order that stands decides what the player's own cannon is for, so holding the
walls and going out to fight are two ways to play. A plugin (`AGENTS.md`): nothing outside this folder was changed, and it
adds no button, no key, no light and no draw call.

| The army | The player's cannon |
| --- | --- |
| **holds the walls** (Hold & Fire, and every order but the sally) | fires the city's **elemental shell** |
| **is out in the field** (Charge, Sally Forth) | fires **covering shells**: whoever one strikes stands open for 5 s, and the soldiers' blows do half as much again to them |

| City | Elemental shell | |
| --- | --- | --- |
| Tide | Hydro-burst | bursts, then a wave rolls 14 m on up the road and carries them back; a shorter freeze than the plain shell's |
| Stone | Boulder volley | three boulders side by side, each three quarters of the one, with fewer shards |
| Flame | Flame mortar | two more bombs after the first, each nearer the wall, where the crowd is walking to |
| Gale | Knockback blast | strikes half as hard again, shoves and lifts farther, and its front runs on over the ground |

An elemental shell takes a tenth longer to load. Crews go on firing their plain shells.

- **Choosing**: the switch beside Orders (H), or the orders themselves (Q, 1-5). What stands there is read, never kept twice.
- **Being told**: the plate over a manned cannon names the shell in it, and the captain's line under the banner says what the
  order means for the player. Both were there already.
- **Aiming** is unchanged: the first shell lands where the ring is, and is as wide.
- What a bought cannon tier adds (`wall-cannon-upgrades`) stays in the shell.

## Is it a choice?

`lab/balance.ts` plays whole raids, five seeds each, with somebody at the cannon beside the gate
(in brackets: without this feature):

| | walls: held, gate, men left of 20 | sally: held, gate, men left |
| --- | --- | --- |
| Tide | 5 of 5, 1.00, 20 (plain shells: 5, 1.00, 20) | 5 of 5, 1.00, 17.8 (4, 0.80, 12.4) |
| Stone | 5 of 5, 0.86, 20 (5, 0.69, 20) | 4 of 5, 0.78, 12.4 (1, 0.20, 2.6) |
| Flame | 5 of 5, 0.97, 20 (5, 0.92, 20) | 5 of 5, 0.96, 18.4 (5, 0.82, 17.8) |
| Gale | 5 of 5, 0.75, 20 (1, 0.02, 20) | 3 of 5, 0.28, 10.8 (0, 0.00, 0.2) |

The walls are safe and keep everybody. A sally costs soldiers and has to be covered: with nobody at a cannon it is lost in
wave 3. The player's throws, timber, portcullis, drop and traps come on top of all this, and so does what `combat-siege` and
`siege-wave-pacing` do to the waves; these raids were played without them. Nobody has played it by hand yet.

## How it is joined

`register.ts` is all of it: rules first (pure), then `DefendCannons`, laid over that one raid's own objects (`shots.step`,
`struck`, the page's `update` and `announce`) and taken off with it. If the raid takes its blows in another way one day, it is
off for that raid, with a line in the console. The base siege (Attack, and Defend at the War Gate's full screen) has other
walls and is not changed.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/defend-cannons/defend-cannons.test.ts
SIZE=844x390 NOTCH=1 FACTION=tide OUT=/tmp/shots node src/features/defend-cannons/lab/check.cjs   # npm run build first; also 390x844
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/defend-cannons/lab/balance.ts gale
```

The test is not in `npm test` yet: `package.json` is not this folder's to edit.
