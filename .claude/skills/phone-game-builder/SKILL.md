---
name: phone-game-builder
description: The proven playbook for building a polished 3D browser game for phones and PCs with Claude Code (Vite + TypeScript + three.js, static site, PWA), learned from shipping Elemental Bastions — project skeleton, reusing its characters, animations, movement, world, effects and sound, the step-by-step master plan that runs autonomously, pure-rules / visuals code split, test hook, headless Playwright pictures and timing, touch and controller (Xbox / PlayStation) controls, PC release (itch.io, Steam via Electron or Tauri), quality tiers, deploy hand-off, and many real bugs with fixes. Use it whenever the user wants to start, plan, continue or polish a browser, three.js, mobile web or PC game, a game like the last one, a game master plan, controller support, or to add moves, effects, graphics, characters, controls, modes or sound to such a game, even if they never say skill or name the tech.
---

# Phone game builder

This is how Elemental Bastions (a phone-first 3D sword-and-elements battle game in the browser) was built from an empty repo to a full game in a handful of days, rewritten so the next game goes faster and avoids the same potholes. Follow the shape; change the content to fit the new game.

The person you build for may not be a coder. Talk in plain words: what changed, what they will see, what to try on their phone. Never ask them to read code or run git.

Build original games. A new game can borrow a genre, a mood or a mechanic, but not another game's name, characters, art, music or levels. Describe an art direction in your own words (for example "golden-hour light, wind in tall grass, weighty swordplay") instead of copying a specific game.

## The order of work

1. **Pin the pitch** (one short conversation). Genre, the one-minute loop, the setting and look, phone or desktop first, single player or not. Write it into `README.md` as a player-facing pitch plus controls. Pick sensible defaults rather than asking many questions.
2. **Lift what already exists.** If the new game can use the old game's characters, movement, world, effects, sound or UI, read `references/reuse-kit.md` and copy those parts with `scripts/harvest.py` before writing anything new. It brings every file a part needs and lists what to edit.
3. **Lay the skeleton** (first session). Read `references/architecture.md` and create the same layout: Vite + TS strict + three.js, `game.ts` wiring, pure rule modules with node tests, `input.ts`, `perf.ts` quality tiers, `settings.ts`, HUD in `index.html`, PWA files, the `window.__<game>` test hook, `CLAUDE.md`, `HANDOFF.md`. Get a playable loop on screen early, ugly is fine: move, look, hit something, win or lose.
4. **Write the master plan** (`MASTER_PLAN.md`). Read `references/master-plan.md` and copy its template: autonomous-mode instructions at the top, an art direction, hard performance budgets, rules for every step, then phases of small numbered steps with a one-paragraph spec each, a "Decisions the owner can change" log and an "Ideas for later" list. Show the plan to the owner once, then run it.
5. **Run the step loop** until the plan is done (below).
6. **New ideas become new steps.** When the owner asks for something new mid-way ("add a flamethrower"), add it as the next numbered step in a new or existing phase, build it with the same loop, and tick it.

## The step loop (every step, no exceptions)

1. Read `CLAUDE.md`, the top of `HANDOFF.md` and the step's text.
2. Put the step's rules and tuning in a **pure module** (`<topic>.ts`: numbers in one exported const, small functions, no DOM or three.js) with a `<topic>.test.ts`, and put the look in a **visuals class** (`<topic>-visuals.ts`). Keep `game.ts` as the place that wires them together. This split is what kept a 6000-line game editable.
3. Add a hook function to the test hook (`<topic>Info()`) that reports what the step's feature is doing, so scripts can check it.
4. `npx tsc --noEmit && npm test && npm run build` must be green.
5. **Look at it.** Drive the game headless with Playwright, freeze time, pin the camera, take pictures at exact moments, build a labelled contact sheet, and actually view it. Read `references/testing-and-pictures.md`. Most real bugs in this project were found by looking at pictures, not by tests.
6. **Check it works in play**, not just in pictures: put a foe in front, use the feature, read its health before and after. Moving targets matter: a move that hits a standing dummy can miss a foe who charges in.
7. Measure a busy scene before and after (sim ms per 10 s of game time) and write both numbers down. Headless numbers are noisy; give the normal spread.
8. Commit with a clear message, push, tick the step in the plan, add a dated HANDOFF entry (what changed in plain words, numbers, what to check on the phone, how it was built), update the "Where I stopped" line at the top of HANDOFF, and keep `CLAUDE.md`'s file map and hook list true.
9. Start the next step without waiting. Where a step needs the owner's taste ("ASK"), pick what you would recommend, build it, and log the choice and the alternatives under "Decisions the owner can change".

