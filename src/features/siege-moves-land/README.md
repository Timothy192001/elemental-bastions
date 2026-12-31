# Special moves fell the ranks round the hero

In your own Attack at the War Gate, the ranks of soldiers who fill the field fell to the hero's punches and kicks only. A fireball,
a wave or a slam went through them as if nobody were there. Now every special move that can hurt a foe fells those of the enemy's
ranks it meets, and throws them the way it strikes. No button, nothing on the page.

![Before (left) and now: Tide's wave among Flame's ranks, as it meets them and 0.8 s later](preview.jpg)

- **Who:** the enemy's ranks near the camera, who are real soldiers there (`resolve-conflicts-681-685`). Not those further off, who
  are simple shapes; not your own.
- **Every move of all four factions**, a Ground Pound and what a charged move lets go.
- **The siege is not changed.** The ranks are not counted by it, before or now: no kills, no damage dealt, no style. A shot that
  meets one flies on, so they are no shield for the foes who do count.
- **Thrown** at most 2.6 m, never into a rock or the wall.
- **At most one of them at a time is seen and heard to be struck**, two more each second: ten splashes at once turned the picture white.

## How

The game's own rules of every move are asked, with the ranks in the place of the foes (`sweep.ts`):

1. What goes off at once (a slam, a kick) runs over the runner's list of bodies. While it does, that is a list of ours with the
   ranks at its end; the blows written down for them are taken out again before anybody deals them out.
2. What flies, runs or stands (a fireball, a wave, a wall of flame) is stepped once more in a field where only the ranks are, and
   then has every number back. It is the same object and not a copy, for some moves keep their numbers beside it in a `WeakMap`.

| File | |
| --- | --- |
| `rules.ts` | pure: how far and how high somebody is thrown |
| `ranks.ts` | the ranks as somebody who can be met; who falls, and their way through the air |
| `sweep.ts` | whom a move meets |
| `seam.ts` | the one file that touches the engine's move field |
| `register.ts` | the plugin: `Stage3`'s `init` and `dispose`, the runner's `drive`, `pound`, `step` and `gather` |

It reads and writes private parts of `Living` and asks for them by their shape (`isRanks`). If they change, moves pass the ranks by
again and nothing else happens; the test says so.

## Checks

```bash
npx vitest run tests/siege-moves-land.vitest.ts
npm run build && OUT=<folder outside the repo> node src/features/siege-moves-land/lab/check.cjs   # SIZE=390x844, OWN=stone, MOVES=mountain-spikes
```

The test plays every move with and without the ranks: the blows on the foes and the field after every tick are the same.
