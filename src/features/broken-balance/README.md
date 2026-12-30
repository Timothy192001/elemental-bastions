# Broken Balance

A fighter whose Balance is broken cannot act for 1.2 s (you) to 2.6 s (a rival): the opening the whole fight is about. Their body
did not show it, and showed too little afterwards. Now it does both.

![Frame by frame over a break of 2.2 s, before and now: Stone, then Gale](preview.jpg)

- **While it lasts:** the blow throws them back, then they hang over their knees with their arms down. In the last 0.4 s they
  pull themselves up, so the guard comes back as the opening closes. Before, the recoil was stretched into slow motion, both
  arms went up over the head, and for the second half they stood in a guard although they could not act.
- **After it:** their blows are seen again. Before, a fighter's body played no blow for as long again as the break had been: the
  damage and the flames came out of somebody who stood still.

| Built game, a duel | before | now |
| --- | --- | --- |
| Stone's higher hand over the hips while broken | 19 to 74 cm | 4 to 8 cm |
| Gale's | 17 to 67 cm | 5 to 11 cm |
| Flame's furthest hand ahead in a blow right after a break (74 cm unbroken) | 55 cm | 74 cm |
| Tide's (58 cm unbroken) | 49 cm | 58 cm |

- **Who:** every full fighter (`MotionDrive`), in every mode with a Balance bar. Soldiers of the crowd have clips of their own.
- **Gives way** in 0.1 s to a fall, a safety roll, a jump or a dodge, and ends with the stun if that is cut short.
- **Looks only:** how long a break is, damage and timing are the game's. "Reduce motion" keeps the bearing and leaves out the sway
  and the breath. An ordinary stagger, a walk and a sprint are the same to the last bone.

## How

| File | What |
| --- | --- |
| `rules.ts` | when a stagger is a break, when it is over, how much of it shows (pure) |
| `lay.ts` | the pose: trunk, head, hanging arms, hips at a set height, boots kept (pure) |
| `register.ts` | joins `MotionDrive.update` |
| `lab/check.cjs` | PASS / FAIL and pictures in the built game |

- `game.ts` starts `sinceStagger` at minus the length of a break, so that no second stagger is chained on to its end. The side
  effect: the state it hands to the body says `staggered` for twice as long, and a staggered body plays no blow. The break is over
  here when the stun is, and `staggered` is put right from then on, for the body and for what is laid over it.
- A very heavy blow from the front made the library go over backwards on to the ground, stretched over the whole break
  (`combat/hit-reactions` replaces that only for lighter ones). It is the same recoil now.

Test: `tests/broken-balance.vitest.ts`, with real fighters' skeletons and clips and the game's own two timers.
