# Defend wall-archers

In the raid on the walkable base ("Defend") eight of the city's archers hold the front battlement, whatever order the
garrison is under. They shoot by themselves. A plugin (`AGENTS.md`): nothing outside this folder was changed.

- **Where**: in the gaps over the gate road that the garrison's own bows leave free, two on each side of the gate and two
  farther out on each side. If somebody of the garrison is posted in their gap, they step aside.
- **Volleys**: one every 6.5 s while a raider is within 46 m, one archer after another. Flame embers that burn, Tide ice that
  slows, Stone rocks that stagger, Gale crescents that shove.
- **At the gate**: as soon as a raider is within 12 m of it, the four archers over the gate all shoot at one of them, a ram
  before anybody else, until it falls. The other four go on at the road, each at a raider of their own.
- **Volley Focus**: a small on/off button in the raid's Orders drawer. On: all eight at one mark, wherever it is. It begins
  each raid switched off. Nothing is added to the screen while the drawer is shut, and there is no key for it.
- An archer with a raider on the wall within 4 m does not shoot: ladders are worth throwing down.

## Files

| File | |
| --- | --- |
| `register.ts` | the plugin: finds the raid (hook `cityRaid`), loads the rest when the city is entered |
| `rules.ts` | pure: every number, the posts, whom they shoot at |
| `archers.ts` | one raid's archers (no page); they shoot through the raid's own `shots` |
| `bodies.ts` | the garrison's figures, in the hero's body from `realistic-ai-characters` |
| `focus.ts` | the button in the drawer |
| `live.ts` | joins these over one raid, on the raid's own clock |

Volleys are drawn, heard and counted as the garrison's own shots are. No light, no shader of its own; at most three draw
calls for the archers. Without the Orders drawer there is no Volley Focus, and they shoot all the same.

## Balance

Whole raids of five waves (`lab/balance.ts`, one seed; the wave it is lost in, or the gate's lowest health):

| | nobody helps the garrison: without / with / Focus | well defended: without / with / Focus |
| --- | --- | --- |
| Stone | lost in 2 / 2 / 2 | held, 0.82 / 0.89 / 0.88 |
| Tide | lost in 2 / 3 / 3 | held, 0.99 / 1.00 / 0.97 |
| Flame | lost in 2 / 2 / 3 | held, 0.94 / 0.97 / 0.97 |
| Gale | lost in 2 / 2 / 2 | held, 0.16 / 0.33 / 0.34 |

A tick costs some 270 bytes, volleys counted in (`motion-graph.ts` is not touched).

## Limits

- Only the raid with waves. The War Gate's siege has walls and squads of its own (`bases/siege`) and is not touched.
- The archers cannot be struck, and are not counted under Army.

## Checks

```bash
node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/defend-wall-archers/defend-wall-archers.test.ts
SIZE=844x390 OUT=/tmp/shots node src/features/defend-wall-archers/lab/check.cjs   # npm run build first; also 390x844
```

`tests/defend-wall-archers.vitest.ts` runs the first in `npm test`.
