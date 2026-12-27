# ref-sprint-responsiveness

A sprint that answers at once, in the walkable Base (its walls too) and in every match. Nothing on the page, no mesh, no
lights, no AudioContext of its own.

| | what is added |
| --- | --- |
| the gear (Base) | the walk stays 1.6 m/s until a sprint is asked for; then the pace grows gently out of the walk and breaks into the sprint: 98% of it after about 0.4 s instead of 0.75 s. The top speed is the walker's own |
| the way it wants to go (Base) | the body is told where the stick points, as a match tells its fighters. Without it every cut looked like a stop, and the hero fell into the idle stance in the middle of it. A reversal now plays the planted turn |
| cuts and reversals | the trunk goes the way the feet push, 9 degrees at most on top of what is there, chest first, within three frames; on a straight nothing of it is left |
| dust | the player's own running dust comes as the drawn boots land (a breath) and push off (the spray), out of the game's own pool. A match used to throw it at every 0.8 m of ground |
| beat | a low pulse under the game's footsteps: a round heel at a walk, a short knock at a run, and at a sprint a swelling push as the boot leaves the ground. Through the Effects bus, so sliders, mute and limiter hold |

Reduce Motion turns the lean off. A blow, a guard, a dodge, a jump or a fall has the body to itself.

## What is left alone

- **Speeds.** A match is at its full sprint after 0.20 s already, and its numbers (`MOVE`) belong to everybody in a fight.
- **The stride.** Hips, legs and feet are the library's: metres a stride, cadence, toe reach, toe lift and slip are the same with
  the feature on and off at a walk, a jog and a sprint in both places (`tests/ref-sprint-responsiveness.vitest.ts` prints them).
- Other fighters, and whatever dust is not a step of the player's.

## Files

- `rules.ts` (pure): every number (`SPRINT`), the ramp, `Cut`, `Boot`, which beat and how loud.
- `lean.ts`: lays a cut over the finished pose, from the lower back up.
- `dust.ts`: holds the player's own step dust back until the boots do it (`FootKicks.kick`).
- `pulse.ts`: the three beats, made on the device with `src/audio/dsp.ts`, at most three at once.
- `register.ts`: the plugin. Nobody hands out the Base's walker or the body that is being posed, so `BaseWalker.update`,
  `CityStand.step`, `MotionDrive.update` / `reset` and `MotionBody.write` are wrapped while it is on and put back when it goes.
- `lab/check.cjs`: the running game, PASS / FAIL and strips (`BEFORE=1` shows it without the feature).

## Limits

- Only bodies moved by the motion library: the samurai that stands in when a fighter's file cannot be had is left as it is.
- On the walls in Defend the pace is the stand's own; cuts, dust and beat work there as well.
