# See over your own guard

Raise your guard and your element's wall goes up in front of you. It stood head-high, between the camera and whoever you
face, so an opponent close by vanished behind it at the moment when their blow has to be read. Your own wall now rises only
as high as you can see over: chest-high from the usual camera.

![Before (top) and now: Flame, Tide, Stone, Gale](preview.jpg)

- **Whose:** the player's, in every match mode. Everybody else's guard is as it was: a wall in front of a foe is their sign.
- **How high:** the look from the camera to an opponent's hips, 1.8 m ahead, is followed to where it passes the wall. It asks
  only where the camera is, not who is there, so it holds for a crowd and nothing jumps when a foe comes or goes. From the
  side or the front, where the wall hides nobody, it is full height.
- **Stone:** a slab in the way stands deeper in the ground, so it is the same rock and not a flatter one. The outer slabs
  stay higher. Their dust stays low and settles in a third of the time.
- **Flame:** the curtain and the flames at its foot are shorter, and the flames move along with you. They stayed where they
  were lit, so whoever walked forward behind their guard walked into them.
- **Looks only.** What a guard stops, parries and costs is `guard.ts`. Nothing on the page, no buttons.

| File | |
| --- | --- |
| `rules.ts` | how high a piece of wall may stand, and all the numbers (pure) |
| `register.ts` | finds your guard and lowers it after `guard-wall.ts` has laid it |
| `lab/check.cjs` | how much of the opponent is seen, in the built game at both phone sizes |

It reads private parts of `src/game/guard-wall.ts` (`slots`, `state`, `rocks`, `rising`, `foot`). If those are renamed,
`tests/guard-see-over.vitest.ts` fails and the walls are head-high again.
