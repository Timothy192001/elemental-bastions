# Rules for agents working in this repository

Read `CLAUDE.md` first (stack, commands, file map, conventions), then `docs/LESSONS_LEARNED.md` (what went wrong before).
This file holds the playbook every session keeps to, Claude's and Astra's alike, and the rule for adding a feature, made
so that several sessions can work at the same time without a merge conflict.

## The playbook

1. **Features are plugins.** A new feature is `src/features/<name>/register.ts` and what lies beside it. Do not touch
   `src/game/game.ts` unless Timothy explicitly asks for it in this task.
2. **Measure both phone screens.** For every screen you change, check the boxes of its buttons and bars at **844x390 and
   390x844**: nothing overlaps, sticks out or lies under the notch. On the built game (setup: `tools/visual-critic/README.md`):

   ```bash
   node tools/visual-critic/capture.mjs --sizes phone-landscape,phone-portrait --strict
   ```

   It opens the menu, mode menu, walkable base, City Defense and Duel. Measure any other screen yourself;
   `tools/shots/phone-layout.cjs` does the match HUD held sideways, with notches.
3. **Original names only.** The four factions are **Flame, Tide, Stone and Gale**. No name, move, place or wording of
   somebody else's franchise, on screen or in ids, file names, comments, commits and PRs. What is out, and what to write
   instead: `docs/elemental-bases/ip-audit/safe.mjs`. Older code still has some of it; do not copy it into anything new.
4. **Reuse before you invent.** Look in this repository first, then for a proven pattern with an MIT or similarly free
   licence:

   | For | Take |
   | --- | --- |
   | Many of one thing | one `THREE.InstancedMesh`: `src/game/ground-decals.ts` |
   | Things that come and go in a fight | a pool made up front, nothing allocated in a frame: `src/vfx/astra-shaders/pool.ts`, `src/game/fx.ts` |
   | Surfaces | procedural PBR maps: `src/art/surface-textures.ts` |
   | Random placement | a seeded source, never `Math.random()`: `makeRng(seed)` in `src/bases/core/` |

   Code or assets from outside: check the licence, keep its notice and add it to `docs/LICENSES.md`. No copyleft, and
   nothing whose source is unknown.
5. **Write the lesson down.** Whenever you fix a recurring bug or bottleneck, add one line to `docs/LESSONS_LEARNED.md` in
   the same PR.

## Guardrails

Each has been broken before; the story and the test that holds it are in `docs/LESSONS_LEARNED.md`.

- **Footsteps** sound when a boot touches the ground, never per print or per metre.
- **Sound** goes through the game's one `AudioContext` and one limiter. A feature opens no context of its own.
- **Per-frame code** stays under 6,000 bytes of garbage a tick, motion graph included, on **Node 22** (CI's; Node 24
  hides some). Write hot vector and quaternion maths out inline into fixed arrays: no `Math.hypot`, `**` or array
  destructuring.
- **A button that spends** takes no second press for about 0.45 s after it has paid.
- **Settled, never to be reverted or replaced:** the loading picture `./art/loading-battle-realistic.jpg` in `index.html`,
  and Trial 2's locomotion (`src/game/motion-gait.ts`, `src/game/motion-graph.ts`).
- **A fix counts once seen in the built game** (`npm run build`, not the dev server) at 390x844 and 844x390.

### Locomotion

For any change that touches how a body walks, jogs or sprints. The settled gait above stays settled; these hold when a task
does ask for a change.

- **Never raise cadence to hide unrealism.** Cadence and stride length are tied: ground per stride = speed / cycles per
  second. Faster turnover with shorter steps looks like running in place.
- **Planted feet stay still in world space.** Fix slip by timing or reach, never by shrinking the stride below its natural
  length.
- **Report the numbers, before and after**, for walk, jog and sprint, in Base and in a match: ground covered per stride, toe
  reach ahead of the pelvis, toe lift, mid-stance foot slip.
