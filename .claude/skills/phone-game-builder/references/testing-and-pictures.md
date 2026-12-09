# Testing and pictures in a headless cloud browser

## Contents
1. Ground rules
2. Driving time exactly
3. Placing the player, the foe and the camera
4. Picture runs and contact sheets
5. Checking that a move really works
6. Busy-scene timing
7. Phone touch checks
8. Keeping runs inside tool limits
9. Unit tests for pure modules

## 1. Ground rules

- Chromium and Playwright are often preinstalled; use them as they are (do not reinstall). Load with `NODE_PATH=$(npm root -g)` when the script lives outside a project with Playwright in it.
- Launch with software WebGL: `chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })`.
- Start the dev server in the background, then wait for it instead of sleeping: `(nohup npm run dev > dev.log 2>&1 &)` and `until curl -s -o /dev/null http://127.0.0.1:<port>/; do sleep 1; done`. If a script fails with `ERR_CONNECTION_REFUSED`, the server died: restart it.
- Collect `pageerror` and console errors in every script and print them at the end; "no errors" is part of done.
- Do not edit source files while a picture run is going (the dev server hot-reloads mid-run).
- Software rendering takes about 1-1.5 s per frame: frame rate cannot be judged here. Say so and leave it for the phone.

## 2. Driving time exactly

- Headless Chrome often does not run `requestAnimationFrame` during `waitForTimeout`. Pump frames yourself: `p.evaluate(n => new Promise(r => { let i = 0; const f = () => ++i >= n ? r() : requestAnimationFrame(f); requestAnimationFrame(f) }), n)`.
- After `skipIntro()`, pump about 10 frames before calling `advanceSim`, or the countdown phase swallows it (a test that "did nothing" was this).
- `freezeSim(true)` then `advanceSim(t)` steps the game by exact amounts; rendered frames no longer move time, so a picture shows exactly the moment you asked for.
- One-shot presses (`act('swap')`, `act('art')`) need an `advanceSim(1/30)` after them to be read. Held input (`hold({ability: true})`) stays until changed.

## 3. Placing the player, the foe and the camera

- Pick the subject point first, then put the player `dist` metres back along a chosen yaw: `x = fx - sin(yaw) * dist`, `z = fz - cos(yaw) * dist`, and `hold({ yaw })` so the player faces it.
- Use `warpFoe(x, z)` to bring the foe to open ground. Bases and forests block cameras; low valleys fill with fog. Print a height grid from the pure terrain module (`heightAt` over a 15 m grid) to find a high, open spot instead of guessing.
- Camera as `[side, up, back, ahead]` relative to the player's facing: `from = player + right * side - forward * back + up`, `to = player + forward * ahead`. For a stream or beam, film from the side (side 6, up 0.6, back -0.5) or the player hides it. For a crack or spike on the ground, go higher (up 3+) and further back.
- When a picture looks wrong, check the camera before the code: in one run the flame looked like it went backwards, but the player was simply hidden under the HUD panel at the bottom of the frame.

## 4. Picture runs and contact sheets

- One script per feature (`tools/shots/<feature>.cjs <label> [subset]`), each taking a new page per subject, with a `PLAN` table of distance, camera and picture times. Keep pictures out of git (`tools/shots/shots/` ignored); only the final sheet goes to `docs/master-plan/`.
- Allow an env override for quick tries (`YAW=2.4 node sig.cjs try earth`) so you can test angles without editing.
- Build a sheet with `scripts/contact_sheet.py`: one labelled row per subject, four moments each. View it, then open single frames full size for anything doubtful.
- Hide only what blocks the view (feed, radar, fps, touch layer); keep the HUD row that proves the feature (an energy bar) visible.

## 5. Checking that a move really works

Pictures can look right while the move does nothing. For each attack:
1. Place the foe in the open, read `nearestFoe().hp`.
2. Use the move, advance its full duration, read hp again; print the feature's info hook too.
3. Expect damage. If none: is the foe moving away or toward you (bots charge in)? Is a guard blocking it from the front? Is the effect skipping work far from the camera (damage must never depend on the camera)? Are particles reaching as far as the damage reach?

## 6. Busy-scene timing

- `game.cjs <label>` style script: start a match with many bots, advance 10 s of game time, report `simMsPer10s`, errors and live counts. Normal spread here was about 120-310 ms on a noisy machine; run twice if one result looks high and report the spread, not a single number.
- Measure before and after each step and write both in HANDOFF. Features nobody uses in the busy scene (player-only moves) should show no change; say that.

## 7. Phone touch checks

Use a phone device profile (`devices['iPhone 13 landscape']`) and CDP touch events (`Input.dispatchTouchEvent`), not mouse clicks. `scripts/touch-check.cjs` reads the camera matrix (`elements[0], [2]` = screen-right x, z; `-elements[8], -[10]` = forward) and checks:
- stick up: movement · forward > 0.9
- stick right: movement · screen-right > 0.9
- drag right: view yaw turns toward the old screen-right
Also print each button's rectangle to catch overlaps and buttons hidden off screen.

## 8. Keeping runs inside tool limits

- Tool calls time out around 10 minutes. A full picture run of four subjects with software WebGL took about 6 minutes: run subsets (`earth,water`) or background the run and wait with a loop on its output, never with `sleep`.
- Wrap scripts in `timeout 590`.
- Long background runs: write output to a log and poll it with `until grep -q ... log; do sleep 5; done`.

## 9. Unit tests for pure modules

- Test shapes, not exact floats: "rises then holds then sinks then -1", "the crack aims at the nearest foe in front, else straight on", "energy refills only after the delay".
- Keep a balance test where it matters (damage per second per faction within a band) so tuning cannot quietly break balance.
- When a pure function gains a field (`fissureAim` returning `index`), add an assertion for it the same day.

## 10. Picturing animation clips in headless Chrome (learned in 8.5)

- Headless Chrome with swiftshader draws ~5 frames a second. If the sim caps a step (0.05 s) but the animation mixer runs on wall time (here up to 0.1 s), the two drift apart; and the game keeps rendering while `page.screenshot` runs, so a 0.7 s clip can finish between two pictures. A picture of "the pose" then shows the idle stance and looks like the clip never played.
- Check the clip with a test hook first (the animator's current action name), then picture it with a fixed page clock: in `addInitScript`, wrap `requestAnimationFrame` so each real frame passes a timestamp exactly 1/60 s later, and stop the clock (a window flag) while the picture is taken. Pump `round(t * 60)` frames to reach time `t`. Script: `tools/shots/poses.cjs` in Elemental Bastions.
- Hand-posed clips should start from the pose the character is blending out of (the idle stance). A clip that starts from a very different stance (wide horse stance from a side-on fighting stance) swings a leg through the floor during the cross-fade.
