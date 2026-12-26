# Hero combat telegraph poses

A layer over the blows heroes already throw, so that each one can be read: the shoulders and hips coil before it, the
hands finish it in the way of the faction, and the body settles back to its upright guard. No clip is replaced, and the
moment a blow lands, its reach and its damage are untouched: this is looks only.

| Faction | Wind-up and follow-through |
| --- | --- |
| Flame | short, sharp: a quick coil and a straight thrust, wrist snapping |
| Tide | long and flowing: the hands roll over one after the other in an arc |
| Stone | low and rooted: the hips sink into the stomp, the trunk hardly sways |
| Gale | the widest turn: a spiral that sweeps on past the blow |

## Files

- `flourish.ts` (pure): the keys per faction (`FLOURISH`) on a clock of its own: 0 wind-up, 1 the blow lands, 2 the
  follow-through is spent, 3 on guard.
- `layer.ts` (pure): `Telegraph`, one body's clock (from the combo, the cast or the element move the game shows);
  `layFlourish`, the result over a finished pose. The boots stay where the pose has them. Numbers in `TELEGRAPH`.
- `register.ts`: the plugin. It wraps `MotionDrive.prototype.update` (every body the motion library moves, foes too) and
  puts the original back on unmount. If the layer ever throws, it switches itself off and the game goes on without it.

A dodge, dash, block, stagger, stun, knock-down, flight, ground pound or flip takes the body at once: the flourish lets go
within 0.12 s. While a walk or a run carries the legs, hips and legs are left out of it: only the upper body winds up, and the
stride stays the library's own. It is laid into the pose the graph has just made (made afresh each tick), so features that
come after it add to it and do not wipe it.

## Limits

- Only bodies the motion library moves have it. The older samurai bodies (used when the exported fighters cannot be
  loaded) and crowd soldiers do not.
- It wraps a method of a game class, for there is no hook between a pose and its bones. If another feature
  has wrapped it later, this one leaves that in place on unmount and only passes on.

## Checks

    node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/hero-combat-telegraph-poses/hero-combat-telegraph-poses.test.ts

With `npm run dev` running: `lab/strip.cjs` (filmstrips, before and after) and `lab/match.cjs` (PASS / FAIL in a real
match; `MODE=trial2 EL=water`).
