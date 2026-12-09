# Architecture that held up for 6 phases

## Contents
1. Stack and commands
2. File layout
3. The pure / visuals / wiring split
4. Frame loop
5. Test hook
6. Input and phone controls
7. Camera conventions
8. Quality tiers and performance
9. HUD, overlays, z-index, CSS prefixes
10. Settings and storage
11. PWA and offline
12. Assets and licences

## 1. Stack and commands

- Vite 6, TypeScript strict (`noUnusedLocals`, `noUnusedParameters`, `noEmit`, `moduleResolution: "bundler"`, `types: []`), three.js pinned (0.170 here) plus `@types/three`.
- Static site only: no backend, accounts or multiplayer. `vite.config.ts` sets `base: './'` so `dist/` works on any host.
- Dev server on a fixed strict port (`vite --host 0.0.0.0 --port 47321 --strictPort`) so scripts always know the URL.
- Tests are plain Node, no Vitest: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/<x>.test.ts`, chained with `&&` in the `test` script. Imports use `.ts` extensions. With `types: []`, add a tiny `node-assert.d.ts` shim for `node:assert/strict`.
- Every batch: `npx tsc --noEmit && npm test && npm run build`.
- Target layouts: desktop about 1280×800 and phone landscape 844×390. Safe-area insets matter on iPhones.

## 2. File layout

```
index.html              page shell, menu, HUD markup, touch buttons, end screen
src/main.ts             boots Game, hides the splash, registers the service worker (production only)
src/style.css           menu, HUD, phone controls (landscape media query for phones)
src/game/game.ts        runtime state + wiring: fighters, frame loop, camera, combat, HUD updates, test hook
src/game/sim.ts         pure core rules (damage, resist, steering, win checks) + sim.test.ts
src/game/<topic>.ts     one pure rules module per feature (+ <topic>.test.ts)
src/game/<topic>-visuals.ts  the look for that feature (meshes, shaders, particles)
src/game/input.ts       keyboard, mouse, touch stick, look pad, buttons
src/game/perf.ts        auto quality governor (owns pixel ratio and shadows)
src/game/settings.ts    settings panel + versioned localStorage
src/game/audio.ts, mixer.ts, music.ts   synthesized sound through one mixer
src/game/fx.ts          pooled particle bus
public/sw.js, manifest.webmanifest, icons
tools/shots/*.cjs       Playwright picture and timing scripts (dev only, not built)
docs/master-plan/       one picture sheet per finished step
CLAUDE.md  HANDOFF.md  MASTER_PLAN.md  README.md
```

## 3. The split that kept it editable

- **Pure modules**: all numbers in one exported `const` (`FIRE`, `SIGNATURE`, `MOVE`...), plus small functions (`flameColor(u)`, `spikeRise(t)`, `fissureAim(...)`). No DOM, no three.js, no time source. Easy to test, easy for the owner to tune ("change `reach` in signature.ts").
- **Visuals classes**: own their meshes, materials, pools; `update(dt, time)`, `clear()`, `info()`. Built once in `game.ts`.
- **game.ts**: the only place that knows fighters, the scene and the visuals. Keep a short comment above each method saying what the player sees.
- Bot and player share the same movement and hit functions (`stepMove`, `hurtFighter(victim, attacker, strike, from?, unblockable?)`), so every new rule works for both.
- Never test "same side" with an equality on faction; use one team-aware `foe(a, b)` helper from the first day (modes with allies came later and that saved a rewrite).
- Modes: anything that differs between modes (how you win, respawn, timers, which systems run) lives in a `MODES` table read through the current mode, never hard-coded.

## 4. Frame loop

`feel.remove()` (undo last shake) → sim with `dt * feel.timeScale()` (hit-stop / slow motion), clamped to 0.05 s → place camera (unscaled dt) → `feel.apply(raw)` → `camera.updateMatrixWorld()` → combat text / radar → render (with post effects per tier) → `perf.frame(elapsedUnclamped)`.

Order matters for visuals that read state cleared each frame (for example the air "pockets" list is cleared in `air.update`, so it runs before the systems that add pockets).

## 5. Test hook

`window.__<game>` with methods scripts can call. The ones that paid for themselves:
- `skipIntro()`, `hold({forward, strafe, attack, block, jump, ability, yaw})`, `act('jump'|'dodge'|'art'|'swap'|...)` (one-shot presses), `advanceSim(seconds)` (steps the sim in fixed steps, reading scripted input each step), `freezeSim(true)` (rendered frames stop advancing time, so pictures are taken at exact moments).
- `warp(x, z)` (move the player), `warpFoe(x, z)` (move the nearest foe), `nearestFoe()` (x, z, hp), `pinCamera(from, to)` with heights above the ground, `timeOfDay(id)`, `weather(w)`.
- `snapshot()` (phase, player state, camera), `perfInfo()`, and one `<feature>Info()` per feature (counts of live effects, state flags).
- `debug()` returning scene / renderer / camera for console work.
Never leave a temporary global like `window.__game` in a shipped build; keep everything behind the one hook.

## 6. Input and phone controls

- Sample axes once per frame (`sample()`), keep one-shot "edges" (jump, dodge, swap) that are cleared after the game reads them, and held flags (attack, block, ability).
- Touch: a floating stick on the left half (appears under the thumb), a look pad on the right half, buttons bottom-right. Buttons that must feel instant fire on touch-down (`touchstart`), not on release. Use `{ passive: false }` and `preventDefault` on game touches.
- Held buttons (block, flamethrower) need their own hold binding, cleared on `touchend`, `touchcancel` and window `blur`.
- Keyboard: WASD / arrows, Shift sprint, Space jump, C dodge, J / click strike, K block, E / right-click ability, R swap, Q summon, B build, P / Esc pause.
- Keep a spare grid slot in the touch pad for new buttons; hide one button with a sibling CSS rule when another takes the slot (`#btn-place:not([hidden]) ~ #btn-swap { display: none }`).
- After any input or camera change, run `scripts/touch-check.cjs`.

## 7. Camera conventions (write them into CLAUDE.md on day one)

- `camYaw` 0 faces +Z. Forward is `(sin yaw, cos yaw)`; screen-right is `(-cos yaw, sin yaw)`.
- Mouse / finger look: `camYaw -= dx * k` (drag right turns right).
- The radar projection must use the same convention (it was once mirrored).
- Camera feel lives in a pure module: lag, shoulder offset, sprint zoom and field of view, foe framing, ground clearance (camera and its sight line kept above hills), a minimum shake so only big hits shake.

## 8. Quality tiers and performance

- Low / Medium / High / Auto. `perf.ts` owns pixel ratio and shadows; nothing else sets them.
- Every new feature reads the tier: particle counts (`count(n)` scales by tier, Low half), lights per tier (none on Low), screen effects Medium / High only, plant density per tier.
- Auto governor that did not flicker: drop only below 42 fps for 4 s, medium to low only below 28, rise above 55, never change while the tab is hidden. Keep one post-processing pipeline per tier and switch between them (rebuilding caused black flashes).
- When shadows toggle, traverse once and set `material.needsUpdate`.
- Budgets that worked: 60 fps target at Medium on a mid phone, never below 30 in a full fight; per character ≤ 16 draw calls, ≤ 40k triangles with LODs; ≤ 400 particles per effect, ≤ 2,500 on screen.
- Light pools: create the point lights once, always in the scene at zero intensity when idle, so adding a light never recompiles shaders.
- Instanced meshes for anything numerous (rocks, decals, debris, grass), pooled meshes for a few big ones (spikes, funnels).

## 9. HUD, overlays, z-index, CSS prefixes

- One CSS prefix per UI system (`ebc-` combat text, `ebm-` radar, `ebs-` settings, `ebt-` tutorial, `ebq-` setup, `ebf-` flow / pause, `ebk-` tickets...). Agree on it before merging drafts from other AIs; two drafts once collided on a prefix.
- Fixed z-index table in CLAUDE.md (world < cinematic bars 2 < touch 3 < HUD 4 < countdown 5 < radar 6 < pause 18 < fps 19 < tutorial 20 < settings 21 < progress 40 < toasts 60). Do not invent a higher one.
- Overlays stop pointer events reaching the game, use capture-phase Escape, remove their keydown listener on close (a leftover listener once blocked WASD for the rest of the session), exit pointer lock on open, and restore input on close.
- Check both 1280×800 and 844×390 after any HUD change. Corners fill up fast; keep the bottom-right clear for buttons (hosting badges sometimes sit there too).

## 10. Settings and storage

- One `localStorage` key per system (`<g>_settings`, `<g>_progress`, `<g>_tutorial_seen`, `<g>_muted`, `<g>_match`), always wrapped in try/catch, settings stored with a `version` number and migrated.
- Settings tabs that sufficed: Sound (master, music, effects, ambience, voices, mute wins over all), Controls (look sensitivity, invert Y), Display (quality, camera distance, field of view, HUD scale, colour-blind team colours, cinematic bars), Access (reduce motion: also stops intros, slow motion, field-of-view changes and camera moments).

## 11. PWA and offline

- `manifest.webmanifest`, icons, and `public/sw.js` registered only in production builds.
- Service worker: network-first for the page, cache-first for other files, cache named by a `VERSION` string, old caches deleted on activate, `skipWaiting` + `clients.claim`. **Bump `VERSION` for every deploy** (see `assets/sw.js`).
- Fullscreen, landscape lock and wake lock on match start for touch devices only (`mobile.ts`).

## 12. Assets and licences

- Free assets only, CC0 preferred: Poly Haven (textures, HDRIs, rocks), Quaternius (characters, animations), ambientCG, Kenney, freesound CC0. Record each in `public/LICENSE.txt`.
- Synthesize sound (Web Audio) instead of shipping audio files: footsteps, sword, element cues and procedural music all came from code and kept the download small.
- Big models: build levels of detail at load time (vertex clustering that never merges across bones or seams), merge parts that share a material, keep textures ≤ 2048 (1024 on phones).
