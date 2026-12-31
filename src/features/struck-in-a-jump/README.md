# struck-in-a-jump

A light blow that meets a fighter on their way up in a jump makes them flinch, and the jump goes on and lands. Before, any scratch
there threw them on their back with their arms out, as if the blow had sent them up.

![Before (top) and now](preview.jpg)

- **Who:** every full fighter (`MotionDrive`), you and your opponents, in every mode. Soldiers of the crowd have clips of their own.
- **Still thrown:** a blow that staggers a jumper, a knockdown, and a blow that sends somebody up, from the ground or in a jump.
- **Looks only:** damage, stun, jump height and speed are the game's.

**Cause:** `motion-drive.ts` takes a body for thrown when it rises faster than 2.4 m/s within 0.2 s of a blow. A jump rises that fast
by itself. A body in the air only loses upward speed, so one that has jumped and has gained none since is on its own way up.

| File | What |
| --- | --- |
| `rules.ts` | Pure: is this rise the fighter's own? |
| `register.ts` | Joins `MotionDrive.update`, `reset` and `tell`: no `flung` in one's own jump, and no flinch so hard that it takes the whole body (that clip stands on straight legs) |
| `lab/check.cjs` | PASS / FAIL and pictures in the built game |

Test: `tests/struck-in-a-jump.vitest.ts`, with real fighters' skeletons and clips on the game's own movement rules.