Stop only for things you cannot do: money, accounts, passwords, deploys, or something broken after three different attempts. Then write exactly where and why in HANDOFF.

## Deploys and phones

You do not deploy unless the owner says so in this project; usually another assistant or the owner does. When a batch is ready, say so and give them a copy-paste message for whoever deploys: repo, branch, commit, build command, output folder, production (not preview) target, and what to check afterwards. Bump the service-worker cache version yourself before that, or phones keep showing the old game (see pitfalls). If the owner reports "nothing changed", "controls are backwards" or "a Netlify logo covers a button" on their phone, first suspect an old or preview deploy, not the code: check the build they are on before changing anything.

## Reference files (read when the step needs them)

- `references/architecture.md`: the code layout, frame loop, test hook, input and touch controls, quality tiers, HUD and z-index rules, settings and storage, PWA. Read before laying the skeleton or touching a core system.
- `references/master-plan.md`: templates for `MASTER_PLAN.md`, `HANDOFF.md` entries and `CLAUDE.md`, and the phase list that worked (characters, movement, world and light, sound, gameplay, moves and effects, extras).
- `references/testing-and-pictures.md`: headless Playwright recipes: driving time, pinning cameras, placing the player and foes, contact sheets, timing runs, phone touch checks, keeping runs under the tool time limit.
- `references/effects-cookbook.md`: how the element effects were made to look physical (fire, water, earth, air), particle buses, ground decals, light pools, screen ripples, signature moves, and their per-tier budgets.
- `references/reuse-kit.md`: what each part of the finished game gives you, how to copy it into a new project, which files hold the old game's identity and how to cut it out, and the order to wire parts into a new `game.ts`.
- `references/pc-games.md`: PC players' expectations: desktop browser basics, controller support (built and tested: button map, menus by D-pad, rumble, fake-controller test hook), key rebinding (plan), shipping on itch.io or Steam as an Electron or Tauri app (plan), PC quality and screen sizes. Read it whenever the game should play on a computer or with a controller.
- `references/bending-moves.md`: the recipe for element punches, dashes, getting hit (hit weight, stagger, damage graphics) and any new bending move: finding the impact time in a clip, pure rules with tests, element looks on the fists, hit bursts, the forward / back dash and where its push comes from, removing weapons baked into models, test pictures, and the mistakes made. Read before adding or changing a move.
- `references/crowds.md`: big armies on a phone (hundreds of animated fighters with the same look): measuring first, a few full characters near the camera and a GPU crowd (vertex animation textures, one instanced mesh per part, near / far levels), sim grids and slower far thinking, an army-size option, and the mistakes made. Read before raising fighter counts.
- `references/pitfalls.md`: every hiccup that cost real time and the fix. Skim it at the start of each session; search it when something looks wrong.

## Scripts

- `scripts/harvest.py`: copies parts of a finished game (`characters`, `movement`, `world`, `effects`, `sound`, `ui`, `bots`, `tools`) into a new project with every file they depend on, their tests and assets; never overwrites; lists the files to edit (`python3 harvest.py --list`).
- `scripts/clip_hits.py`: prints when each hand lands in an animation clip (furthest from the hips), so effects and damage fire on the real impact (`python3 clip_hits.py anims.glb Kata_Punch`).
- `scripts/contact_sheet.py`: labelled grid of screenshots, one row per subject (`python3 contact_sheet.py out.jpg "Row title" a.png b.png ... -- "Row 2" c.png ...`).
- `scripts/shots-template.cjs`: a Playwright driver to copy into `tools/shots/` and adapt: starts a match, freezes the sim, places player and foe, pins the camera, runs an action and saves pictures at set times plus hook readouts.
- `scripts/touch-check.cjs`: emulates a phone with real touch events and reports whether stick-up walks forward, stick-right walks right and drag-right turns right. Run it after any change to input or camera.
- `assets/sw.js`: the service worker that worked (network-first page, cache-first files, versioned cache).
