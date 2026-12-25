# Charged techniques

Hold a move's button and let go: the move goes off charged, and now its element's own technique goes with it.

| Element | Technique | What it does |
| --- | --- | --- |
| Tide | Pressure Jet | a tight jet straight ahead; soaks and shoves |
| Stone | Seismic Boulder | a boulder comes down on the foe ahead; hits everyone round it, throws them up |
| Flame | Fire Lance | the fastest and thinnest; the most damage to whoever stands in line |
| Gale | Wind Shear | 3.8 m wide and 3.4 m high, so a side step or a jump does not get out of it; the hardest shove |

## What was there and what this adds

Holding, the bigger and harder move, the stance, the ring closing on the ground and the bar are the game's
(`src/game/hold-charge.ts`, `src/features/hold-charge/`), the rising hum is `src/features/warrior-audio/`'s. This folder
adds the element round both hands, four rising notes on the way to a full charge (each once), and the techniques.

- **Where**: every mode with the move buttons (Duel, Trial, Siege, Last Stand ...) and the throws from a city's wall in
  Defend, where the throw flies with a second one of its element.
- **Which holds**: the attacks on the five move buttons (keys 1-5), which already charge. Punch held still goes on with the
  chain of blows. The computer's fighters and Online 1v1 do not charge.
- **How strong**: nothing under 30% of a charge; from there 45% to 100% of the numbers in `rules.ts`. The game's own rules
  for a blow still hold (block, balance between elements, untouchable moments), so the damage seen differs from the table.
- **No page elements**: no button, no CSS, no storage.

## How it is joined

`register.ts` is the plugin. It wraps `drive` / `step` of the moves' runner, `update` of the motion driver, and the city
hero's and the wall's `update`; `unmount` puts all of them back. If something in it throws, it switches itself off and the
game goes on. `seam.ts` is the only file that knows the engine's modules by name (two of those files have older names, which
only `src/game` can change).

- `rules.ts` every number (pure) · `release.ts` the technique on its way (pure, one object used again and again)
- `looks.ts` hands, technique, wake: one instanced mesh, one program, one draw call, no light; calmer with Reduce Motion
- `sound.ts` the rising notes, on the Effects bus, so mute and the slider hold

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/charged-techniques/charged-techniques.test.ts
```

Every element at four frame rates and three distances, cover, crowds, Gale against a side step, a jump and a runner, the
wall, and the motion graph's memory with the plugin on (limit 6,000 bytes a tick).

In the built game (`npm run build` first), about a minute each, PASS / FAIL and pictures:

```bash
MODE=duel SIDE=air OUT=/tmp/pics node src/features/charged-techniques/lab/check.cjs
```

`MODE` duel, siege, trial2 or wall; `SIDE` earth, water, fire or air; `ROOT=<folder>` another build to compare with.
