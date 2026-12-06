# AI team merge notes

Timothy pastes each prompt into a free chat (Claude, ChatGPT, Gemini) and attaches the matching `*-files.txt`. Bring the answers back here. I merge, build, test, and deploy to https://elemental-bastions.netlify.app.

File ownership is non-overlapping on purpose. If an answer edits a file it does not own, discard that part.

## Claude — terrain (`claude-terrain`)

Owns:

- `src/game/world.ts`

Read-only in the packet (do not merge changes):

- `src/game/elements.ts` (ground colors, layouts)

May add a small, named addition elsewhere only if unavoidable. Do not accept changes to `sim.ts`, `style.css`, `index.html`, `audio.ts`, or `game.ts`.

Expect work in `paintGround()`, the ground mesh material, and maybe corner surface props. Watch for: larger canvases than 1024, new image textures, extra heavy shaders, or API breaks in `buildWorld` / `createWall` / `createTower` / `ghostify`.

## ChatGPT — HUD (`chatgpt-hud`)

Owns:

- `src/style.css`
- HUD markup in `index.html`

Must keep this exact rule:

```css
body[data-state='menu'] #touch { display: none; }
```

Prefer CSS-only. Core-strip chips are created in `Game.bindUi()` in `src/game/game.ts`. Accept a tiny, clearly marked chip-markup tweak there only if CSS cannot fix the overlap or core-strip height. Reject any other `game.ts` edits (those belong to Gemini's hook list, not ChatGPT).

Target bugs on ~844×390 landscape:

- `#vitals` overlaps `#minimap` (both on the left)
- `#corestrip` 2×2 grid is too tall
- start-menu `.panel` at `max-height: 68vh` scrolls

## Gemini — audio (`gemini-audio`)

Owns:

- `src/game/audio.ts` (already exists; upgrade it, do not replace with a second system)

May add minimal hooks only in:

- `src/main.ts` (first-tap unlock is fine here)
- `src/game/game.ts` hook lines listed in the packet's `HOOKS.md`

Do not accept a rewritten `game.ts`. Apply only the listed hook lines. Existing calls already cover swing, hit, burn, core, shatter, place, deny, summon, ui, victory, defeat, and unlock on match start / mute click. Likely needed: distinct art sounds in `castArt` / `castGale` / `castTide`, localStorage mute (prefer inside `AudioBus`), first-tap unlock, mute label restore on load.

Mute control is `#mute` in `index.html` (ChatGPT may restyle it; do not let Gemini rewrite the HUD).

## Do not let any of them change

- `src/game/sim.ts` (must stay pure)
- package.json / new npm dependencies
- `public/models/` GLBs
- Netlify or build config

## Merge order

1. Claude's `world.ts`
2. ChatGPT's `style.css` and `index.html` (plus any approved tiny chip markup)
3. Gemini's `audio.ts`, then apply hook lines to `game.ts` / `main.ts` by hand

Then: `npm test`, `npx tsc --noEmit`, `npm run build`, smoke in a browser, deploy the same Netlify site.

## 2026-12-05 — Claude terrain merge (`world.ts`)

Merged Claude's rewritten `src/game/world.ts` only (backup: `ai-team/backup/world.ts.before-claude`; raw copy: `ai-team/claude-world.ts`). No other source files changed in the deploy.

- `npx tsc --noEmit`: pass (no fixes)
- `npm test`: pass
- `npm run build`: pass — `assets/index-Cq3zMEjB.js` (661.10 kB), CSS unchanged `index-BC0_L9v2.css`
- Headless Chrome / SwiftShader smoke (desktop 1280×800 and phone 844×390 landscape): menu loads, match starts, no console / page / shader errors.

Lava pools: visible, not dark or missing. Three MeshBasicMaterial discs at the hazard positions, vertex colors, FrontSide, winding OK. Hot core with dark crust and glow ring; no DoubleSide or index-reverse fix needed.

Browser init (performance.now, desktop Chrome / SwiftShader, after a warm load):

| | paintGround | buildWorld | nav → menu |
|---|---:|---:|---:|
| old | 625 ms | 651 ms | 2528 ms |
| new | 739 ms | 765 ms | 2957 ms |

About +18% / 1.18× for paintGround, in line with Claude's Node estimate (+15–25%). One-time cost; no per-frame GPU change. First desktop menu load in the smoke run was 888 ms paint / 913 ms buildWorld (cold-ish).

Deploy: `6b141eb82c851a1bccb666c9` to https://elemental-bastions.netlify.app (HTTP 200, serves `index-Cq3zMEjB.js`).

Screenshots in `ai-team/`: `shot-terrain-overview.png`, `shot-terrain-earth.png`, `shot-terrain-fire.png`, `shot-terrain-air.png`, `shot-terrain-water.png`, `shot-terrain-lava.png`, `shot-terrain-lava-top.png`, `shot-terrain-ice.png`, `shot-terrain-desktop-play.png`, `shot-terrain-phone-menu.png`, `shot-terrain-phone-play.png`.

Still unverified: real-phone init time and frame rate (SwiftShader desktop only); a full match through the end screen; collider feel in play (79 colliders, positions unchanged by design, not walked in the smoke test).

## 2026-12-05 — ChatGPT end screen + Gemini FX (combined deploy)

Deployed together to https://elemental-bastions.netlify.app after both passed tsc, tests, build, and headless smoke. Temporary `window.__ebGame` hook used only for smoke was removed from `src/main.ts` before this build.

### ChatGPT — end-of-match screen

Backups: `ai-team/backup/{index.html,style.css,game.ts}.before-chatgpt-end`.

- `proj/index.html`: only the `#end` block changed — `section.sheet` with `#endstats` (Time, Foes defeated, Cores broken, Ore earned, Times fallen) and Rematch / Another bastion.
- `proj/src/style.css`: only the `#end` block changed. Kept the landscape compact HUD block, `body[data-state='menu'] #touch`, `#hud` z-index 4, and topbar mute padding `max(6px, env(safe-area-inset-top)) max(72px, calc(env(safe-area-inset-right) + 64px)) 0 10px`.
- `proj/src/game/game.ts`: ChatGPT `showEnd()` kept (swatch accent via `[data-faction]`; Fire reads `rgb(208, 39, 44)`). Added `stats` tracking: time only in play; kills when ore-per-kill is awarded to the player in `fell()`; cores when the player shatters a rival in `hurtCore` (win fallback counts dark rival cores if `cores===0`); ore on every `this.ore +=` (not the starting grant); deaths when the player falls. Reset in `start()` (covers rematch).

Smoke (`pw/end-smoke.mjs`, desktop 1280×800 and phone 844×390): forced win and loss, five stats, no overflow (phone lose sheet bottom 383/390), rematch resets stats to zeros, no console errors. First desktop-win shot missed the sheet (intro-camera compositing); retaken after `finishIntro`.

Screenshots: `ai-team/shot-end-{desktop-win,desktop-lose,phone-win,phone-lose}.png` (optional `shot-end-desktop-win-sheet.png`).

### Gemini — particle FX (`FxBus`)

Backup of game.ts after the end-screen merge: `ai-team/backup/game.ts.before-gemini-fx`. Source: `ai-team/gemini-fx.ts` copied to `proj/src/game/fx.ts`; hooks from `ai-team/gemini-fx-hooks.md`.

Hooks in `game.ts`:
- `import { FxBus } from './fx.ts'`
- `private fx = new FxBus(this.scene)` immediately after `private scene = new THREE.Scene()`
- `this.fx.syncScale(this.renderer, this.camera)` then `this.fx.update(dt)` after `this.updateFighters(dt)` (runs in play and ending so lingering particles finish)
- `this.fx.cast('earth'|'fire'|'air'|'water', ...)` after each `spawnPulse` in `castBulwark` / `castBurst` / `castGale` / `castTide`. `castBulwark` and `castGale` have a local `fx` param, so those calls use `this.fx`.
- `this.fx.hit(...)` after `audio.hit()` in `hurtFighter`
- `this.fx.coreHit(...)` after `audio.core()` in `hurtCore`
- `this.fx.coreShatter(...)` after `audio.shatter()` in `shatter`

Size fix: Gemini's original shader used `gl_PointSize = clamp((aSize * uPixelRatio) / dist, 1.0, 96.0)`. At play-camera distance ~7.27 that is only ~2–8 px on desktop (aSize 14/28/56), so bursts were nearly invisible. Added a `uScale` uniform from drawing-buffer height and fov:

```
uScale = drawingBufferHeight * 0.5 / tan(fov/2) / 60
gl_PointSize = clamp((aSize * uScale) / dist, 2.0, 96.0)
```

`uPixelRatio` was dropped from the size path because `drawingBufferHeight` already includes device pixel ratio. `FxBus.syncScale(renderer, camera)` runs each frame before `update(dt)`. At 1280×800, fov 58°, dist 7.27 this yields ~23/46/92 px (flash clamped at 96). At 844×390 (Playwright dpr 2, measured uScale ~7.32) ~14/28/56 px. Bursts read clearly and stay modest. Earth dust/chips are smaller-feeling because their colors sit close to Stoneward ground; fire, air, water, and hit sparks are obvious.

Smoke (`pw/fx-smoke.mjs`): one mid-burst of each element plus a hit, desktop and 844×390. Live counts at cast: earth 24, fire 27, air 24, water 24, hit 9. No console or shader errors.

Screenshots: `ai-team/shot-fx-{desktop,phone}-{earth,fire,air,water,hit}.png`. Clearest: `shot-fx-desktop-fire.png`, `shot-fx-desktop-water.png`, `shot-fx-phone-air.png`.

### Checks and deploy

- `npx tsc --noEmit`: pass (no type fixes)
- `npm test`: pass (sim + rig)
- `npm run build`: pass — JS `assets/index-BX_4kO-a.js` (671.70 kB, gzip 182.25 kB), CSS `assets/index-Z8vhZhfu.css` (12.57 kB, gzip 3.54 kB)
- Headless Chrome / SwiftShader: no shader or console errors on end-screen or FX smokes

Deploy: `6b1423378229f3e2656a461a` (build `6b1423378229f3e2656a4618`) to https://elemental-bastions.netlify.app. Confirmed HTTP 200; live `index.html` references `index-BX_4kO-a.js` and `index-Z8vhZhfu.css`; both assets also 200.

Still unverified: real-phone frame rate and init time (SwiftShader desktop only); a natural full-match win/loss (end screen was forced in smoke); “Another bastion” was not clicked; `coreHit` / `coreShatter` hooked and typechecked but not visually smoke-tested; hurt-spark via `hurtFighter` (hit shots called `fx.hit` directly); collider feel in play; earth burst contrast on Stoneward ground in a live match.

## 2026-12-05 — ChatGPT How to play tutorial + Gemini music (combined deploy)

Deployed together to https://elemental-bastions.netlify.app after tsc, tests, build, and headless smokes. `sim.ts` was not touched.

### ChatGPT — first-time "How to play" card

Backup: `ai-team/backup/game.ts.before-chatgpt-tutorial`. Source: `ai-team/chatgpt-tutorial.ts` copied to `proj/src/game/tutorial.ts`; hooks from `ai-team/chatgpt-tutorial-hooks.md`.

Wiring in `game.ts` with the game's real names:
- `addHelpButton()` once in `init()`, after `body.dataset.state = 'menu'`.
- `showTutorial({ touch: this.coarse(), art: ART[this.element].name, accent: hexCss(ELEMENTS[this.element].accent) })` in `finishIntro()`. `start()` calls `finishIntro` when reduced-motion skips the intro, so the first play always gets the card.
- Earth first-run accent is `#8dff78`; keyboard copy includes "E uses Bulwark".

Fixes applied in `tutorial.ts` (not in ChatGPT's original):
- Hide the "?" unless `body[data-state='play']`. Also hide it while `#ebt-tutorial` is open so it does not sit on the card.
- Desktop "?" stays at top-left (clear of the centered topbar and mute). On `(pointer: coarse), (max-width: 760px)` it sits to the right of the 96px left minimap; on landscape `max-height: 500px` (844×390) it sits to the right of the 72px minimap at `top: 84px; left: 88px`.
- Opening the card calls `document.exitPointerLock()` so the mouse can click Got it. The overlay stops pointer/touch/wheel propagation so stick, look, and pad actions do not fire underneath. The capture keydown listener is removed on close, so WASD and touch work again.
- Card `overflow: auto` plus a slightly tighter type scale on short landscape phones so the card fits without scrolling.

Smoke (`pw/tutorial-smoke.mjs`, localStorage cleared first; desktop 1280×800 and phone 844×390): card on first play, no viewport or inner overflow, Got it and Escape both close and set `eb_tutorial_seen`, a second match (reload) does not auto-show the card, "?" reopens it, WASD moves the player after close (desktop Δ 0.86, phone Δ 2.00), no console or shader errors. Help is hidden on the menu and while the card is open, and visible during play after close.

Screenshots: `ai-team/shot-tutorial-{desktop,phone}-{first,after-close,reopen,second}.png`. Clearest: `shot-tutorial-desktop-first.png`, `shot-tutorial-phone-first.png`.

### Gemini — background music (`MusicBus`)

Backups: `ai-team/backup/{game.ts,audio.ts}.before-gemini-music`. Source: `ai-team/gemini-music.ts` copied unchanged to `proj/src/game/music.ts`.

- Added public `AudioBus.getContext(): AudioContext | null` instead of an unsafe cast. `private music = new MusicBus(() => this.audio.getContext())`.
- After `audio.unlock()` in `start()`: `music.stop()`, then `setMuted(audio.muted)` (honors a saved mute), then `tryStartMusic()`. `tryStartMusic` no-ops unless music is wanted, has not already started, and the context exists — so a null ctx at play start is started later, once, when the context appears during intro/play (checked once per frame). No retry spam.
- `#mute` also calls `music.setMuted(muted)`.
- `setIntensity` is pulsed at most every 0.25s. Target is 1 when the player's core was hit in the last 2.5s or the player's HP is at or below 35% of max, decaying back toward 0.
- `stinger('coreLost')` only in `shatter` when `id === this.element` (the player's own core).
- `showEnd`: `stinger('win'|'lose')` then `haltMusic()` (stops the loop and clears the interval).
- Rematch goes through `start()`, which stops then restarts so loops do not stack.
- `showMenu` / "Another bastion" calls `haltMusic()`.

Smoke (`pw/music-smoke.mjs`, headless Chrome with autoplay allowed, tutorial marked seen): no console errors. After the first bastion tap, music is playing, the 100ms interval is running, ctx is `running`, master gain ~0.08. Mute drops master gain to ~0.0013; unmute restores ~0.077. After `forceEnd` / stop, `interval` is false and `playing` is false. Node counts across 3 rematches: 10, 11, 11 (not stacked); interval cleared after each stop. Return to menu also clears the interval and leaves `playing` false.

### Checks and deploy

- `npx tsc --noEmit`: pass (no type fixes)
- `npm test`: pass (sim + rig)
- `npm run build`: pass — JS `assets/index-B-U_9rrr.js` (689.42 kB, gzip 187.51 kB), CSS unchanged `assets/index-Z8vhZhfu.css` (12.57 kB)

Deploy: `6b14279732e1ffa25bac3936` (build `6b14279732e1ffa25bac3934`) to https://elemental-bastions.netlify.app. Confirmed HTTP 200; live `index.html` references `index-B-U_9rrr.js` and `index-Z8vhZhfu.css`; both assets also 200.

Still unverified: real-phone / iOS Safari audio unlock, balance, and frame rate; hearing the loop, mute, and stingers on a real device (headless checks were node/gain/interval only); a natural full-match win/loss and core-lost stinger; intensity under live core attack or low HP; "?" while pointer-locked (Escape still unlocks first, as with other HUD clicks); "Another bastion" was clicked in the music smoke but not in the tutorial layout smoke.

## 2026-12-05 — ChatGPT settings panel + Gemini perf governor (combined deploy)

Deployed together to https://elemental-bastions.netlify.app. `sim.ts` was not touched.

Backups: `ai-team/backup/{game,input,audio,music,tutorial}.ts.before-settings-perf`. Sources: `ai-team/chatgpt-settings.ts` → `proj/src/game/settings.ts`, `ai-team/gemini-perf.ts` → `proj/src/game/perf.ts`. Notes in `ai-team/settings-perf-notes.md`.

### Fixes (bugs called out in the notes)

1. **Settings keydown leak:** `document.addEventListener('keydown', onKeyDown)` was never removed, which would block all game keys after the first open. The handler is now stored, registered with `{ capture: true }`, uses `stopImmediatePropagation`, and is removed in `closeSettings` (Done, Escape, or a later open replacing it).
2. **Gear / ? / FPS / mute overlap:** Desktop: gear at top-left (12,12), tutorial "?" immediately to its right (64,12), FPS to the left of mute (`right: max(88px, calc(safe + 80px))`), mute unchanged top-right. Phone / coarse: gear to the right of the minimap, "?" to the right of the gear. Landscape 844×390: gear at (88,84), "?" at (140,84), FPS under the 72px minimap. Gear and "?" hide while the other overlay is open, and "?" still only shows during play.
3. **Capture-phase keys:** capture + `stopImmediatePropagation` so the game's window keydown listeners do not fire while the panel is open. After close, WASD and look work again.
4. **Shadow toggle recompile:** when `shadowMap.enabled` changes, `PerfGovernor` traverses the scene and sets `material.needsUpdate = true` once. It also owns pixel ratio; `Game.resize()` only updates canvas size and camera aspect. The old `slowFrames > 50` path that forced shadows off and `setPixelRatio(1)` was removed so it cannot fight the governor. `perf.frame()` is passed the unclamped frame interval (background frames > 0.25s are ignored inside the governor).
5. **Quality type:** exported only from `settings.ts`; `perf.ts` imports that type.

### Wiring

- `lookSensitivity` and `invertY` are applied in `Input.takeLook()` (mouse and touch deltas).
- `musicVolume` scales `MusicBus` master gain as `0.08 * volume`. `sfxVolume` drives a new `AudioBus` master gain node; tones and bursts connect through it. Mute still wins over both (`setMuted` / `toggle` set gain to ~0).
- `quality` calls `perf.setMode`. Saved settings are applied on load and live through `onSettingsChange`.
- `showFps` appends or removes `perf.fpsElement()`.
- `addSettingsButton()` once in `init()`. Faction accent is set in `finishIntro` and reset on the menu.

### Checks

- `npx tsc --noEmit`: pass (only unused `slowFrames` had to be removed after deleting the old quality fallback)
- `npm test`: pass (sim + rig)
- `npm run build`: pass — JS `assets/index-DRgZW5ZV.js` (709.91 kB, gzip 192.52 kB), CSS unchanged `assets/index-Z8vhZhfu.css` (12.57 kB)
- Smoke (`pw/settings-smoke.mjs`, desktop 1280×800 dpr 2 and phone 844×390): panel opens from the menu and during play, no viewport or inner overflow; Escape closes it; after close, WASD moves the player (Δ 5.15) and look scale still works (`sampleLook(10,10)` at 1.5 + invertY → dx 15, dy −15); sliders set music gain to `0.08 * 0.25 ≈ 0.021` and sfx gain to 0.4; Quality Low / Medium / High set pixelRatio 1 / 1.5 / 2 and shadows off / 1024 / 2048, no console or shader errors; Show FPS toggles the readout with no overlap; settings persist across reload (sensitivity 1.5, invertY, quality high, showFps, volumes). Auto: 20s of simulated 22fps idle frames stepped high → medium at 3.01s → low at 8.01s and stayed low (no oscillation).

Screenshots: `ai-team/shot-settings-{desktop,phone}-{menu,play,fps}.png`. Clearest: `shot-settings-desktop-fps.png` (gear, "?", FPS, mute placement), `shot-settings-phone-play.png` (panel on 844×390).

Deploy: `6b142e4d691a9bb128496be2` (build `6b142e4d691a9bb128496be0`) to https://elemental-bastions.netlify.app. Confirmed HTTP 200; live `index.html` references `index-DRgZW5ZV.js` and `index-Z8vhZhfu.css`; both assets also 200.

Still unverified: real-phone / iOS Safari layout, audio unlock, and auto-quality under a live 60fps or thermal-throttle run (headless SwiftShader is sparse, so the 20s auto check drove `perf.frame` with simulated 22fps dt; a short live pump did accumulate `below` when fps was under 50); hearing volume sliders and mute together on a device; pointer-lock look after closing the panel (look scale was checked via `takeLook`, and lock is exited when the panel opens); "Reset to defaults" was not a dedicated smoke case (the control is in the panel).

## 2026-12-05 (evening) — progress, feel, bot brain, combat text, radar (ONE deploy)

Deploy `6b14aa03ac66345e93c22856` (build `6b14aa03ac66345e93c22854`) to https://elemental-bastions.netlify.app. Live: `assets/index-D_494nLj.js` (747.32 kB, gzip 204.78 kB) + `assets/index-BIfSuSv5.css` (13.93 kB); index and both assets HTTP 200. `sim.ts` untouched. Backups: `backup/{game,settings,input}.ts.before-progress-feel-brain`, `backup/game.ts.mid-progress-feel-brain-ct`.

Files: `progress.ts` (ChatGPT), `feel.ts` (Gemini), `brain.ts` + `brain.test.ts` (Claude), `combat-text.ts` + test (Gemini), `minimap.ts` + new `minimap.test.ts`, `node-assert.d.ts` (typing shim so tsc accepts `node:assert/strict` tests without @types/node). `npm test` now runs all 5 test files.

### Progress (stats + trophies)
- Trophy button (`#btn-stats`) top-right on the menu opens `openProgress`. No pause screen exists, so menu only.
- recordEvent hooks: match_start (start), match_end {won, seconds} (beginEnding, once), kill (player kills), wall_built/tower_built (tryPlace), summon (trySummon success), art_used (castArt after cooldown check), core_destroyed (player kills a rival core).

### Feel
- Frame loop: `feel.remove()` first, `sim dt = dt * feel.timeScale()` (camera uses unscaled dt so hit-stop doesn't freeze the camera lerp), `feel.apply(raw)` after camera placement and before render.
- Camera check: position is rebuilt from `camPos` and the orientation from `lookAt` every frame, so remove/apply is safe and rotateZ after lookAt is correct. Shake removal verified (camera offset 0 when shake off).
- Hooks: onHit (player hits a bot; heavy on a kill), onPlayerHurt, onStructureDestroyed (player/own/within 22 of player), onCoreDestroyed (any core shatter).
- Settings: Screen shake, Vibration, Shake intensity slider, Damage numbers toggle; persisted in `eb_settings`. Landscape settings panel is 3 columns so it still fits at 844x390.

### Brain (Claude)
- All assumed names exist in the real code (coreState[f].hp, STAT.coreHp, livingMap, structures[].kind, LAYOUTS[f].spawn, nearestStruct, nearestFighterNear, rivalTarget, matchTime). No adaptation of names was needed.
- Applied BotMind, mindOf, refreshAttackers, new pickFocus/think/approachPoint/aiWantsSwing and the 3 AI-branch edits. `nearestFighter` removed (unused).
- Stale timers: `minds` WeakMap, attackers and attackersAt are reset in `start()`.
- A/B at 700s simulated, idle player: new AI and old AI both land core hits (new: air core -24; old: fire core -36). Neither damages cores quickly without the player; the new AI stages and gathers first.

### Combat text + radar
- CombatText parented to `#hud`; project callback uses one reused Vector3 and one reused output object; `camera.updateMatrixWorld()` before `update()` so numbers track the shake.
- The old sprite popups were removed; `popup()` now calls `combat.damage` (only near the player, or when the player is hit). `kill()` in `fell()` for kills involving the player or their faction (bot-vs-bot elsewhere is filtered to avoid spam). clear() at match start and end screen.
- Replaced the old square minimap (HTML, drawMap, mapCtx removed). Minimap constructed in `start()` after the faction is chosen (rebuilt only if the faction changes), updated each frame from fighters and structures (cores are 4 reused objects; the list is reused in place, no per-frame arrays), `ping()` on core hit (throttled 0.8s), hidden outside play/ending and in menus (lives in `#hud`).
- Radar yaw fix: ChatGPT's rotate math was mirrored left/right against the real 3D view (camera looks along (sin yaw, cos yaw), so screen-right is (-cos yaw, sin yaw)). `worldToRadar` and the in-class project now use that; north-up mode and the unrotated player arrow fixed to match. Verified: a point on the radar's right is on the right of the screen (NDC 0.01 to 0.68 phone, 0.01 to 0.91 desktop).
- Placement: radar top-right (132px desktop, 92px at 844x390, 108px portrait). #mute, then kill feed (right-aligned, 3 rows on short screens) stack under it; topbar gets right padding to clear the radar; FPS readout sits left of the radar on desktop. Gear/"?"/FPS on small screens unchanged on the left. HUD overlap check at both sizes: clean.

### Checks
tsc OK; tests OK (sim, rig, brain, combat-text, minimap); build OK. Smoke (`pw/pfb-smoke.mjs`, phone 844x390 + desktop 1280x800): stats opens/closes and fits; match_start/summon/art/match_end recorded; bots have minds, acquire targets and retreat; shake offset appears and clears when disabled; settings panel fits with all rows and persists across reload; radar visible in play; numbers and feed visible, Damage numbers off hides both; no HUD overlaps; no console/page errors. Screenshots: `shot-pfb-phone-play.png` (radar + numbers + feed), `shot-pfb-phone-stats.png`.

Unverified: real-device vibration, shake feel/intensity tuning, bots-vs-bots over a full natural match with a pushing player, kill/wall/tower/core_destroyed hooks (read through, not driven in smoke), iOS Safari layout of the radar/feed stack, the 700s A/B was a single seed.
