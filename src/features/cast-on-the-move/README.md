# Skills are walked through

A skill thrown while circling a foe or backing off is stepped through: the boots go on under it as in a plain walk. Before, both
skated along the floor until the skill was over.

![Flame circling and throwing Fireball, a picture every 1/20 s: before (top) and now](preview.jpg)

- **Who:** every fighter the motion library moves, in every match mode, foes too; every skill the game lets the legs walk under
  (`stride` in the move tables: 27 of them).
- **Looks only.** Speed, reach, damage and timing are the game's. No button, nothing on the page, no light, no sound.
- **Not touched, to the last bone:** standing, walking, jogging, sprinting, sidesteps, a guard, the hero of the walkable base,
  punches, kicks, a skill from a stand, a skill that plants the feet.

`tests/cast-on-the-move.vitest.ts` prints how much of the way the boots slide for each skill and way, before, now and in a plain walk
of that pace. (No more than 2.5 cm up and faster than 0.5 m/s, both boots together: 200% is both all the way. A boot that rolls off
the floor counts too, which is why a walk is not 0.)

## What was wrong

1. **The hips went after the hands.** A throw turns the chest further than the waist gives, and `turnHips` (`motion-graph.ts`) takes
   the hips along. The stride is laid out by the hips, so it swung round with them and tore the boots off their spots.
2. **`duel-sidestep-footwork` stopped lifting the boots,** for the graph calls a stride under a skill by another name.
3. **Half a stride and half a stance** below 1.3 m/s (`GRAPH.carried`): a mix stands on neither boot. Skills that push the body ahead
   while it backs off are that slow.

## How

`rules.ts` (pure) says when the legs walk under a skill, by the share of them the game itself leaves to the walk, and how
far the pelvis turns. `register.ts` lets the hips that the legs hang on keep to the way they go; the pelvis turns on them after the
chest by the law the hips had, up to 46 degrees. The footwork is told that this is a stride.

It wraps `moves` of the drive, `legsShare`, `turnHips`, `standPose` and `swivel` of the graph, which are private, and `Footwork.apply`
of `duel-sidestep-footwork`. The test fails if they are renamed.

`punch-on-the-move` (a pull request of its own) does the same for punches, on the same functions. Neither needs the other.

## Limits

- As a skill takes the legs over and gives them back (about a tenth of a second each) the boots still slip.
- Wind Tunnel pushes its caster ahead: whoever backs off in it goes nowhere, and the boots shuffle.
- Air Shield and Cyclone go once round. On legs that walk straight on the chest is a little behind: the hands are elsewhere on the
  circle as they go off (up to 58 cm).
- Backing off in Blazing Crescent, the fighter stands 24 cm higher than before, as high as in one thrown sideways.

## Checks

```bash
npx vitest run tests/cast-on-the-move.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/cast-on-the-move/lab/check.cjs   # OWN=air WAY=back SIZE=390x844 MOVE=air-blade
```
