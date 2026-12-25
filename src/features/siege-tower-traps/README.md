# Siege tower traps

Traps on the road before the War Gate, for City Defense ("Defend" in the walkable city). Between two waves the button
**Traps** (key **L**) opens a page with six pads on the road; a trap for one costs Coins, the wallet of `src/progression`.
The raid stands still while the page is open. In a wave a trap goes off under whoever steps on it, and is armed again by
itself.

| Trap | Coins | What it does |
| --- | --- | --- |
| Flame Oil Trough | 60 | burns for 5 s |
| Frost Snare Rune | 50 | freezes a rank for 2 s, then slows it |
| Stone Spike Barricade | 60 | slow to climb; spikes drive up through the climbers |
| Gale Gust Vent | 50 | throws everyone on it away from the gate |

Bought once, a trap stands in every raid on that city (each faction has its own) until it is taken up, for half its price.
Any city can lay any trap. The four free ones every raid has are `combat-siege`'s and stay; the pads lie clear of them.

## Files

- `rules.ts` pure: every number (`TRAPS`, `PADS`), `TrapField` (armed, fuse, active, cooldown).
- `store.ts` localStorage `elemental-bases-siege-traps-v1`; `buyTrap`, `sellTrap`: paid and laid, or nothing changes.
- `looks.ts` at most eight draw calls for all six pads, no lights; shown once the shaders are compiled. Fire, frost, dust and
  wind are cards of the raid's own pool.
- `panel.ts`, `styles.ts` the button and the page (`ebtx-`).
- `works.ts` puts them over one raid by wrapping `update` on that object; `dispose` takes it off again.
- `register.ts` the plugin. Until there is a raid it is all that is loaded.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-tower-traps/siege-tower-traps.test.ts
```

```bash
npm run build && SIZE=844x390 node src/features/siege-tower-traps/lab/check.cjs
```

(also `SIZE=390x844`, `SIZE=1280x800`, `NOTCH=1`, `OUT=<folder>` for pictures)

## Limits

- What is laid is not in the backup codes.
- Our own men and the player walk over the traps unhurt, and the raiders do not walk round them.
