# Elemental Bastions — agent instructions

Elemental Bastions is a phone-first, single-player browser game. It is a static site and PWA built with Vite 6, strict TypeScript 5.7 and Three.js 0.170. It has no backend. The person you work for is Timothy. This one file is the shared playbook for every agent: Claude, Astra/Codex and others. The full old notes are archived in docs/agent-history.md for reference only; do not load them routinely.

## Hard rules

1. **Zero new permanent HUD buttons.** New controls go in existing drawers, menus, the pause screen or Settings, or appear only while needed.
2. **Original names only.** The factions are Flame, Tide, Stone and Gale (Earth/Water/Fire/Air in code). Never use the words avatar, bend or bender, or any other franchise's names, moves, places or wording. This applies on screen and in ids, file names, comments, commits and PRs. Older code is not a precedent. The banned list and alternatives are in `docs/elemental-bases/ip-audit/safe.mjs`.
3. **Allocation budgets per tick, on Node 22 (CI's version):**
   - Motion graphs stay under 6,000 bytes.
   - `tests/ref-vibrant-arena-atmosphere.vitest.ts` stays under 2,000 bytes per tick.
   - Never loosen a test limit to make it pass.
   - In hot code, write vector and quaternion maths inline into fixed arrays. Do not use `Math.hypot`, `**` or array destructuring there.
4. **Keep the loading screen `./art/loading-battle-realistic.jpg`** in `index.html`. Never revert or replace it.
5. **Keep Last Stand, 1v1/Duel, Fortress and every older mode on the main menu.** Never drop a mode tile.
6. **Features are plugins.** A feature lives in `src/features/<name>/register.ts` (details below).
   - Do not edit the shared glue files unless Timothy explicitly asks in this task: `src/game/game.ts`, `index.html`, `public/sw.js`, `src/features/registry.ts`, `src/features/types.ts`, `package.json`.
   - One rolling integrator owns those files. In your PR, state what they need (test command, CSS prefix, sw `VERSION` bump) and let the integrator add it.
7. **Movement:** the Base walk stays **1.60 m/s**. Sprint must look athletic. The last good movement reference is commit **`b00c9e1d`**. Trial 2's locomotion (`src/game/motion-gait.ts`, `src/game/motion-graph.ts`) is settled; do not revert it.
8. **Reuse before you invent.**
   - Look in this repo first, then for proven open-source code with an MIT or similarly free license. Check the licence, keep its notice and add it to `docs/LICENSES.md`. No copyleft code and nothing of unknown source.
   - For many of one thing, use `THREE.InstancedMesh` (`src/game/ground-decals.ts`).
   - For things that come and go in a fight, use pools made up front (`src/game/fx.ts`).
   - For surfaces, use procedural PBR maps (`src/art/surface-textures.ts`).
   - For random placement, use a seeded RNG (`makeRng(seed)` in `src/bases/core/`), never `Math.random()`.
9. **Gate before merging.** All of these must pass:
   ```bash
   npx tsc --noEmit && npm run build && npm test
   ```
   The GitHub **"PR gate"** workflow (`.github/workflows/pr-gate.yml`) must also be green. If a merge would break the game and the fix isn't simple, stop and say so.
10. **Do not deploy.** A push to `main` publishes to GitHub Pages through `.github/workflows/pages.yml`. Never run `netlify deploy` or any production publish.

## Commands

```bash
npm install
npm run dev          # http://127.0.0.1:47321
npx tsc --noEmit     # strict typecheck
npm run build        # static site in dist/
npm test             # full list of tests is in package.json
npm run test:features
node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/<file>.ts
```

## Feature plugin contract

- The default export of `src/features/<name>/register.ts` is a `FeaturePlugin` (`src/features/types.ts`) with these fields:
  - `id`: the folder name.
  - `label`: must not be empty.
  - At least one of `mount`, `update` or `onModeChange`.
- `registry.ts` finds the plugin by `import.meta.glob`; there is no list to edit.
- `tests/feature-plugins.vitest.ts`, run by `npm test`, checks this metadata.
- **`mount(ctx)`** runs once, behind the loading screen. It returns a cleanup function.
- **`update(ctx, dt)`** runs every frame on every screen, paused or not. `dt` is in real seconds, at most 0.1.
  - Allocate nothing in `update`.
  - Touch the DOM only when something has changed.
- **`onModeChange(ctx, mode)`** receives `'menu' | 'city' | 'visit' | 'base'` or a match `ModeId`. A rematch in the same mode is not a change; watch `ctx.phase`.
- **Context and hooks:**
  - The context is read fresh each time, so keep `ctx`, not the values it returned.
  - In `'city'` and `'visit'` another renderer draws the picture, so `ctx.scene` is not shown there.
  - If the context lacks something, call `ctx.hook(name, ...)`, which reaches the `window.__bastions` hooks. If no hook exists, stop and say so; a new hook is its own PR.
- **What a plugin must not do:**
  - Do not import values from `game.ts`; that creates a cycle. `import type` is fine.
  - Do not rely on other features being present. Plugins run in folder-name order, and one that throws is switched off.
- **Code organisation:**
  - Give each feature its own CSS prefix (`eb??-`), unused elsewhere and injected by the feature. Check existing CSS to avoid collisions.
  - Load large assets with `import()` on first use.
  - Put pure rules in their own file with a `*.test.ts` beside it.

## Directory overview

| Path | Contents |
| --- | --- |
| `src/game/` | Match loop and systems. |
| `src/game/game.ts` | Glue file. Owns runtime state, the frame loop, camera and `window.__bastions` test hooks. |
| `src/game/sim.ts`, `move.ts`, `modes.ts`, `combo.ts`, `guard.ts` | Pure rule modules. Keep `sim.ts` pure, with no DOM, Three.js or I/O. |
| `src/features/` | Plugins. |
| `src/bases/` | Elemental Bases (walkable city, sieges, social). One folder per step; import a folder only through its `index.ts`; shared types live only in `core/`. Rules are pure, DOM code goes in a separate file. |
| `src/audio/`, `src/character/`, `src/progression/`, `src/combat/` | Sound pack, stances and secondary motion, retention loop, hit reactions. |
| `public/` | Models, sfx, the PWA files and `sw.js`. |
| `tools/shots/` | Dev-only Playwright checks and pictures. |
| `tools/*-lab/` | Dev-only viewers. |
| `docs/` | Plans and pictures. |

Each module or folder usually has a README or a header comment; read that instead of guessing.

## Gameplay conventions

- **HUD layout:** kill feed top-left, radar top-right, tickets top-center is the target; check the current layout for collisions.
- **Modes:** anything mode-specific is read from `this.mode` (`modes.ts`).
  - To add a mode, add a `ModeId`, a `MODES` entry and a branch in every switch; TypeScript flags any missing branch.
  - Never use `a.faction === b.faction` to mean "same side"; use the team-aware `foe(a, b)`.
- **Combat Depth systems** (heavies, Surge, Balance and the rest) run only in `usesDepth` modes. Classic modes hide that HUD.

## Movement and locomotion lessons

These apply to any change to walk, jog or sprint:

- **Never raise cadence to hide unrealism.** Ground per stride = speed / cycles per second.
- **Planted feet stay still in world space.** Fix slip with timing or reach, never by shrinking the stride.
- **Report before/after numbers** for walk, jog and sprint, in Base and in a match:
  - stride ground coverage
  - toe reach ahead of the pelvis
  - toe lift
  - mid-stance foot slip
- **Compare side-view strips over a ground grid against that earlier good movement reference**, not only against the previous commit. Use `tools/shots/loco-stride.cjs`.
- **Sprint target: sprinter mechanics.**
  - torso lean of about 15–22°
  - high knee drive
  - full hip extension
  - arms bent about 90° and swinging past the hip
  - a steady head
- **Base walks relaxed by default** and sprints only on deliberate sprint input (Shift or the stick at its rim). Duel, Attack and Defend move more athletically.
- **When realism stalls, use real motion sources** rather than more sine tweaks: Quaternius UAL (CC0) or CMU mocap through `tools/rigging/mocap.py`, keeping its credit.

## Phone and UI checks

- **Check every changed screen at 844×390 and 390×844 in the built game** (`npm run build`, not the dev server). Look for overlaps, controls sticking out, and anything under the notch or outside the safe areas.
  - `node tools/visual-critic/capture.mjs --sizes phone-landscape,phone-portrait --strict` covers the menu, mode menu, base, City Defense and Duel.
  - `tools/shots/phone-layout.cjs` covers the match HUD.
- **Touch targets** are at least 44 px.
- **Overlays:**
  - Stop pointer events from reaching the game.
  - Use a capture-phase key listener with `stopImmediatePropagation`, and remove it on close (a leftover listener once blocked WASD).
  - Exit pointer lock when a modal opens.
  - Restore input after close; WASD and look must work again (regression check).
- **z-index:** HUD 4, pause 18, settings 21, full overlays 40, toasts 60, QA bar 70, loading screen 80. Don't invent higher values without a reason.
- **QA bar:** `?qa=1` adds a bar that jumps to the base, wall defense, a boss wave, the wardrobe and a duel, and shows FPS and draw calls.

## Performance lessons

- **On phones, any shader recompile mid-match is a freeze.**
  - Never change the number of lights; keep idle lights at intensity 0.
  - Never add materials that force recompiles mid-match.
  - Frame-budget steps change only uniforms, sizes and counts.
  - Compile new looks in the menu warm-up (`renderer.compileAsync`).
- **`perf.ts` owns pixel ratio and shadows.** `Game.resize()` must not set the pixel ratio. Auto quality must not oscillate.
- **Shared shader text:** custom materials that share `onBeforeCompile` text need their own `customProgramCacheKey`.
- **Headless Chrome may not run requestAnimationFrame** during `waitForTimeout`. Use `__bastions.advanceSim(seconds)` instead; a frozen clock is not a sim bug.
- **No debug globals:** never ship a temporary `window.__ebGame`-style global.

## Sound

- All sound goes through the game's single `AudioContext` and single limiter (the mixer). A feature opens no context of its own.
- Mute overrides every slider.
- Footsteps fire on boot contact, never per print or per metre.

## Tests

- Tests are Node scripts run with `--experimental-strip-types` and imports that use `.ts` extensions. Add new `*.test.ts` files to `package.json` through the integrator.
- `package.json` may hold each script name only once; a duplicate key silently wins.
- Vitest is only for `tests/*.vitest.ts`. Never import it in `src`.
- `tsconfig` has `"types": []`. Extend `src/game/node-assert.d.ts` if a test needs more assert methods.
- Wrap all `localStorage` access in try/catch.

## Other short lessons

- A button that spends a resource ignores a second press for about 0.45 s after it pays.
- Passing tests or a merged PR are not proof that a visual or movement bug is fixed. A fix counts only once it has been seen in the built game at both phone sizes.
- When you fix a recurring bug or bottleneck, add one line to `docs/LESSONS_LEARNED.md` in the same PR.
- AI-team drafts in `ai-team/` were written against code excerpts. Verify every name they use against the real code before using them.

## Secrets and deploy

- Never commit `.env`, `.netlify`, tokens, credentials or API keys.
- The live site is GitHub Pages (Source: GitHub Actions, `PAGES_BASE=/elemental-bastions`).
- When phones should drop their offline cache, the integrator bumps `VERSION` in `public/sw.js`.
