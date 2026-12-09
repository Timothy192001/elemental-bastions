# Bending moves: punches, dashes and element effects

How the element punch and the dash were built in Elemental Bastions (MASTER_PLAN 8.1), and what went wrong on the way. Use this recipe for every new bending move: a kick, a palm push, a slide, a jump-stomp.

## Contents

1. The recipe in order
2. Find the moment of impact
3. Pure rules first (`*-fx.ts` with tests)
4. Element looks on the fists
5. The hit burst
6. The dash (forward and back)
7. Remove old weapons from bought or free models
8. Test pictures
9. Getting hit (hit weight, stagger, damage graphics)
10. Mistakes we made (and the fix)

## 1. The recipe in order

1. Pick an animation clip that already exists (check the shared clip file before making anything). Mixamo-free: the Quaternius UAL pack has Kata_Punch, Punch_Cross, Melee_Hook, Kata_Palm, kicks and a flying loop.
2. Measure when the hand or foot lands with `scripts/clip_hits.py`. Cut the clip to end shortly after that (`CUTS` table: clip, start, end).
3. Write the numbers (timing, sizes, counts per quality tier, where the push comes from) in a pure module with a node test.
4. Draw the always-on look (the element around the fist) every sim tick, on game time.
5. Fire the burst on the combo's `connected` event, from the real fist bone position, pointed along elbow → fist.
6. Add the sound (reuse the swoosh but lower it: a punch is lower and duller than a sword).
7. Take pictures right after each hit lands, per element, and look at them.
8. Write the mistakes into `pitfalls.md` and this file.

## 2. Find the moment of impact

The hand is furthest from the hips at impact. `python3 scripts/clip_hits.py anims.glb Kata_Punch Punch_Cross` prints it per hand. Our values: Kata_Punch right hand 0.23 s, Punch_Cross 0.27 s, Melee_Hook 0.27 s, Kata_Palm 0.27-0.30 s. Forward in UAL clips is +Z.

The script only reads plain glb files. Character models squeezed with meshopt or quantized cannot be read in Python: load them in the browser (a hand-lab page with `window.lab`) and read bone positions there.

## 3. Pure rules first

`punch-fx.ts` holds no three.js, so it can be tested in node:

- `FIST`: how long the fist effect lasts after a punch (`hold` 0.55 s), grows (0.12 s) and fades (0.3 s); per element aura size; burst counts; finisher ×1.6; reach 2.4 m; share per quality tier (Low about half).
- `fistLevel(sinceLastPunch, fighting)`: 0..1 strength of the fist look.
- `coneDir`: random direction inside a cone along the punch.
- `burstFor(element, step, tier)`: how many particles each part of the burst gets.
- `DASH_FX` and `thrustDir(dashDirX, dashDirZ, back)`: where the push comes from. Forward dash: from behind the back. Back dash: from in front of the chest (the body keeps facing forward and is shoved backwards).
- `pushLevel(t)`: strong for the first 0.16 s of the dash, then fades.
- `dashLean(t, back)`: lean into a forward dash, rock back on a back dash.

## 4. Element looks on the fists

The always-on look while fighting, placed at the knuckles (hand bone + 0.33 × forearm) every tick:

- **Fire**: small flames and embers off both fists; flame particles rise, so start them a little behind the knuckles.
- **Water**: a wobbling water blob wraps the fist (the same water material as the water shots), plus drips that fall to the ground and a little spray on movement.
- **Earth**: a rock shell grows over each fist and forearm (the rock mesh scaled 1.4× along the forearm); grit falls off it; when the look fades it crumbles into chunks instead of shrinking away.
- **Air**: faint mist wisps spiral round the forearm (air should be mostly invisible: show it through what it moves).

Make the shell or blob face along elbow → fist so it follows the punch.

## 5. The hit burst

On `connected`, at the fist, along the punch:

- **Fire**: a cone of low-drag jet flame, a light flash, smoke afterwards.
- **Water**: spray and droplets in a cone, a splash where the reach ends.
- **Earth**: grit and rock chunks thrown forward, a puff of dust.
- **Air**: a screen ripple ring ("gust"), the grass pressed flat along the line, a dust kick.

The fourth hit (finisher) is 1.6× bigger. Keep the generic slash arc only for wide spinning finishers.

## 6. The dash

Rules (`move.ts`): 0.28 s, 5.6 m forward, 4.4 m back, cooldown 0.5 s, one dash per jump, no dash while dodging or flying, eased out (fast start). Use the exact distance per tick so a slow phone covers the same ground. A jump during the dash (after 0.14 s) keeps 60% of the dash speed and launches at once.

Facing: the body faces where the camera looks for the whole dash. A back dash goes backwards with the chest still forward. Hold that facing for 0.5 s after the dash too, or the "turn toward movement" rule spins the body round during the glide.

Animation: forward dash = a flying loop (arms back, leaning in); back dash = a short slice of a palm push sped up.

Element push, from the side opposite the movement (behind for forward, in front for back):

