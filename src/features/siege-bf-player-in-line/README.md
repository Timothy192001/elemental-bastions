# The hero fights in the line

Siege redesign 10/13. In the player's own attack on a base (War Gate, Attack) the hero used to run ahead alone while the
squads held their own places. Now the soldiers near the hero fight beside them. No button, nothing new on the page; the
hero's own walk, sprint and blows are untouched. Defend, raids, Last Stand, 1v1, Fortress and the rest are as they were.

| The hero | The soldiers near them |
| --- | --- |
| stands among the army | the nearest ten (whose own place is within 13 m) take places abreast of the hero and in a second rank behind, facing the front; within about a second |
| walks or runs on | the line keeps level (aimed 0.35 s ahead of the hero, at a soldier's run, at most 5.4 m/s); they are never pulled back toward the camp |
| runs at someone | allies in the way step aside; nobody stands inside the hero's body |
| holds still with foes within 28 m | the line closes up and braces: fists up in the guard (also where `siege-ranks-at-ease` would let them stand easy) |
| is attacked from a side | the line wheels (2.4 rad/s) to face a foe within 7 m: the flank is covered |
| beats an enemy elemental fighter (struck within 6 s, or within 7 m) | allies within 20 m cheer (`siege-ranks-at-ease`'s fist and arms), then for 4.5 s the line surges 2.4 m past the hero; the announcer says so |
| runs out ahead (fewer than 2 allies within 4.5 m, 5 m past their own front, a foe within 22 m) | up to 8 foes within 16 m go for the hero; the enemy champion comes from 26 m; enemy elemental fighters of `siege-bf-enemy-elemental-fighters` (if it is there) come within 7 m and look for the hero sooner; allies from 24 m come running; said once |
| Follow Hero (Orders drawer) | those squads come first, from 30 m |

- **Only where they go.** Blows, damage, health, orders and who wins are the siege's own. A soldier with a foe in reach keeps
  a third of the pull and fights first. Squads in a Shield March, breaching a wall, on the wall or broken are left alone.
- **Reduce Motion:** nobody throws fists up; the line only surges.
- **Inside the walls** (Stage 2) the squads are the inner siege's units, and `siege-rally-escort` already has them follow.

## How

| File | |
| --- | --- |
| `rules.ts` | pure: every number, the shape of the line, out ahead or not, the hero's pace |
| `line.ts` | pure: `Line`, a follower of the siege (`joinSieges`) that reads the match after each step and keeps per-soldier typed arrays |
| `register.ts` | the plugin |
| `lab/check.cjs` | the built game, both phone sizes |

- The match's own steering (`m.army.steering.steer`, this one match's object) is wrapped: each soldier's target is leaned
  toward the line's place by a weight that grows in 0.3 s and fades in 0.55 s. So separation, braking, the wall and the rocks
  stay the squads' own.
- `SiegeMatch.prototype.follow` (where a champion goes with nobody near) is wrapped for a hero out ahead; `Stage3.strike`
  to know whom the hero struck; `Stage3.init` for the announcer and Reduce Motion; `Stage3.dispose` to let go.
- `Stage3.figure` is wrapped at the first picture, outside every other feature: for a cheering soldier the phase reads as
  the wall's fall, which is when `siege-ranks-at-ease` has attackers cheer; for a braced one the last blow reads 2 s ago,
  which keeps its guard up. Without that feature they simply stand in the guard.
- Everything is given back when the plugin is unmounted.

## Cost

No mesh, light, material or draw call. A step makes no garbage worth measuring (see the test); about 0.1 ms for 150 soldiers.

```bash
npx vitest run tests/siege-bf-player-in-line.vitest.ts
npm run build && OUT=/tmp/line node src/features/siege-bf-player-in-line/lab/check.cjs
```
