# claude-run-cast-blend

The player's body flows from a walk into a sprint, from a sprint into a cast and out of the cast into the sprint again, in the
walkable Base and in every match. While a cast has the chest and the legs run on under it, the shoulders keep turning against
the knees. No button, nothing on the page, nothing drawn, no sound.

## What was wrong

The motion graph lets one clip flow into the next. The sprint's stride, knees, arms and lean are laid over its pose by other
features, and those come and go with the graph's state: from one frame to the next, unseen by the graph's own blending. So the
arms and legs jumped by up to 130 degrees in the frame in which a run gave way to a cast or came back, and the hips by 7 cm
(19 in the built game: the body stood up out of a low cast in one picture).

| five fighters at 60 frames a second, degrees in the one frame of the change | before | now |
| --- | --- | --- |
| arms, a sprint into a cast and out of it (a sprint's own arms: 14) | 58-134 | 10-11 |
| thighs and shins, the same (a sprint's own: 28) | 29-87 | 10-18 |
| hips up or down, the same (cm) | 0.5-6.6 | 0.2-0.8 |
| Base, 40 walks opened into the sprint: frames with a leg past 33 degrees | 44 | 4 |
| shoulders against the knees while a cast has the chest (turned by this) | 0 | 17-23 from side to side |

## How

- `blend.ts` `HandOver` stands after everything else that shapes the body. It remembers how the bones were shown. At a change
  between a run and a cast each limb goes on as it went, and what is left of the old pose runs out over the new one: 0.17 s
  into a cast, but always done by its strike, and 0.26 s out of it.
- **Legs** have a spring of their own, for the next step waits for them. A foot low over the ground takes no part, a boot that
  is down is where the stride wants it within a frame or two, and none goes through the ground on the way.
- **The hips' height** has a spring as well. The knees make up for it, so the ankles stay where they were, and the hips never
  go higher than the leg that stands is long.
- **A limb that turns faster than any stride does** while the legs carry the body (`BLEND.thigh`, `shin`, `arm`, `forearm`, `rise`:
  measured, with a margin) is a layer that has just come in: it is held to that, and the rest follows by a spring. That is
  the Base's walk into its sprint, and the arms as the stride picks up again after a cast.
- **The shoulders' turn** is up to 0.22 rad each way, from 2 m/s on, split over the upper back
  and taken back by neck and head. It is gone
  from 0.07 s before a cast's strike to 0.08 s after it, so the hands are where the cast wants them. Off with Reduce motion.
  A plain run is left alone: its shoulders turn against its knees in full already.

## What is left alone

- **Walk, jog and sprint once they are settled**: to the last bit the same with the feature and without it (the test compares
  every bone at 0, 1.6, 3, 3.9, 5.15, 6.9 and 9.1 m/s, at 30, 60 and 120 frames a second). Cadence, stride and speeds are the game's.
- Dodges, guards, blows, falls, jumps and flight: they begin nothing here; what is under way runs out.
- The pose the strike lands in, other fighters, cloth and fingers.

## Files

- `rules.ts` (pure): every number (`BLEND`) and the curves.
- `blend.ts`: `HandOver`, on fixed arrays.
- `register.ts`: the plugin. `MotionDrive.update` is wrapped from the first frame on, outside what the other features put round
  it, and put back when it goes. A mistake in here switches the feature off and is named in the console; the game goes on.
- `lab/check.cjs`: the built game, PASS / FAIL (`ROOT` of a build without the feature and `BEFORE=1` print how it was).
- `tests/claude-run-cast-blend.vitest.ts`: the exported fighters with every feature that shapes the player's body mounted
  (`VERBOSE=1` prints the numbers). The motion graph and this together leave about 4,800 bytes a tick, some 300 of them this one's.

## Limits

- A step that is set down while its leg is still on the way slides up to 2.6 cm further than before, once.
- When the sprint's stride comes in while a boot is still on the ground, the boot stays where it is and the knee is not held:
  those are the four frames left in the Base.
- Fast parts of a cast's own clip (a wind-up, a throw) are as fast as they were made.
