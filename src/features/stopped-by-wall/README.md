# Stopped by a wall

Sprint into a wall at home and the hero catches themselves on it: they brake over the last steps, both hands go up onto the stone, the
elbows give, and they push off and stand. Before, they ran on at 7.2 m/s with a hand and a knee in the stone and stopped dead.

![Into the wall of the yard, a picture every 1/15 s: before (top) and now, then the page on a phone](preview.jpg)

| Flame into the yard's wall (built game) | before | now |
| --- | --- | --- |
| Speed a moment before they stop | 7.2 m/s | 2.2 m/s |
| Both palms on the stone | never | 0.35 s |

- **Who:** the hero of the walkable base and of a base that is visited, all four factions. Matches, sieges and the walls in Defend have
  other movement code and are not touched.
- **When:** faster than 2.8 m/s into something at least 1.7 m high, and more against it than along it. The 1.60 m/s walk just stops, as
  before; so does a run at a crate or a rail.
- **Each hand finds the stone for itself**, up to 42 cm behind the foot of the wall that stops the walker. No stone there (a post, the
  end of a wall): that hand stays down.
- **Steering:** only the speed that goes *into* the wall is braked, over the last 0.8 m. Along it they are as quick as ever, and the
  stick turns them away at once. They end where they always ended, less than 0.2 s later.
- No button, nothing on the page, nothing drawn, no sound.

## Files

| File | |
| --- | --- |
| `rules.ts` | pure: the wall ahead, how fast it may be met, when the hands are up (`CATCH` has every number) |
| `surface.ts` | where the stone is drawn at the height of a hand; asked twice for each wall that is run into |
| `arms.ts` | the pose: back, arms and palms (`ARMS`) |
| `register.ts` | the plugin: beside `BaseWalker.update` and `BaseHero.update` |

The pose is laid over the finished one and taken off again before the next, so the motion library never blends from it. It reads
`shapes` of `BaseWalker`, which is private; the test fails if that is renamed.

Cost: about 0.6 KB a tick with the hands up; the look for the stone takes about 3.5 ms, once a wall, in a software-rendered desktop
Chromium. It has not been timed on a phone.

## Checks

```bash
npx vitest run tests/stopped-by-wall.vitest.ts   # in `npm test`
npm run build && OWN=tide OUT=<folder> node src/features/stopped-by-wall/lab/check.cjs   # ROOT=<older build> shows what it was
```
