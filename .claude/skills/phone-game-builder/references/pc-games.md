# PC games: desktop browser, controllers, key rebinding, Steam / itch.io

A game built this way already runs in any desktop browser with keyboard and mouse. This file covers what PC players expect on top. Each section says whether it was **built and tested** in Elemental Bastions or is a **plan not yet tried**, so you know how much checking it needs.

## Contents
1. Desktop browser basics (tested)
2. Controller support (tested, MASTER_PLAN 7.2)
3. Key rebinding (plan)
4. A downloadable PC game: itch.io, Steam, Electron, Tauri (plan)
5. PC quality and screens (partly tested)
6. Checklist for a PC release

## 1. Desktop browser basics (tested)

- Pointer lock on the first click into the field; Esc releases it, and releasing it pauses the match (the browser takes Esc for unlocking, so the pause listens for `pointerlockchange`). Show a "click the field to look around" note while unlocked, hidden while a controller is in use.
- Keyboard: WASD / arrows, Shift sprint, Space jump, C dodge, J / left click strike, K block, E / right click ability, R swap, Q summon, B build, 1 / 2 pick, F place, P / Esc pause, wheel zooms.
- Pause when the tab is hidden (`visibilitychange`), and never let the quality governor drop while hidden.
- Layout checked at 1280×800; also try 1920×1080 and an ultrawide 2560×1080 (corners drift apart; keep the HUD in safe columns).

## 2. Controller support (tested)

Lift it with `harvest.py ... movement` (`gamepad.ts` comes with `input.ts`) or rebuild it from this recipe.

**Pure rules (`gamepad.ts`, with tests):** standard-mapping button indices; an action → buttons table (several buttons can share an action, one button never does two things: a test checks it); radial dead zone 0.15 with the rest rescaled; look curve (power 1.7) so small pushes aim finely; look speed as "mouse pixels per second" (about 3 rad/s yaw) so the mouse sensitivity and invert-Y settings apply to the stick too; triggers count as pressed past 0.35; menu direction from the D-pad or a firm stick push, with a repeat (0.35 s first, then 0.14 s); `navPick` chooses the next button in a direction by distance with sideways distance doubled.

