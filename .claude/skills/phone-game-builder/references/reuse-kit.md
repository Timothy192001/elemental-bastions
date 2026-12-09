# Reusing parts of a finished game (characters, movement, world, effects, sound)

A new game does not have to start from zero. Elemental Bastions' parts are free to reuse: the code is the owner's, and every asset is CC0 (Quaternius characters and animations, Poly Haven textures and rocks; licences travel with the files). Use this when the owner says "use the characters / graphics / movement from the last game".

## Contents
1. What can be lifted
2. How to lift a part (harvest.py)
3. Cutting the old game's identity out
4. Wiring lifted parts into a new game.ts
5. Changing the look of lifted characters
6. Checks after lifting

## 1. What can be lifted

| Part | What you get | Lifts cleanly? |
| --- | --- | --- |
| characters | 4 rigged samurai captains (fire / earth / air / water colourways), 27 motion-capture clips, katana, spring-hung armour, face rig (blinks, eye looks, expressions), hand poses, feet planted on slopes, LODs, close-up viewer | Yes; needs `elements.ts` (type only) |
| movement | jump, double jump, roll, air dash, block and parry, 4-hit combos, camera feel, shake and hit-stop, keyboard / mouse / phone controls | Yes; combos are per element |
| world | terrain, wind-blown grass and trees, leaves and petals, three times of day, fog and haze, sun shafts, water / lava / ice, rain and ash, footprints, quality tiers, post effects | Mostly; map layout comes from `elements.ts`, bases from `bases.ts` |
| effects | particle buses and all four element effect sets, decals, light pool, signature moves (flamethrower, whip, fissure, tornado) | Yes |
| sound | mixer, footsteps, sword and element sounds, procedural music, ambience; no audio files | Yes |
| ui | settings, tutorial card, damage numbers, radar, trophies, countdown / pause / end, offline worker, phone fullscreen | Yes; rename storage keys and CSS prefixes |
| bots | targeting, skill levels, squads, classes | Pattern; tied to the old rules |
| tools | picture / timing scripts, pose preview, Python rigging scripts | Yes |

`game.ts` (the old wiring, about 6000 lines) is not lifted whole: write a new, smaller `game.ts` and copy over the methods you need (for example `stepPlayerMove`, `updateCamera`, `animateCaptain`, `hurtFighter`, the effect step functions) as you wire each part in.

## 2. How to lift a part

1. Clone the old repo next to the new one if it is not there.
2. `python3 <skill>/scripts/harvest.py --list` shows the parts.
3. `python3 <skill>/scripts/harvest.py <old-repo> <new-repo> characters movement world --dry-run`, then without `--dry-run`.
   - It follows `import` lines, so every file a part needs comes along (and its tests).
   - It never overwrites a file already in the new project; it lists them instead.
   - It ends with the list of "glue" files to edit and the tests to add to `package.json`.
4. `npx tsc --noEmit`, `npm test`, `npm run build`. A harvest of all parts compiled cleanly in an empty project (134 files, about 29 MB of models and textures).

Prefer fewer parts: every part brings weight (characters alone are about 26 MB of models). For a game without the samurai, skip `characters` and keep `movement` with your own models.

## 3. Cutting the old game's identity out

The coupling is concentrated in a few files on purpose:
- `elements.ts` holds the four bastions: ids, names, colours, base positions, map size, stats. Replace its contents with the new game's teams / factions / map, keeping the exported names at first so the lifted code compiles; rename later with the type checker's help.
- `combo.ts`, `bend.ts`, the `*-fx.ts` tables are keyed by element. Keep the elements you want, delete the rest, retune numbers.
- `bases.ts` / `base-plan.ts` draw the old bastions; drop them from `world.ts` or replace with the new landmarks.
- `sim.ts` and `modes.ts` are the old rules; keep the parts that fit (damage, resist, steering) and rewrite win rules.
- Rename the test hook (`window.__bastions` → `window.__<newgame>`), the `localStorage` keys (`eb_*`) and the CSS prefixes (`eb*-`) so the two games never share saved data on one device.
- Change the service worker `VERSION` prefix and the PWA manifest name and icons.

## 4. Wiring lifted parts into a new game.ts

Order that works: world (scene, light, terrain, sky, perf tiers) → player character (captain, animator) → input and movement → camera → combat (guard, combo, hit) → effects → sound → UI. After each, run the game, take a picture, commit. Keep the frame loop order from `architecture.md`.

## 5. Changing the look of lifted characters

- Colourways and wear: `captain.ts` `finishElement` (`LACQUER_TINT`, `bakeWear`, `patchShader` looks) recolours a model at load; add a new look there instead of editing the GLB.
- New clothes, faces or bodies: the Python scripts in `tools/rigging/` rebuild models on the same 65-bone skeleton (they need Blender-free Python + numpy, and some need the Quaternius "Universal Base Characters" pack on the owner's computer, which is not in the repo). Any model on the Quaternius UAL skeleton can use the same animations.
- Hair colour multiplies the texture, never replaces it; check close-ups from front, side and back after any change (`tools/hand-lab`).

## 6. Checks after lifting

- `scripts/touch-check.cjs` (controls still go the right way after the new camera code).
- A picture sheet of the lifted parts in the new world.
- A busy-scene timing, since the new game's counts differ.
- `public/LICENSE.txt` lists the lifted assets and their sources.
