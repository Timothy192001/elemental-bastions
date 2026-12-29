# Lessons learned

What earlier sessions paid for, one line each. Read it before you start; the rules it grew into are the playbook in
`AGENTS.md`.

**Adding one.** When you fix a bug or a bottleneck that has come back, or that the next session could walk into again,
add one line at the end of its section, in the same PR as the fix:

`- YYYY-MM-DD: what goes wrong and why -> what to do instead (file, test or PR that shows it)`

Only what you have seen and checked, never a guess. Look first whether a line already says it, and make that one better.
If two PRs both add a line, keep both. A lesson that a test can hold belongs in a test too; name it in the line.

## Plugins and parallel work

- 2026-12-24: sessions working at once collided in `src/game/game.ts` -> a feature is a folder with a `register.ts`, found by its path (#241).
- 2026-12-24: the registry only logs a bad default export, so a typo ships as a feature that is silently missing -> `tests/feature-plugins.vitest.ts` checks every folder in `npm test`.
- 2026-12-24: feature PRs left "add my test to `package.json`" to whoever merges, and nobody did: eight test files in `src/features/` never ran in CI -> whoever merges a wave adds the lines its PRs ask for.
- 2026-12-24: of two script keys with one name in `package.json` only the last counts, silently -> look for the name before you add it.

## Phone screens

- 2026-12-24: a button placed a fixed way up from the page's edge ends up under a row that has grown to two lines -> lay it out from its neighbour, not from the edge (#241, `tools/shots/menu-overlap.cjs`).
- 2026-12-24: controls that were clear at 844x390 lay over each other at 390x844, and buttons added soon after did it again -> measure both, on every screen you touch (#249, `tools/visual-critic/`).
- 2026-12-24: a panel's `keydown` listener left on after closing blocks walking -> capture phase while open, removed on close; try WASD after closing.
- 2026-12-25: a drag read from pointer events alone dies when the browser takes it for a gesture of its own (`pointercancel` within the stick's dead zone: nobody walks), and one release that never comes makes every later thumb a look -> follow the finger's touch events too, hold `touchmove` back, and let a new first finger drop the old ones (`src/bases/walker/controls.ts`, `tools/shots/base-touch.cjs` with `GRAB=1` / `LOST=1`).
- 2026-12-25: the touch was only taken in if its pointer had come first; told the other way round, a cancelled pointer left nobody walking -> whichever event comes first makes the finger and the other joins it, ids are never compared with 0, and a `lostpointercapture` that bubbles up from a child is no release; test both orders (`src/bases/walker/controls.test.ts`, `ORDER=touch` in `tools/shots/base-touch.cjs`).
- 2026-12-26: a feature that puts its own `<style>` in the page comes after `src/style.css`, so at equal weight it takes only the properties it names: the base menu's chosen tab kept dark letters on its dark background -> outweigh it (`body ...`) and set letters and background in one rule (`tests/phone-play-audit.vitest.ts`).
- 2026-12-26: `white-space: nowrap` on a line whose words come from elsewhere ran the siege announcer off an upright phone and under the status card sideways -> let such a line wrap, and check its box at both phone sizes with the longest sentence (`tests/phone-play-audit.vitest.ts`).
- 2026-12-26: a phone's walkable base has no shadow map (its Low), so a fix to the sun's shadow map never shows there and everything went on floating -> its shadows are `src/features/base-sun-grounding`; look at both when a shadow is wrong.
- 2026-12-28: each element keeps its own `#ebe-touch` on the page, hidden, so `querySelector('#ebe-touch ...')` may find buttons nobody sees, and a check taps at 0,0 -> ask for `#ebe-touch:not([hidden])` (`src/features/siege-compact-hud/`).
- 2026-12-29: a duel's "Hajime!" and the standoff's hint were each checked alone and came in the same tick in the same place, so the hint that saves a fifth of the health was unreadable -> look at a screen in the moment things begin, by the game's own clock (`advanceSim` in small steps), and measure all its lines against each other (`src/features/duel-standoff-words/lab/check.cjs`).

## Speed

- 2026-12-24: anything that changes a shader's program key in a match (number of lights, shadows on or off, a new material) freezes phones -> keep lights in the scene at intensity 0, compile in the warm-up (`tools/shots/tier-switch.cjs` must count 0).
- 2026-12-24: two `onBeforeCompile` materials with the same function text share one program, and one of them gets the wrong look -> give each its own `customProgramCacheKey`.
- 2026-12-24: triangles without area, once lit, are white-hot squares under the bloom -> drop them when building geometry (`solidOnly` in `src/game/bending-crag.ts`).
- 2026-12-25: using low red values to identify hair gave dark skin a hair highlight -> use the material identity for sheen (astra-visual-unity-v5/unity.test.ts).
- 2026-12-25: `textContent` or `hidden` set anew every frame, even to what it was, works out the styles of the whole page again, for the stylesheets have some 45 `:has()` rules: 4-6 ms a frame on a phone -> write only what changed (`game.ts` `setText`, `setHidden`), and read the window's size from `sizeW` / `sizeH`, never `innerWidth` in a frame (it forces that work at once).
- 2026-12-25: a feature that adds a light as a fight begins changes every lit material's shader, and each is built again as it is first seen -> on phones a scene keeps the lights it was warmed up with.
- 2026-12-25: a material with two sides that is `transparent` is drawn twice and looked up twice a draw -> `forceSinglePass: true` on anything with `depthWrite: false`.
- 2026-12-25: one instanced mesh over a whole field is never out of view, for the camera or the sun -> `splitInstances` (`instance-cells.ts`).
- 2026-12-25: two profiles taken minutes apart differed by half on the same build -> run the old and the new build side by side (`tools/shots/phone-profile.cjs`, `ROOT`), and trust counts before milliseconds.
- 2026-12-26: a per-frame path passed on Node 24 and broke the 6,000 bytes a tick limit on Node 22, which CI runs: `Math.hypot`, `**`, array destructuring, closures, small lists, `addUpdateRange` and even a call to a shared quaternion helper leave garbage there -> `Math.sqrt` of written-out squares, hot quaternion and vector maths inline, results into fixed arrays, one reused range object; measure on Node 22 (`aim` in `src/game/motion-gait.ts`, `tests/trial2-all-modes-locomotion.vitest.ts`, `combat-vfx-polish.test.ts`).
- 2026-12-26: a shadow switched off by setting the city sun's `shadow.intensity` or `needsUpdate` once was back a frame later, for the night lighting writes both every frame -> hold the values while the switch is off (`holdShadow` in `src/features/graphics-audio-settings/shadows.ts`), and check the picture, not the flag.
- 2026-12-26: a new `VERSION` alone still opened the old page: a plain `fetch` in the worker may be answered from the browser's own copy (GitHub Pages allows it ten minutes), and the new cache then keeps a stale file for good -> bump `VERSION` with each release, and ask for the page and unhashed files with `cache: 'no-cache'` (`public/sw.js`, `tests/sw-cache-refresh.vitest.ts`).
- 2026-12-26: a ring or a `hidden` written every frame keeps the page's styles busy for a change nobody sees -> write on a change only, and give a cool-down's ring about eight steps a second (`src/game/ring-steps.ts`, `setPillar`).
- 2026-12-27: adding fractional seconds to a shared shader uniform cost 16 bytes a frame on Node 22 -> accumulate integer ticks and convert to seconds in the shader. Measure the plugin directly because the siege benchmark only runs its own components (`src/features/astra-face-realism/face.test.ts`).
- 2026-12-27: The graph alone missed repeated arm clearance and leg solves in the skeleton writer -> measure with the player layers mounted and the player position following the matrix, and discard windows where garbage collection shrank the heap (`tests/astra-wave6-alloc-budget-cleanup.vitest.ts`).
- 2026-12-27: Match braking varied from 4,279 to 7,135 bytes per tick across fresh Node 22 runs. Repeat the budget test with limited CPUs and keep the rotation math on fixed buffers even inside helpers such as `alignHinge` in `motion-legs.ts` (#489).
- 2026-12-28: pictures painted in slices of a few milliseconds a frame, fine in the open city, were not done when a siege began: behind the loading screen a frame can take a second, and `ready()` is waited for only so long -> behind a loading screen paint in one go (`weave` in `src/features/siege-woven-banners/loom.ts`).
- 2026-12-28: A jaw alone passed its allocation check, but moving a loaded fighter with gaze and expressions together exceeded 6,000 bytes per tick. Measure both pose and restore after switching attribute formats (`tests/jaw-buffer-writes.vitest.ts`).
- 2026-12-29: a roof of the city's building kit that runs out into a point (`roof(..., 'spire')`, `'hip'`) has corners whose normal is zero; lit, one such pixel is no number and the bloom turns the whole page black -> check every corner's normal of what is built from the kit, on all detail levels, and turn those up (`facing` in `src/features/siege-citadel/keep.ts`, `tests/siege-citadel.vitest.ts`).
- 2026-12-29: a glow set as a material's `emissive` is one even light over the whole mesh: a burning coat was a flat neon red shape without folds or its own colour -> read that colour in the shader and light only a part of it there (`src/features/burning-cloth/shading.ts`).

## Sound

- 2026-12-26: a footstep for every print on the ground (one per stretch of ground covered) fires 13 times a second at a sprint -> sound it when a boot comes down, about 4 a second (`src/features/combat-hit-feel-audio-polish/steps.ts`, `tests/audio-foley-polish.vitest.ts`).
- 2026-12-26: a feature with an `AudioContext` of its own misses the game's limiter, mute and sliders, and is one more thing for iOS to put to sleep -> use the game's (`audio.getContext()`, `getMixer()`), ahead of its one limiter (`src/features/soundscape-wardrums/engine.ts`).

## Bodies in motion
- 2026-12-28: every check of the stride went straight ahead, so nobody saw that a sidestepping foot skated a centimetre over the floor for up to half the time: a planted foot's slip does not show it -> count low, quick feet as well, sideways and backwards (`tests/duel-sidestep-footwork.vitest.ts`), and in a live fight, where the way is never quite sideways and the gaits' landings are uneven.
- 2026-12-28: feet lifted over the graph's pose passed every check on the skeleton and still slid in the game: `groundBoots` runs last and pulls the body down until the lower boot is on the floor -> check anything that raises both feet on the bones after `groundBoots`, hips included (the last test in `tests/duel-sidestep-footwork.vitest.ts`).
- 2026-12-27: At higher sprint speeds, a late transition blend carried swing into the first loaded frames. Include that blend in the skinned boot test and check the support leg immediately before grounding.
- 2026-12-27: a stride, arm or lean laid over the graph's pose that switches on and off with the graph's state is unseen by its blending: limbs jumped up to 130 degrees and the hips 19 cm in the one frame between a run and a cast -> let a layer come and go over time, and compare the final bones frame by frame across the change (`tests/claude-run-cast-blend.vitest.ts`, `src/features/claude-run-cast-blend/lab/check.cjs`).
- 2026-12-26: #440 and #441 made the strides quicker and shorter at the same speed (Base jog 2.47 to 2.10 m, sprint 3.35 to 2.57 m), and the hero seemed to run in place though every test passed -> measure ground a stride, and look at the side view beside the last good build (`tools/shots/loco-stride.cjs`, `tests/loco-ground-per-stride.vitest.ts`).
- 2026-12-26: a foot found to stand by its height alone takes in a swinging one that skims the floor, and its slide reads ten times too high -> it also has to go ahead slower than the body (`gauge` in `tools/shots/loco-stride.cjs`).
- 2026-12-26: Faster turnover can release a Base boot early. Set cadence before calculating reach and check world-space toe travel through release as well as during locked contact.
- 2026-12-26: Opposite arm and knee motion can leave both hands ahead of the chest. Check each wrist on both sides of its shoulder over a stride, and compare jog and sprint cadence after the player layers run.
- 2026-12-25: Compare the final Base skeleton with Trial 2 across a full stride. Keep wall charging on its hook and let the graph alone pose a moving hero.
- 2026-12-25: Sample the slow forward walk as well as the jog and sprint. A held elbow can push the shoulder back even after the extra swing is gone. Compare final bones and planted feet at 30 and 60 Hz.

- 2026-12-25: A late foot-driven shoulder correction fought CityWalk. Mount v7 with the named hero root in the skeleton test and check cadence across clip changes.

- 2026-12-25: the base hero's walk was good at #347, then three passes meant for every mode (#350, #366, #370) retuned the shared stride and its arms: long straight-legged lunges under arms that hardly moved, though every peak-angle check passed -> tune a match's gait behind `!calm`, leave `CITY_GAIT` alone, and compare film strips and joints with the last build Timothy liked, not with limits set for the new one (`src/bases/hero/walk.test.ts`).
- 2026-12-25: the base hero was posed twice a frame, and the second writer had no gait of its own past a walk: at speed the arms were half a pendulum and half a pump, on whatever roll the clips' arms had left -> one writer a limb (legs and trunk the library's, arms `src/bases/hero/walk.ts`), shoulder and elbow built afresh from a hinge, never turned on from a clip's (`src/bases/hero/walk.test.ts`).
- 2026-12-25: bots tuned for a crowd (every blow checks you, each attack on a timer of its own) stunned a lone player for a third to half of a Duel, and it read as "my moves do no damage" -> one on one the foe takes turns and the player's stun is short, never adds up and is followed by immunity (`src/game/duel-pace.ts`); measure stunned time and first hit over whole rounds.
- 2026-12-25: a round that only moved fighters back to their marks kept their speed, height, shots and the old camera -> put a fighter back with everything it carries (`putOnMark`, `clearRound`) and cut the camera there.
- 2026-12-26: Timothy has had the loading picture (`./art/loading-battle-realistic.jpg` in `index.html`) and Trial 2's walk, jog and sprint (`src/game/motion-gait.ts`, `motion-graph.ts`) put back after later passes replaced them (#393, #426, #428) -> settled: build beside them, never revert or retune them in passing (`src/game/load-plan.test.ts`, `tests/trial2-all-modes-locomotion.vitest.ts`).
- 2026-12-26: jog and sprint were given a quicker cadence to make unrealism less noticeable; planted feet held and every test passed, but Base's sprint fell from 3.35 m of ground a stride to 3.02 (#440) and 2.57 (#441) at the same 5.15 m/s and looked like running in place -> never hide unrealism with turnover; compare ground per stride and side-view strips with the last approved build (`b00c9e1d`), for tests bound to the new gait pass whatever it looks like (`AGENTS.md`, "Locomotion"; `src/features/astra-hero-motion-v7/amplitude.test.ts` prints the stride).
- 2026-12-26: `groundBoots` pulled a sprinting hero back to the floor while both boots were in flight. Keep penetration correction and check both skinned soles after grounding at each eighth of the stride, alongside the lead thigh and opposite wrist. Separate peaks can miss the pose (`tests/astra-ref-sprinter-airborne.vitest.ts`).
- 2026-12-27: A right angle at the elbow still let the rear elbow rise above its shoulder. Check both elbow heights through the full stride after clothing clearance, including the frame with a high knee and long trailing leg (`tests/astra-sprint-realism-v2.vitest.ts`).
- 2026-12-27: A 62° thigh cap and a second pelvis arc erased the sprint drive. Check both skinned boots, hip-height knee drive, rear extension and opposite hand together after all pose layers, then measure the planted ball in world space (`tests/astra-sprint-flight-knee.vitest.ts`).
- 2026-12-28: Raising the shared sprint speed changed which moves bots used and landed. Keep the live opponent and both simulated sides at `FIGHT.aiSprint` and check the player's faster stop against the bare pose (`bending-ai.test.ts`, `bending-fireair.test.ts`, `momentum.test.ts`).
- 2026-12-28: a base siege's clock stops as it is decided, but its soldiers are still drawn: `pace`, `swing` and `hitT` keep their last value, and whoever was walking walked on the spot behind the end card -> once `match.result` is there, draw nobody by those (`src/features/siege-ranks-at-ease/register.ts`).
- 2026-12-28: the step in to a blow carried both boots flat over the floor at 14 to 17 m/s, over a metre a blow, and no check saw it: they all measured a stride -> measure the slide of the boots in blows and shoves too, on the drawn bones and in the built game (`tests/strike-step-in.vitest.ts`).
- 2026-12-28: the hips' height in a sprint was tested by its rise and its top only, while where the flight's arc met the stand the whole body dropped 5-7 cm in one frame -> also look at the change from frame to frame, and the change of that (`measure` in `tests/sprint-smooth-bounce.vitest.ts`).

## Spending

- 2026-12-26: a double tap on a phone paid twice, for the button was ready again as soon as the first press had paid -> after a payment it takes no press for about 0.45 s (`TWICE` in `src/features/marketplace-stalls/sheet.ts` and `one-player-loop-rewards/page.ts`, `tests/base-loop-onboarding-polish.vitest.ts`).
- 2026-12-27: the Marketplace's screen was older than the rule above and still paid twice, whichever door it was opened by -> when a rule is made, look for every older screen it holds for (`src/features/ov67-marketplace-shop-ui/counter.ts`).

## Random numbers

- 2026-12-24: an extra draw from a shared random stream moves everything placed after it -> a new kind of thing gets a seeded stream of its own (`bloomRand` in `src/game/nature.ts`).

## Tests and tools
- 2026-12-27: Hundreds of serial Node launches exceeded the PR test budget. Split all three npm test phases across runners and compare command counts including duplicates.

- 2026-12-24: headless Chromium may not run `requestAnimationFrame` while a script waits, so a still clock proves nothing -> step the game with `__bastions.advanceSim(seconds)`.
- 2026-12-24: importing `vitest` anywhere in `src` brings in `@types/node`, whose `assert` narrows types and breaks the typecheck of the plain node tests -> Vitest files live in `tests/`, as `*.vitest.ts`.
- 2026-12-24: Vitest 4 crashes npm 10 on install ("reading 'edgesOut'"), and CI has npm 10 -> stay on Vitest 3.2 until that is gone.
- 2026-12-24: a test whose imports use constructor parameter properties fails under `--experimental-strip-types` -> run that one with `--experimental-transform-types`.
- 2026-12-24: two files in `src` that both `declare global { ... lab }` break the typecheck -> set `window.lab` with a cast.
- 2026-12-24: wrist clearance alone missed the fingers at the sash and high heels lifting the robe -> sample both hands and the bent legs over full strides after arm easing (`src/art/astra-3d/locomotion.test.ts`).
- 2026-12-25: Check the last writer in each mode. The starter yard uses its own courtyard-earth shader and BaseHero applies CityWalk after the motion graph, so tests of the default floor and graph alone miss both.
- 2026-12-25: features that wrap `Scene.prototype.onBeforeRender` and let go in another order than they came leave a dead hook, which then wraps itself (stack overflow, no city after a War Gate fight) -> never save your own hook as "what was there before", and test two visits in one page.
- 2026-12-25: `SiegeMatch.collide` makes about 4 KB of garbage a call, so using it for a whole army each tick fills memory -> keep flat rock numbers of your own (`src/features/large-attack-armies/army.ts`).
- Check both wrists against the pelvis and chest with player layers mounted. Opposite arm angles alone can pass while both hands stay out front.
- 2026-12-25: 2v2 and 3v3 fighters come from a hook and have none of the Duel's pace: they struck in the first half second and used a move every three seconds. A new way of making fighters needs the opening grace, the wind-up and the rest as well (`src/features/arena-combat-balance/`).
- 2026-12-25: `finishIntro` puts the camera where it goes without a foe to frame, and the framing then pulled it 2 m aside in 0.15 s -> look at the camera's place per frame across a change of phase, not only at the pictures.
- 2026-12-25: a phone that takes the walkable base's WebGL picture closed the base into the main menu -> `src/features/loop-qa-polish` opens it again. Never open the base in the very frame it closed: other features still have to tidy up their draw hooks.
- 2026-12-26: a light painted on the graphics card (`PMREMGenerator`) is not among what three.js brings back after `webglcontextrestored`: fighters stayed dark for good -> paint it again (`src/game/room-light.ts`, `src/features/loop-qa-polish/picture.ts`, `lab/live.cjs`).
- 2026-12-26: the game says `menu` while an online duel or a loading match is on, so "is it the main menu?" is no test for "may the page be loaded anew?" -> ask open dialogs and `loadInfo().launching` too, and drop what a reload guard turns down, for put off it is a slow loop (`src/live-update.ts`, `tests/sw-live-reload.vitest.ts`).
- 2026-12-25: a mode with no soldiers (`bots.cap` 0) divided by it, and every troop count of a duel was NaN -> check a divisor that comes from a mode's table.
- 2026-12-25: a feature's `*.test.ts` that no script runs fails unseen -> name it in `package.json` or in a `tests/*.vitest.ts`.
- Low-stick walking can freeze when inferred intent drops out before measured travel stops. Check world-space toe holds and arm travel below 0.5 m/s in both modes.
- 2026-12-26: a soft card turned to the camera that reaches under the ground is cut off by it in a straight line, where it is thickest (the low mist lay across every field and yard as a brighter band) -> fade it by its height over the ground, as `eb-plume` and `eb-mist` do, and look at a still camera for ten seconds.
- 2026-12-26: the walkable base opened in the same frame in which something else let go of it could not be built ("Maximum call stack size exceeded"): the features' listeners on `Scene.onBeforeRender` are untangled only in a frame outside -> leave one whole frame between closing a page over the city and opening the city (`stage5.ts` `home`).
- 2026-12-26: the lab hooks change what they look at: `combatInfo()` turns Combat Depth on, and the pips and Surge button it brings look like faults of the HUD -> read `snapshot()` in an audit, and start a mode afresh before judging its page.
- 2026-12-26: a rematch goes from `ended` straight to `play`, without a walk-up, and a raid's never leaves `city`: a line that waited for `intro` or another mode still named the last fight's relic on the next end card -> begin anew with each new match or raid object (`joinSieges`, `cityRaid()`), not with a phase.
- 2026-12-27: a team fight gives everybody two to three times a duellist's health, and `hurt.ts` `hitWeight` goes by the share lost: the hardest blows there weighed as light, and nothing that waits for a heavy one ever came -> weigh against `DUEL_ELEMENT[element].health` too (`claude-ref-arena-combat-feel` `isHeavy`).
- 2026-12-26: `surfaceAt` leaves about 300 bytes behind for each call, so nine calls a frame cost half of the 6,000 bytes a tick -> for what asks in every frame keep the grid's corners (`Ground` in `src/features/combat-trails-sparks/ground.ts`: the same height, nearly free).
- 2026-12-27: an effect mesh hidden until its first use is compiled behind the loading screen, but for a number of lights that is not yet the match's, so its program was made again at the first throw -> leave it visible and empty for the whole match (`instanceCount` 0, `drawRange` count -1: a program, but no draw; `src/features/daylight-cast-clarity/draw.ts` `stay`).
- 2026-12-28: soldiers had blown-out white and black patches that no texture or light explained: `clusterSimplify` turns triangles over where cloth folds (a quarter of those of a crowd soldier), and a two-sided material then lights them from behind -> after simplifying a shape, compare each triangle with its corners' normals, and look at a soldier from 3 m on the side the sun is on (`src/features/soldier-surface-repair`).
- 2026-12-29: a bump worked out with `dFdx` / `dFdy` of a height that jumps (a seam, a step) lights every second pixel along it: rows of glittering dots on every rock of a siege, worst on large ones from afar -> read slopes from a mipmapped normal map, and look at a shader at the size of the largest thing that wears it (`src/features/siege-field-boulders`).
- 2026-12-29: marks on the siege gate hung in the open gateway in every defense, for they were drawn on the box the rules keep for the gate (3 m deep, always shut), and the lab had no doors that move -> lay a mark on the mesh that is drawn, let it move with it, and look at a gate, bridge or door in both of its states (`tests/siege-gate-marks.vitest.ts`).
- 2026-12-29: a glow added to a shader as a plain colour (`uTeamRim.rgb * edge`) shines most on what is dark: black hair, lips and teeth turned teal, while the robe it was tuned on looked right -> multiply such light by what it falls on, and look at a face from 0.7 m in the most coloured land there is, Flame's (`src/features/hero-true-skin`).
