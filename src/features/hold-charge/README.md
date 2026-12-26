# Charged moves: how they look

Hold a move's button and it charges; let go and it goes off, bigger and harder. This folder only shows it. The rules (the
0.18 s tap, 1.15 s to a full charge, what each element makes of it) are in `src/game/hold-charge.ts`, which also says what goes
on now: `chargeNow.match` for the moves of a match, `chargeNow.wall` for the throws from a city's wall.

| File | What |
| --- | --- |
| `register.ts` | the plugin: finds the hero's body (`MotionDrive.update` is wrapped), puts the glow at their feet and the bar on the page |
| `stance.ts` | pure: the grounded stance per element (Stone hauls a rock up, Flame sights and draws a fist back, Tide holds a ball of water, Gale winds the air up), and the slam as the blow goes off (Stone smashes the ground) |
| `glow.ts` | motes drawn in and a closing ring on the ground, two draw calls and two programs for all four elements, no light of its own |
| `bar.ts` | the bar (`ebch-` CSS): there only while something charges, 0 to 100 %, a flash when full and a slow pulse while held. On a phone in a match it is a line of the stamina's own column (`.ebe-base`), so it lies over neither the stamina nor a move |
| `rules.ts` | pure: colours, counts per quality, what the bar shows |

- Reduce Motion: no flash, no pulse, no trembling, slower motes. Low quality: 36 motes instead of 72 or 120.
- What charges: every attack of the move pages. What answers a blow or carries the hero does not (walls, Dodge, Block, Break-Free,
  rides and shields: `canCharge`), nor does a follow-up. The computer's fighters do not charge, and neither does Online 1v1.
- Lost without a throw: a stun, a jump, Block, a punch, another move, a touch the system takes away.
- Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/hold-charge/hold-charge.test.ts`.
  In the built game: `WHERE=duel SIDE=earth node tools/shots/hold-charge.cjs` (`WHERE=wall`, `PHONE=1`, `VIEW=390x844`, `OUT=<folder>`).
