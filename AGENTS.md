# Rules for agents working in this repository

Read `CLAUDE.md` first: stack, commands, file map, conventions. This file is the rule for adding a feature, made so that
several sessions can work at the same time without a merge conflict.

## A feature is a plugin folder

1. Everything a feature needs lives in `src/features/<name>/`. Its door is `src/features/<name>/register.ts`, and its
   default export is a `FeaturePlugin`. The registry finds it by its path: there is no list to add it to.
2. **Never edit `src/game/game.ts` in a feature PR.** Nor `src/features/registry.ts`, `src/features/types.ts` or another
   feature's folder.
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
- Own CSS prefix (`eb??-`, not one in `CLAUDE.md`'s list), injected by the feature; phones held sideways (844x390, with a
  notch) come first; buttons at least 44 px.
- `update` runs in the frame: allocate nothing there, and touch the page only when something has changed.
- Lights, and materials that make other shaders recompile, freeze phones in a match (`CLAUDE.md`, "Phone speed").
- Rules that can be pure go in a file of their own, with a `*.test.ts` beside `register.ts`.
- `package.json`, `CLAUDE.md` and `public/sw.js` are touched by everyone: say in the PR what they need (the test's command,
  the CSS prefix, a new `VERSION`) and let whoever merges the wave add it.

## Before a PR

```bash
npx tsc --noEmit && npm run build && npm test
```

Try it in the built game: `?qa=1` in the address puts a bar on the page that jumps to the walkable base, the upper wall, a
boss wave, the wardrobe and a duel, with frames and draw calls beside it. Do not deploy; a push to `main` publishes.