- **Fire**: flame jets from the hands and heels, a flash at the start.
- **Water**: spray from the hands, a wet streak along the path, mist.
- **Earth**: a small rock slab bursts from the ground behind the push and shoves; ground crack, skid dust; in the air, a kicked rock chunk.
- **Air**: a ripple at the push, grass pressed, a grass wave, leaves blown.

## 7. Remove old weapons from models

Free models often have weapons baked into the mesh (our captains had sheathed swords on the hips). Find them in the browser: list each mesh with its material name and size, hide one at a time, take a picture. Ours were the only mesh with an empty material name. Remove them at load (`dropSwords`) and hide any sword you attach yourself behind a flag (`KATANA = false`) instead of deleting the code.

## 8. Test pictures

- Freeze the sim, place the player and a foe, pin the camera to the side.
- Press attack, step the sim to just after each hit's impact, take a picture. Four hits × four elements.
- Dash forward and back per element; log the distance moved and whether the facing stayed (`punchInfo()` hook: step, fist, dashT, dashBack, x, z, yaw, particles).

## 9. Getting hit (hit weight, stagger, damage graphics)

Built in MASTER_PLAN 8.4 (`hurt.ts`, `hurt-overlay.ts`), from how other games do it:

- **Hit weight picks the reaction** (Souls games): weight = the share of max health the hit took, or its shove, plus a bonus for a combo finisher. Light → the existing flinch. Heavy → a **stagger**: a short sharp flinch clip, then the fighter stands stopped (no move, attack, block, dash) for 0.8-1.05 s. Heaviest → knockdown (6.6). After a stagger, 1.6 s with no new stagger, so nobody is stun-locked.
- **Measure before you pick the line.** A first guess (12% of health = heavy) made almost every ordinary punch a stagger, because punches take 10-16%. Log real fights (`hurtInfo().hits`: weight, damage, max health, knock, finisher) and set the line between ordinary hits and finishers (here 12-22%, finisher +0.6).
- **Player damage graphics** (all page layers, almost free on phones): a red edge flash sized to the hit; a red arc on the screen side the hit came from (shooters); the health bar keeps the lost chunk for ~0.5 s then drains it (fighting games) and shakes on a big hit; low health (<35%) gets a heartbeat edge that speeds up, the world loses colour (grade saturation), and a red bar.
- A heavy hit also gets its own sound (chest thump + knocked-out gasp + faint ear ring) and more camera shake. Hit-stop stays short (it is a visual freeze; the stagger is the gameplay stop).

## 10. Mistakes we made (and the fix)

- **No fist effect in the test pictures**: the fist look ran on the render frame's time, which is 0 while the test freezes the sim. → Step every effect that belongs to a move in the sim (game time), never in the render loop.
- **Back dash turned the body round after it ended**: the "face where you move" rule kicked in during the glide. → Hold the facing for 0.5 s after the dash.
- **Dash-jump lost its speed**: the 0.08 s jump crouch braked to zero. → A jump out of a dash skips the crouch and carries 60% of the dash speed.
- **Captains still carried swords on their hips after the sword was removed from the hand**: the sheaths were part of the model. → Find by material in the browser and remove at load.
- **Duplicate field name** (`arms` already existed for arm pumping) → search the class for the name before adding a field.
- **A clip's name is not what it shows**: "Hit_Knockback" turned out to be a full fall onto the back, not a stumble. → Look at every new clip in the close-up viewer (`lab.step` with the state, `lab.render`) before using it; we used `Hit_Head` (a head-snap flinch) for the stagger.
- **An older reaction took over mid-stagger**: the old "hurt" branch played the falling clip for anything stunned once the new clip ended. → Pass a `staggered` flag to the animator and keep the old branch off while it is set; an action name that clears when the clip ends is not a reliable flag.
- **The stagger line was set by guessing** and caught ordinary punches. → Log real fights first.
- **Removing a whole feature (building, summoning, ore) left dead code** that `noUnusedLocals` caught: imports, fields, HUD rows, CSS, tutorial text, README, end-screen stats and test scripts that read the old buttons. → grep every name of the feature across `src`, `index.html`, CSS, `tools/shots` and docs.

## More moves on one button (learned in 8.5)

- Players asked for more element attacks without more buttons: put them on the Swap cycle (Art → signature → technique 1 → technique 2) on one shared Energy bar, and show the move's name on the button and the HUD row.
- Give each move its own short karate clip whose strike time equals the move's wind-up (`lead`), so the move goes off as the blow lands and the clip plays at its own speed.
- Fast shots (30+ m/s) move more than a body width a frame: test hits along the step (segment against circle), not at the end point.
- Keep the move code outside the 7000-line game file: a runner class with a tiny host interface (units, foe test, hit, structures, launch, shake) for the game to fill in.
- Additive flame shaders on big meshes plus bloom turn into a white sun: show only the hotter noise streaks, keep the colour under ~1, and drop filled discs.