- **Compare side-view strips over a ground grid** with the last version Timothy said looked good (for the short strides of
  #440 and #441: `b00c9e1d`), not only with the commit before yours. Passing tests or a merged PR is not proof.
- **Sprint target: an Olympic sprinter's mechanics.** Torso lean about 15-22 degrees, high knee drive, full hip extension and
  push-off, arms bent about 90 degrees swinging front to back past the hip, a steady head.
- **Base moves at a relaxed human walk by default**; it sprints only on deliberate sprint input. Duel, Attack and Defend
  move looser and more athletically.
- **When realism stalls, take real movement, not more sine tweaks.** The library's locomotion clips are keyed by hand
  (`public/models/forge/CREDITS.txt`: no motion capture). Prefer the shapes of free real sources: Quaternius UAL (CC0, in
  `public/models/rigged/captain_anims.glb`) or CMU motion capture through `tools/rigging/mocap.py` (free to use; keep its
  credit).

## A feature is a plugin folder

1. Everything a feature needs lives in `src/features/<name>/`. Its door is `src/features/<name>/register.ts`, and its
   default export is a `FeaturePlugin`. The registry finds it by its path: there is no list to add it to.
2. **Never edit `src/game/game.ts` in a feature PR** (unless Timothy explicitly asked for it). Nor
   `src/features/registry.ts`, `src/features/types.ts` or another feature's folder.
3. If the context lacks something, use `ctx.hook(name, ...)`: it reaches every `window.__bastions` hook. If there is no
   hook either, stop and say so; a new one is a PR of its own that adds no feature.
4. Do not import from `game.ts` (it imports the registry, so that is a cycle). Types (`import type`) are fine, and so are
   the other modules of `src/game` and the `index.ts` of a folder in `src/bases`.

```ts
// src/features/rain-bell/register.ts
import type { FeaturePlugin } from '../types.ts'

let bell: HTMLElement | null = null

const plugin: FeaturePlugin = {
  id: 'rain-bell', // the folder's name
  label: 'Rain bell',
  mount() {
    bell = document.createElement('div')
    bell.className = 'ebrb'
    document.body.append(bell)
    return () => bell?.remove()
  },
  onModeChange(_ctx, mode) {
    if (bell) bell.hidden = mode !== 'city'
  },
}

export default plugin
```

## What the registry does

| | |
| --- | --- |
| `mount(ctx)` | once, when the game has been built, still behind the loading screen; return a function that takes everything away |
| `update(ctx, dt)` | every frame on every screen, paused or not; `dt` is real seconds, at most 0.1 |
| `onModeChange(ctx, mode)` | once after `mount`, then at each change: `'menu'`, `'city'`, `'visit'`, `'base'` or a match's mode (`'duel'`, `'stand'`, ...). A rematch in the same mode is no change: watch `ctx.phase` |

- Features run in the order of their folders' names. Do not rely on another one being there.
- A feature that throws is switched off for the rest of the visit, its cleanup is called and the console names it.
- The context reads the game anew each time: keep `ctx`, not what it returned. In `'city'` and `'visit'` the picture is
  another renderer's: `ctx.scene` is the match field and is not drawn there.

## Manners

- Every feature is in the first download. Load anything large with `import()` when it is first needed.
- Own CSS prefix (`eb??-`, not one in `CLAUDE.md`'s list), injected by the feature; phones come first, held
  sideways (844x390, with a notch) and upright (390x844); buttons at least 44 px.
- `update` runs in the frame: allocate nothing there, and touch the page only when something has changed.
- Lights, and materials that make other shaders recompile, freeze phones in a match (`CLAUDE.md`, "Phone speed").
- Rules that can be pure go in a file of their own, with a `*.test.ts` beside `register.ts`.
- `package.json`, `CLAUDE.md` and `public/sw.js` are touched by everyone: say in the PR what they need (the test's command,
  the CSS prefix, a new `VERSION`) and let whoever merges the wave add it.

## Before a PR

```bash
npx tsc --noEmit && npm run build && npm test
```

`npm test` begins with `npm run test:features` (`tests/feature-plugins.vitest.ts`), which finds your folder by itself: `id`
is the folder's name, `label` is not empty, and there is at least one of `mount`, `update` and `onModeChange`. A feature's
own `*.test.ts` runs only once its command is in `package.json` (last point above).

Try it in the built game: `?qa=1` in the address puts a bar on the page that jumps to the walkable base, the upper wall, a
boss wave, the wardrobe and a duel, with frames and draw calls beside it. Do not deploy; a push to `main` publishes.
