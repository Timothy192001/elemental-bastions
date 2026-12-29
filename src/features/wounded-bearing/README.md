# Wounded bearing

A fighter whose health runs out shows it. Before, one with a tenth of their health left stood exactly like one who had not
been touched, and only the bar at the top told them apart.

![Before (left of each pair) and now: Flame, then a Stone opponent, both nearly beaten](preview.jpg)

From 45% of their health down to 18% it grows: the hips sink over planted boots, the back folds over the hurt side, the
spare hand goes to the ribs, the guard drops, the breath is laboured and the face pained. Healed, they stand up again.

- **Who:** you in every match mode, and the opponent of a duel. Not the walkable base: a hero at home is at ease.
- **When:** only while the body has nothing else to do. A run (gone by 3.2 m/s), blow, block, dodge, jump or hit takes it
  back within about a tenth of a second, so the sprint and its arms are the library's own to the last bone.
- **Looks only.** Nothing on the page, no buttons; damage, speed and timing are not touched. "Reduce motion" keeps the
  bearing and leaves out the breath and the sway.

| File | |
| --- | --- |
| `rules.ts` | how hurt, how much of it shows, all the numbers (pure) |
| `lay.ts` | the pose: trunk, arm to the ribs, hips, boots kept (pure) |
| `register.ts` | finds the two bodies, lays it after the motion library, tells the face |
| `lab/check.cjs` | the drawn bones in the built game, and pictures at both phone sizes |

The hand lies on the cloth as `hero-locomotion-polish/clearance.ts` has measured it. Nearer to the ribs it is inside the robe,
and an opponent's own clearance, which runs after this, pushes it out again.
