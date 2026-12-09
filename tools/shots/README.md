# Picture and timing scripts (MASTER_PLAN before / after shots)

Dev-only helpers used for the MASTER_PLAN pictures. They drive the game in headless Chromium
(Playwright, software WebGL) through the `window.__bastions` test hook. Not part of the build.

Start the dev server first (`npm run dev`, port 47321), then run from **this folder** (pictures go
to `tools/shots/shots/`, which git ignores):

```bash
node sky.cjs before gold high
```

- `sky.cjs <label> [timeOfDay] [quality]`: the five Phase 3 camera spots (wide field, captain, base
  gate, forest edge, lava pool), HUD hidden, saved as `shots/sky-<label>-<spot>.png`.
  - `SPOTS="$(cat spots/basespots.json)"` uses other camera spots: each one is `[from, to]`, with
    heights above the ground.
  - `WEATHER=rain` switches the weather.
  - `RIPS="$(cat spots/rips.json)"` starts lagoon ripples before a spot's picture.
- `wind.cjs <label> [timeOfDay] [quality] [spotJSON]`: four frames 0.5 s apart, for moving things.
- `fire.cjs <label> [moves]`: MASTER_PLAN 6.1 pictures of the Fire combo, each Fire bend and hits
  (`combo,fireball,fan,ring,meteor,hit,impact`). It steps the game with `advanceSim` and freezes the clock in
  rendered frames (`freezeSim(true)`), so each picture is at an exact moment. `PORT=47400` points it at a
  second server (for example `npx vite preview` of a build of the old code, for before pictures).
- `water.cjs <label> [moves]`: the same for MASTER_PLAN 6.2, the Water combo, bends and hits
  (`combo,blast,jet,tidal,spear,hit,impact`). `DEBUG=1` logs `waterInfo()` per picture.
- `game.cjs <label>` (`PORT` as above): smoke test plus a busy-fight timing (`simMsPer10s`; normal spread is about
  120-170, so run twice if one run looks high) and an error list.

Spot files: `basespots.json` (each base from the gate side and from behind), `surfspots.json` (lagoon,
lava, ice), `ripspots.json` + `rips.json` (ripples), `wspots.json` (weather).

Tips:
- Each captured frame takes seconds of real time while the page clock follows the wall clock, so
  anything timed by `performance.now` races ahead; effects timed by the match clock (or the clamped
  clocks in `surfaces.ts` / `weather-fx.ts`) do not.
- For a before picture, `git stash -u`, run the script, then `git stash pop`.
- A run that takes longer than about 9 minutes can be cut off by the tool's time limit; use fewer
  spots.
