# Siege champion body

In a base siege (Attack and Defend at the War Gate) the enemy's champion is some 3 to 4 m tall, and the hero could walk right into
it and vanish. Now it has a body: the hero stops at it, and is seen through it when it stands between them and the camera. No
button, nothing on the page.

![Before (left) and now: running from the Stone Colossus, and round it](preview.jpg)

| | |
| --- | --- |
| **Solid** | the hero is held at its surface and slides round it. One it comes down on (Gale's leaps) is let out in about a quarter of a second, not thrown. While it drops in, leaps or falls apart it is in nobody's way, and a glider passes over its head |
| **Seen through** | what hides the hero is left out but for a ghost of 7%; what is much nearer to the camera than the hero thins to 40%; at the lens nothing is left |
| **Not changed** | its strikes, the marked ground, its health and its shadow; how fast the hero walks and sprints; the camera |

## Measured

`lab/check.cjs`, half a minute of the same fight in the built game, 64 moments, Gale against the Stone Colossus:

| | Before | Now |
| --- | --- | --- |
| Moments with more than half of the hero hidden | 14 | 0 |
| Hidden on average | 19.0% | 1.3% |
| Longest the hero stood inside the champion | 2.15 s | 0 s |

## How

- `body.ts` lies over `SiegeBossModel.pose`, which every champion is drawn by. At a model's first pose, before anything of it is
  compiled, `glass.ts` adds one piece of shader to its five materials (the armour of `astra-siege-champion-bosses` wears the
  same ones). No new mesh, material, light or draw call, and no program more.
- The camera's place and the hero's chest are `SEE`'s (`src/game/see-through.ts`), which makes the holes in walls and rocks. `see-through.ts`
  leaves skinned meshes out, and `siege-clear-view` only knows the soldiers of the crowd: nobody saw to the champion.
- `register.ts` joins the siege as a follower: it is stepped before the hero moves, in the same tick, and puts them back with the hook
  `warp`. The champion is no collider: the camera keeps clear of those and would jump to the hero each time it passed behind them.
- `rules.ts` is pure: every number, `leftOut` (the shader's own sum) and `Hold`.

## Limits

- War Gate sieges only. The raids on the walkable city have champions of the same make, but another camera and hero.
- Soldiers still walk through it, and the hero through the enemy's hero.
- Checked in a software-rendered browser, not on a phone.

## Checks

```bash
npx vitest run tests/siege-champion-body.vitest.ts     # runs in npm run test:features
npm run build && FOE=stone OWN=gale OUT=shots/champion node src/features/siege-champion-body/lab/check.cjs   # its head says the rest
```