**Input wiring:**
- Poll `navigator.getGamepads()` once a frame inside `sample()`, prefer the last-connected pad, accept only `mapping === 'standard'`. Listen to `gamepadconnected` / `gamepaddisconnected` for the "connected" flag. Browsers only expose a pad after a button press on the page.
- Feed the left stick into the same forward / strafe as keys and the touch stick; held buttons into the same held flags; presses into the same one-shot edges. The game code does not need to know a controller exists.
- A mode callback from the game: `'menu'` (menu screen, paused, any dialog open), `'build'` (strike places), `'play'`.
- Menus: collect visible buttons / inputs / selects inside the topmost visible `[aria-modal="true"]` dialog (else the page, minus the touch pad), move a highlight class with the D-pad, A calls `.click()`, B dispatches an Escape keydown on `document` (so every dialog's existing capture-phase Escape handler works), Start dispatches P. Left / right on a range slider steps it; on a select changes the option; both fire `input` and `change`.
- Clear the menu highlight when leaving menu mode.
- Rumble: `gamepad.vibrationActuator.playEffect('dual-rumble', { duration, strongMagnitude, weakMagnitude })` from the same place phones vibrate, behind the same Vibration setting and rate limit.
- Track "last device used" (`padActive`): the first stick move or button sets it, a real key or mouse press clears it. Use it to switch hints and to stop following the mouse.
- Hints and the how-to-play card show controller lines (Xbox names, PlayStation names in brackets) when a pad is connected.

**Bugs met while building it:**
- The build ghost followed the mouse pointer on desktop even with a controller in hand, so towers were aimed at wherever the mouse sat. Anything aimed by the mouse needs a controller fallback (in front of the player).
- Tests: with the sim frozen, the page's own frame loop read the fake button press and threw the edge away before the test stepped the sim. Press and step in the same `evaluate` call.
- Headless frames take about a second each; drive menu tests with a `padSample()` hook instead of waiting for frames.

**Test hook:** `pad({ axes: [lx, ly, rx, ry], buttons: [17 booleans] })` replaces the real pads (null gives them back), `padSample()` reads it once without a frame, `padInfo()` returns connected / active / focused button / paused / build mode / arm / swinging. A full check (menu → setup → start → move → look → strike → swap → element → block → pause → resume → build → place) is in the project history; rerun it after input changes.

## 3. Key rebinding (plan, not yet built)

- One actions table (the same names as `PAD_MAP`: jump, dodge, strike, element, block, swap, summon, build, wall, tower, place, pause, sprint, move up / down / left / right) with default key codes, stored in settings with a version.
- `input.ts` reads keys through the table (`keys.has(bind.jump)`) instead of literal codes.
- Settings → Controls: a row per action showing its key; "Change" waits for the next key (Esc cancels), warns and swaps on a conflict, "Reset to defaults" restores all. Mouse buttons can be bound the same way (`Mouse0`, `Mouse2`).
- Use `e.code` (physical position, so AZERTY players get the same layout) for storage and `e.key` for display.
- Tests: defaults have no duplicates; a swap on conflict leaves no action unbound; old saved settings without the table load the defaults.
- Controller remapping can reuse the same rows with a second column (button indices).

## 4. A downloadable PC game (plan, not yet tried here)

The game is a static site, so it can ship three ways, simplest first:
1. **itch.io as an HTML5 game (free, easiest):** `npm run build`, zip the *contents* of `dist/` (index.html at the top of the zip), upload as "HTML", tick "This file will be played in the browser", set the frame size (1280×800) and enable the fullscreen button. `vite.config.ts` must keep `base: './'`. The service worker is harmless but can be skipped there.
2. **A desktop app with Tauri** (small download, about 10 MB, uses the system web view; needs the Rust toolchain on the build machine): `npm create tauri-app` or add Tauri to the project, point it at `dist/`, build installers per OS on that OS. Check WebGL performance in the system web view (Safari's on macOS, WebView2 on Windows).
3. **A desktop app with Electron** (bigger, about 100 MB, bundles Chromium, so the game behaves exactly as in Chrome): a `main.js` that opens a `BrowserWindow` loading `dist/index.html` with `backgroundThrottling: false`, packaged with `electron-builder`. Simplest path to Steam.

**Steam:** a Steamworks developer account and a one-off fee per game; upload the Electron (or Tauri) build with SteamPipe; achievements and cloud saves need a bridge such as `steamworks.js` for Electron. The owner has to create the account and pay; never do that for them.

**Things that change in a desktop app:** no browser address bar, so add a Quit button to the menu; `localStorage` still works (per app); pointer lock and gamepads work in Electron; turn off the service worker in the app build (files are local).

## 5. PC quality and screens (partly tested)

- The Low / Medium / High / Auto tiers already exist; on a PC start Auto at High and let it settle. A future "Ultra" tier could raise shadow-map size, grass density and particle shares; keep phone budgets untouched.
- Respect `devicePixelRatio` up to 2 on High (perf owns the pixel ratio).
- Add a fullscreen toggle (F11 works in browsers; an in-game button uses `requestFullscreen`).
- Test 1920×1080 and an ultrawide layout for the HUD corners.

## 6. Checklist for a PC release

- Keyboard, mouse and controller can each finish a whole match and every menu without touching another device.
- Pause on lost focus; the mouse is released in menus.
- Hints follow the last device used.
- Settings: look sensitivity, invert Y, vibration / rumble, quality, field of view, fullscreen, (key rebinding once built).
- Build passes, picture sheet at 1920×1080, busy-scene timing.
- For a download: Quit button, app icon, version number on the menu, the service worker off.
