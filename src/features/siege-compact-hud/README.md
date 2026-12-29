# Compact siege HUD

Attack and Defend at the War Gate, on a phone. Twelve buttons the size of a duel's stood on the glass all the time, though
half of a siege is a march with nothing to throw at.

| | Before | Now |
| --- | --- | --- |
| On the march | 12 buttons | **7**: the five moves are away, and the Set button says "5 Moves" |
| A foe within 32 m, a wall or turret within 24 m, a hit taken, a move charging | 12 | 12, all smaller (86%), none under 44 px |
| Orders | 105 x 48 | 88 x 44 |
| Share of an 844x390 page under buttons | 16% | 12% in a fight, 8% on the march |

- **Nothing is lost and no button is added.** A tap on "5 Moves" brings the five out for 8 s, on the same page of moves; the
  next tap turns the page as ever. They go 4 s after the last reason to have them out, and need 5 m more to go than to come.
- A siege begins with them out, so everybody sees them once.
- Punch, Jump, Dodge and Block always stay. Keyboard, controller and wide screens are unchanged; so are duels and the raid on
  the walkable base, whose buttons are its own.
- The size follows the HUD size setting. Reduce Motion: they come and go without a fade.

Files: `tuck.ts` pure, when they are away (`TUCK`: every number). `styles.ts` CSS (`ebtu-`). `register.ts` the plugin: it looks
at the field five times a second and writes to the page only on a change (about 0.3 KB of garbage a tick).

Tests: `tests/siege-compact-hud.vitest.ts`. In the built game, with real touches, both ways round:

```bash
npm run build && SIDE=attacker EL=flame node src/features/siege-compact-hud/lab/check.cjs   # SIDE=defender, OUT=<folder>
```
