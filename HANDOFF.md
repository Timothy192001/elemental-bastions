# Handoff — Elemental Bastions, 5 December 2026 (America/New_York)

This repo is a clean baseline of the source that is live on Netlify, plus the next AI-team answers (not yet merged) under `ai-team/`. It is for Claude Code on Timothy’s Mac. Jarvis will deploy when Timothy says a batch is ready.

## Current live state

- Site: https://elemental-bastions.netlify.app
- Deploy id: `6b14aa03ac66345e93c22856` (build `6b14aa03ac66345e93c22854`)
- Assets: `assets/index-D_494nLj.js` (747.32 kB, gzip 204.78 kB), `assets/index-BIfSuSv5.css` (13.93 kB)
- What is in that build: the four-bastion skirmish, Claude terrain, ChatGPT end screen + tutorial + settings + stats/achievements, Gemini FX + music + perf governor + feel (shake / hit-stop / vibration) + combat text, Claude bot brain, and the round radar. `sim.ts` has stayed pure.
- History of those merges, including fixes, is in `ai-team/merge-notes.md`.

The game today is still “break the three rival cores.” The work from here is to grow it toward a Battlefront (2004)-style single-player game **on one map**.

## Progress log (newest first)

- **2026-12-06 — Tim's fixes: black boxes at start, idle torso spin; much more muscular Fire Samurai, thicker neck, neck guard.**
  - **Black boxes at the start (fly-over)**: a NaN ("not a number") pixel in the scene, which bloom smeared into big black rectangles. Found by rendering each frame to a float target and hiding objects in halves: the Poly Haven rock `rock_09` had zero-length normals (and both rocks hundreds of zero-area triangles left by `rock_lod.py`). New `tools/rigging/rock_fix.py` cleaned both GLBs; `rock_lod.py` now drops those itself. The Fire model also had 180 zero normals from rounds 1-4 (pinched points); `compact.py` (last build step) now rebuilds any zero normal from its neighbours. Checked: 51 fly-over frames scanned, 0 bad; screenshots clean.
  - **Torso spinning while standing**: three.js only rewrites a bone when its animated value changes. The standing stance holds the spine still, so the look-toward-camera turn (`applyLook`, premultiplied each frame) piled up and the torso spun whenever the camera was ~50-90 degrees off his front. `captain.ts` now restores the hand-turned bones (look bones and leg-IK bones) to the animated pose before each `mixer.update`. Checked: spine angle steady at every camera angle.
  - **Build (`tools/rigging/physique.py`, after legs.py)**: every body and armour vertex pushed out from its bone (blended by skin weights): big deltoids / biceps / forearms, deep chest, broad back, tighter waist, big thighs / calves; wrists, hands, ankles, boots barely change; less growth on the inner side (arm to torso, thigh to thigh). Neck ~30% thicker. Skeleton, weights, animations, hands, weapons untouched.
  - **Neck guard (eri)**: crimson lacquer collar (gold rolled rim, fabric lining) standing up around the back and sides of the neck to just under the nape hairline, open at the throat; sized from the new neck and shoulders; lower part on spine_03, upper part 75% neck_01 so it follows the head.
  - Test hook: `__bastions.debug()` returns scene / renderer / camera / post for console debugging.
  - Fire.glb 6.9 -> 7.1 MB, +~2k triangles. tsc clean, tests green. Not checked: phone frame rate.

- **2026-12-06 — Fire Samurai Round 5: head, face and hair** (awaiting Tim's approval).
  - New `tools/rigging/face.py`, run right after `head.py` in `build_fire.sh`; `head.py` is now called with `Hair_Buzzed`, which becomes the scalp layer under the new hair. Only the head parts change: body, armour, weapons, skeleton and weights are untouched. The face has no facial rig (the free UBC head never had one), so there is nothing to preserve or break there.
  - **Expression and structure**: small smooth reshapes of the UBC face: inner brows lowered and drawn together, upper lids lowered (a focused squint), lower lids raised a touch, fuller cheekbones, wider jaw angle, chin slightly forward, slight left/right asymmetry. Brows move with the face.
  - **Skin**: pores added to the face normal map, varied roughness, red-tinted sheen (looks like light under the skin), vertex-colour variation (warmer cheeks, nose and ears; faint stubble shadow on jaw, chin and upper lip; lips left clear).
  - **Hair**: black. About 400 alpha-cut strand cards (painted strand texture, MASK cutoff 0.35, soft roots) from a smoothed real hairline swept back over the skull to a topknot, a short tail, a crimson cord at the tie (uses `fire_torso_cloth`), and thin wisps at each temple. Scalp layer border tucked under the skin so the hairline is smooth. Everything on the Head bone.
  - `captain.ts`: the hit-flash material is the part with the most vertices; the hair now has more vertices than the armour, so parts named `*hair*` are skipped for that choice.
  - Fixed while testing: strand texture alpha was saved 0..1 (cards invisible); zig-zag hairline from the coarse UBC border; volume cards starting on the forehead; temple strands that looked like flat bars.
  - Cost: hair ~7.6k triangles, +1 draw call (18 per Fire captain / soldier); Fire.glb 6.5 -> 6.9 MB.
  - Checked in the browser (close-up front and side via a canvas crop at 2400x1800): clean hairline, topknot and cord visible, no console errors; walking and attacking still work. Not checked: phone frame rate.
  - Limits: the base face is the CC0 UBC face reshaped, not a new sculpt; hair is cards, not individual strands (normal for real-time games).

- **2026-12-06 — Fixes Tim reported: torso spinning, black flashing, graphics looking worse.**
  - **Torso spinning**: the head / upper-body look (`captain.ts applyLook`) aims at the camera direction; running toward the camera puts that at +-180 degrees, where its sign flipped every frame and the torso whipped left and right. The look now fades out from ~60 to ~100 degrees off the body's front.
  - **Black flashes**: every auto-quality change rebuilt the post-effects pipeline (new render targets) and recompiled all materials. `post.ts` now keeps one pipeline per tier and only switches between them.
  - **Graphics looking worse**: auto quality dropped high -> medium -> low within seconds (low = no shadows, no effects, pixel ratio 1). `perf.ts`: drop only below 42 fps for 4 s (was 50 for 3 s), medium -> low only below 28 fps, rise above 55; never lower quality while the tab is hidden (background tabs are throttled; the built-in browser pane reads ~35 fps whenever it is hidden).
  - **Cheaper Fire characters**: new `tools/rigging/merge.py` (+ `compact.py`) as the last steps of `build_fire.sh` merges same-looking parts (all gold, all leather, the fabric, arm + leg lacquer): 25 -> 16 draw calls per Fire captain / soldier; Fire.glb 6.5 -> 6.1 MB.
  - Checked: running toward the camera no longer twists the torso; no console errors; tsc clean, tests green. Not measurable here: real frame rate (pane hidden / throttled). Tim should check in his own browser and on his phone.
  - Not done: N8AO (better ambient occlusion) needs the pmndrs `postprocessing` package; blocked until package installs work (new chat with installs allowed).

- **2026-12-06 — Fire Samurai Round 4: legs and feet** (Round 3 approved by Tim moving on).
  - `tools/rigging/legs.py` runs last in `build_fire.sh` (hands -> arms -> torso -> head -> legs, from `base/Fire.base.glb`). It removes the old legs and boots, and now ALSO every other leftover of the old sculpt except the two swords: earlier rounds each removed triangles lying wholly in their own area, so 754 "seam" triangles spanning two areas (hip-thigh, shoulder-arm, wrist) had survived and smeared in big poses. The old body primitive now holds only the swords (1,178 triangles).
  - New skinned parts on the same skeleton: **fabric** legs (pelvis -> thigh -> calf -> foot weights blended at hip, knee and ankle; quads, vastus medialis, hamstrings, flat IT band, kneecap and hollow behind the knee, two-headed calf, flat shin, slim ankle); **lacquer** four-row thigh plates (top row engraved), domed knee guards (50/50 thigh / calf) with an engraved flame and gold rim, lames above and below, three shin splints, instep plates; **gold** edges and rims; **leather** charcoal shin straps, boot shaft (calf -> foot blend so the ankle flexes), boot foot and instep strap; **sole** a thick flat sole on the ground at rest, front part on the ball bone so the toe bends. Reuses the arm textures already in the file (no extra texture bytes).
  - Fixed after the first renders: boots were ~33 cm long (heel and toe overshot); now ~27 cm.
  - Cost: legs ~11k triangles; Fire.glb 6.0 -> 6.5 MB.
  - Checked: `arms_test.py ... legs` (front / side / back) in Walk_Loop, Jog_Fwd_Loop, Sprint_Loop, Jump_Start, Kata_Horse_Loop (crouch), Jump_Land (landing), Sword_Dash, Kata_FrontKick: no tearing or smears, feet flat at rest. Browser: Fire captain / soldiers walk and run, no errors. tsc clean, tests green.
  - Limits: no crouch clip exists (horse stance used); the Round 3 waist guards still stretch a little in high kicks; procedural, not sculpted.
  - **The Fire Samurai is now fully rebuilt** (hands, arms, torso, head, legs) on the original skeleton; only the swords are from the old sculpt. The other three elements still use their original sculpts.

- **2026-12-06 — Fire Samurai Round 3 (part 2): helmet off, face and hair.** Source: Quaternius "Universal Base Characters" Standard (CC0), unzipped by Tim at `~/Downloads/Universal Base Characters[Standard]` (not copied into the repo; `build_fire.sh` reads it via `$UBC`). Same bone names as our skeleton.
  - `tools/rigging/head.py` (after `torso.py`): removes the old helmet, mask, horns and crest (Head / neck-weighted triangles, plus anything left above y 1.50) and carries the Superhero male's head + neck (vertices >45% on Head / neck_01), eyes and eyebrows, and `Hair_Long` from their bind pose onto ours bone by bone (our bind x their inverse bind), keeping their weights (joints remapped by name). Face texture cropped to the head's UV area (1024), roughness and normal kept; hair tinted dark brown (`HAIR_TINT`; the pack's hair textures are grey because its paid version tints them in a shader). The Round 1 hand skin is set to the face's median tone so hands and face match. Tim chose Long hair, dark brown (other options rendered: Buns, Simple parted, Buzzed, Long + beard).
  - Cost: face 2.9k + brows 1k + eyes 0.8k + hair 3.3k triangles; Fire.glb 5.4 -> 6.0 MB. Credits added to `public/models/rigged/UAL-License.txt`.
  - Checked: head close-ups in Kata_Kamae_Loop / Walk_Loop / Sprint_Loop (front, side, back): head follows neck and head bones, no gaps above the collar; in game the face and hair read clearly on captains and soldiers, no errors. tsc clean, tests green.
  - Limits: the face is the pack's stylised-realistic base face (no facial animation); hair is a solid mesh (no strand physics); long hair can pass through the shoulder plates in big arm raises.

- **2026-12-06 — Fire Samurai Round 3 (part 1): torso, back and waist** (Round 2 approved by Tim moving on). Part 2, removing the helmet for a face and hair, is waiting on Tim downloading Quaternius "Universal Base Characters" (CC0, same skeleton family; free Standard zip from itch.io) into Downloads: the helmet, mask and horns are one hollow Head-weighted shell with no head underneath, and a code-built face would be a mannequin.
  - `tools/rigging/torso.py` runs after `arms.py` (`build_fire.sh` = hands -> arms -> torso from `base/Fire.base.glb`). `torso_select.py` picks what to replace: old cuirass (spine / clavicle), belt and front skirt (pelvis) and hip panels (thigh-weighted points above mid-thigh more than 10.5 cm out from the thigh bone); the two sheathed swords are pelvis-weighted too, so they are found by RANSAC as two straight lines through the far-out pelvis points and kept. 5,653 body triangles replaced.
  - New parts, shaped from the old cuirass's measured radius by height and angle so they sit where it was: **nio-do breastplate** (lacquer shaped as a muscular torso: pectorals, under-pec line, sternum, three rows of abdominals, ribs on the flanks; flame border engraving; neckline dip and armhole cut-outs), raised gold **Fire Clan medallion** (engraved flame in a double ring), gold rivets and top edges; **back plate** with shoulder-blade and spinal forms and a large engraved flame insignia; three **lower back lames** and two all-round **waist lames** with worn gold edges; **shoulder straps** (watagami) with gold rivets and rims; leather **side ties**; padded charcoal **collar**; crimson **belt** with a gold plaque; six **waist guards** (four lames each, laced, gold edges, flaring; lower rows partly follow the thighs, max 35%); pleated crimson **cloth panels** front and back (max 15% per thigh). Skin weights by height across pelvis / spine_01 / 02 / 03 (+ clavicle near the shoulders), so torso bending and twisting are unchanged.
  - Removed after testing: a charcoal under-layer inside the hips (tore between the legs in splits).
  - Cost: +~14.8k triangles; Fire.glb 4.4 -> 5.4 MB. New test hook `__bastions.camClose(dist, pitch)` for close-up screenshots.
  - Checked: `arms_test.py ... torso` (front / side / back) in Kata_Kamae_Loop, Walk_Loop, Sprint_Loop, NinjaJump_Start, Sword_Regular_A, Sword_Heavy_Combo, Kata_SpinKick (twist), Sword_Block; browser close-ups show the lacquer, gold and layering, no errors. tsc clean, tests green.
  - Limits: procedural; waist guards and cloth panels stretch somewhat in wide leg poses (they follow pelvis + thighs; no cloth simulation); the old leg / hakama spikes in extreme poses are pre-existing (legs round).

- **2026-12-06 — Fire Samurai Round 2: arms and shoulders** (Round 1 approved by Tim moving on).
  - `tools/rigging/arms.py` runs on Round 1's output; `tools/rigging/build_fire.sh` rebuilds `Fire.glb` from `base/Fire.base.glb` through both rounds. Removed 2,802 old sleeve / shoulder-guard triangles (all vertices mainly upper-arm / forearm bones); the torso, including the clavicle-weighted yoke, is untouched.
  - New skinned parts on the same skeleton: **fabric** (one continuous charcoal sleeve from inside the shoulder to under the Round 1 wrist guard, cross-section shaped by deltoid cap, biceps, triceps, crook and point of the elbow, forearm extensor / flexor mass; clavicle -> upper arm -> forearm weights blended at shoulder and elbow; woven normal map); **lacquer** (four flaring sode lames + a cap plate, clavicle 0.35 to 0.5 / upper arm on the top plates; domed elbow guard 50/50 upper / forearm with lames above and below; three forearm splints; a 1024 atlas: worn red lacquer with fine scratches and chipped edges showing black undercoat, an engraved gold flame tile and a small-flames tile, clearcoat 0.65); **gold** (worn texture with grime and varying roughness: lame edges, cap rim, splint edges, bracer borders, elbow rim, and an agemaki cord knot on the RIGHT sode only); **leather** (sode lacing, two bracer straps). Asymmetry: left cap plate engraved flame, right cap plate plain with the knot.
  - Cost: arms add ~7.6k triangles (body now 14.8k); file 3.6 -> 4.4 MB.
  - Checked: `tools/rigging/arms_test.py` (both arms, front + side) in the game's own frames: Idle_Loop (hanging), Kata_Palm (extended), Sword_Block, Kata_Punch, Sword_Regular_A, Sword_Heavy_Combo, Kata_Horse_Loop, Kata_Fly_Jet_Loop: no tearing, plates stay on their bones. Browser: Fire captain / soldiers load and swing, no errors. tsc clean, tests green.
  - Limits: procedural, not sculpted; muscle shape reads only as the silhouette of a tight sleeve (the design covers the arms); the test renderer shows base colours only (gloss, clearcoat and metal show in game); top sode plates bend slightly with big arm raises (blended weights); the skirt spikes seen in extreme leg poses are pre-existing (not arms).

- **2026-12-06 — Fire Samurai character upgrade, Round 1: hands** (Tim's "master character" rounds; one component per round, wait for his approval before the next). Tim chose bare fingers with nails plus a gauntlet.
  - `tools/rigging/hands.py` rebuilds `public/models/rigged/Fire.glb` from the untouched original `tools/rigging/base/Fire.base.glb` (re-runnable): removes the old sculpted mitts (1,507 body triangles whose vertices all belonged mainly to hand / finger bones) and adds five skinned primitives on the SAME skin: skin (fingers as tubes along the finger bones, weights blended across each joint, knuckle bumps, pads, flatter backs, palm block with thenar / hypothenar pads, crease and palm lines as vertex colour), nails (rigid to the distal bones, paler lunula), lacquer (back-of-hand tekko with an engraved gold flame emblem texture + clearcoat, articulated plates on proximal and middle phalanges and the thumb, wrist guard reaching up into the sleeve), gold (plate rims, finger-plate edges, wrist bands) and charcoal leather (under-glove, palm strap, ties at the finger roots). Skeleton, bone names, hierarchy, animations, the katana attachment and combat are unchanged.
  - The skeleton's thumb is splayed ~8 cm in front of the palm; the thumb's flesh is swung in toward the palm relative to its bones (bones untouched), so it lies along the hand in idle / grip.
  - Cost: hands add ~12.6k triangles (skin 8.1k) to the Fire model (body 17.6k), file 3.0 -> 3.6 MB. Fire soldiers use the same file.
  - `captain.ts`: models can now have extra skinned parts; the largest one is the body that hit-flashes.
  - Checked: `tools/rigging/hands_test.py` renders both hands on the real skeleton in relaxed, fist, pointing, the Sword_Idle grip and a Sword_Regular_A frame (back of hand and thumb side): no gaps, no tearing at joints, plates stay on their segments. In the browser the Fire captain loads and swings with no errors; at play distance the hands are a few pixels tall. tsc clean, tests green.
  - Honest limits: built procedurally (code), not sculpted, so fingers read as clean stylised forms rather than a sculpted hand; the fist / point poses are test poses (the game has no fist / point clips); the hit flash does not tint the hands.

- **2026-12-06 — Scanned rocks, sky lighting, stone walls.**
  - **Rocks**: Poly Haven `rock_07` (ridge boulders) and `rock_09` (field stones), CC0, simplified from ~12 to 15k to ~1,080 triangles each by the new `tools/rigging/rock_lod.py` (vertex clustering that keeps texture islands apart but welds positions so no seam cracks; smooth normals; 512 px colour + normal, 256 px AO/rough; one GLB of ~160 KB each in `public/models/nature/`). `useScannedRock` (`nature.ts`) swaps them into the existing instanced meshes once loaded (faceted stand-ins until then); metalness forced to 0, AO at 0.6.
  - **Sky lighting**: the sky shader now outputs linear colour with three's tone-mapping / colour-space includes, so it looks the same with and without the post pass (before, the post pass washed it out). `buildSkyEnvironment` renders a copy of the sky (darkened below the horizon) into a PMREM environment map: `scene.environment`, intensity 0.75; hemisphere light 0.95 -> 0.5, ambient 0.22 -> 0.06 (`ENV_LIGHT`). Armour, the katana and water now reflect the sky.
  - **Stone walls**: Poly Haven `japanese_stone_wall` (CC0) colour + normal on built walls and tower bases, tinted 45% toward the element's dark armour colour (`stoneMaterial` in `world.ts`). Ready for the fortress step.
  - Downloads came in the same way as the ground textures (temporary localhost-only dev middleware, removed straight after; `vite.config.ts` unchanged in git). Raw downloads kept in `tools/assets-raw/` (git-ignored).
  - Checked: tsc clean, tests green, browser: built wall shows the masonry, ridge rocks render, no console errors. Not checked: phone frame rate and load time (+~0.9 MB), how the lighting change looks across all four bases.

- **2026-12-06 — Photo-scanned ground.** Poly Haven (CC0) 1K textures in `public/textures/` (2 MB, re-saved smaller; see `LICENSE.txt`): `sparse_grass`, `forest_ground_04` (dirt), `rock_face` (slopes), each colour + normal map. `detailGround` (`nature.ts`) loads them over the procedural stand-ins, keeps the painted map's big colours, blends by slope and a separate patch-noise texture, and applies the normal maps (laid flat on x/z, tilted onto the terrain normal) so the light picks up real bumps. Tuning in `PHOTO`.
  - How they got here: the shell and the built-in browser can't save downloads, Chrome wasn't connected, so a temporary dev-only Vite middleware (localhost-only, fixed file names) let the dev page POST the files into `public/textures`; `vite.config.ts` was restored to the original afterwards (unchanged in git).
  - Checked: tsc clean, tests green, browser: all six load (200), grass and soil detail visible in the field, no new errors. Not checked: phone load time (+2 MB) and frame rate.
  - Ideas next: realistic rock / boulder models (Poly Haven has CC0 scanned rocks) to replace the faceted ones, a Japanese stone-wall texture (`japanese_stone_wall`, CC0) for the fortress step, an HDRI or a sky-made environment map so armour reflects the sky.

- **2026-12-06 — Modern image pipeline** (`src/game/post.ts`, three.js's own example passes, MIT, nothing installed). Follows the quality tier through the perf governor's `onTier`: **high** = 4x MSAA in a half-float composer + GTAO contact shadows (grass, particles and other alpha-cut / transparent things hidden from the AO pass so they don't cast blocky shadows) + bloom + grade; **medium** = bloom + SMAA + grade; **low** = plain render. Bloom only catches really bright things (threshold 0.82): fire jets, glows. Grade (after tone mapping): saturation 1.1, contrast 1.06, warm tint, vignette. All numbers in `POST`.
  - Checked: tsc clean, tests green, browser on Tim's Mac on all three tiers, no errors. The built-in browser pane ran ~34 to 35 fps on low, medium and high alike, so the post effects aren't the limit there (the pane itself is); **phone cost not measured**.
  - Research notes for later (Tim asked for free code / assets): the free "Standard" Quaternius UAL zips in Tim's Downloads have no 8-direction or start / stop / turn clips (those are in the paid Source version). Unreal's free Game Animation Sample (500+ clips) is licensed for Unreal Engine projects only, so not usable here. Mixamo needs an Adobe account (out). Candidates: CMU motion capture (2,000+ clips, incl. martial arts; RancidMilk's free FBX conversion on itch.io), which needs a download from Tim and retargeting with the `tools/rigging` scripts. `postprocessing` (Zlib) + `n8ao` would be a step up from three's passes once npm installs work (new chat with installs allowed).

- **2026-12-06 — Human-like motion pass** (Tim: "look like a real human doing real moves, not robotic").
  - **Momentum** (`move.ts`): ground speed builds over ~0.25 s (`groundAccel` 30) and stops / cuts quicker (`groundDecel` 44), as one vector (no diagonal snapping). Was 70 both ways (full speed in 0.08 s). Bots use the same curve.
  - **Facing** (`game.ts` `turnToward`): you face where you run, turning with an eased finish (no more sliding the forward run sideways, since there are no strafe clips). You face the camera only while fighting: combo, charging, blocking, stagger, and 0.45 s after a bend. Bots face where they run until near the target, then square up to it.
  - **Charging is rooted**: 20% speed on the ground (horse stance), 60% in the air.
  - **One stride clock** (`captain.ts`): walk / jog / sprint share one phase (offsets measured from the clips: sprint's left-foot-forward is at 0.875), and the clock runs at speed / blended clip speed, so blends never scissor the legs and the feet don't skate.
  - **Head and upper body look** where the camera looks (spine_02 / spine_03 / neck / head, up to ~70°, eased, less during actions, off in dodges / flight / casts). Player only.
  - **Feet on slopes**: hips drop for the downhill foot, two-bone IK lifts the uphill foot onto the terrain, feet kept flat. Player only, grounded only, blended in and out.
  - **Kata follow-through** (`kata.py` `lag`): hips and legs lead, chest, arms and head trail by 15 to 60 ms, so strikes start from the ground up and the hands whip through. `KATA_HIT` moved later to match (punch 0.23, palm 0.27, stomp-punch 0.55).
  - Checked: tsc clean, `npm test` green, browser: sideways run turns the body in ~0.3 s, a strike snaps to the aim then turns back, no console errors. **Not checked closely:** foot IK on steep slopes (look for knee pops or feet hovering), bots' look in big fights, phone frame rate.
  - **Next ideas:** start / stop / turn-in-place clips (none in the pack; procedural lean-in for starts and a plant-and-pivot for 180s), weight shift in idle, hand IK on the katana, foot IK for nearby bots.

- **2026-12-05 (late night) — Avatar-style bend-flight and karate bending.** Tim asked for Avatar-like bending, "almost flying", very smooth and karate focused.
  - **Bend-flight** (`move.ts` `FLIGHT`, tests in `move.test.ts`): hold Jump in the air (0.2 s), or press it with the double jump spent, to fly while the Flight meter lasts; let go, run dry, dodge or land to drop. Meter refills on the ground (~2 s). One vertical rule for all four (`vy` toward `min(climb, max(sink, (ceiling - y) * 3))`): **Fire** jets (climbs to ~7 m, fast, 2.2 s), **Air** glide (updraft then slow sink, fastest, 5 s), **Water** spout (hovers ~4.5 m, 3.2 s), **Earth** stone pillar launch then surfs a rock slab ~1.1 m up (3 s). An air slam dives out of flight; a parry stagger knocks you out. Player only; bots do not fly yet.
  - **Karate kata** (`tools/rigging/kata.py`): a small posing tool (aim bones, two-bone leg IK with planted flat feet) bakes 13 clips into `captain_anims.glb` (+0.6 MB): fighting stance idle (Kamae, replaces Idle_Loop), horse-stance charge, air charge, reverse punch, double palm strike, front kick, spinning kick, flying kick, stomp-and-punch, and four flight poses. `kata.py ... render` draws any frame on the real model for checking (`tools/rigging/kata_*.png`, git-ignored).
  - **Bending is karate now** (`KATA` in `game.ts`): Fire punch / front kick / spinning kick / flying kick; Water palm / punch / spinning kick / flying kick; Earth stomp-punch / front kick / palm shove (wall) / flying kick; Air palm / front kick / spinning kick / flying kick. The animator speeds each kata so the strike lands as the bend fires. The katana is drawn for sword moves and blocking and sheathed 2.5 s after (bending is bare-handed).
  - **Smoothness**: actions cross-fade (0.16 s) instead of dipping through the base pose; the body banks into turns (hard in flight, slight on foot); the camera follows flight height fully above 1.5 m.
  - **Look**: Fire flame cones from hands and feet plus embers; Air wind wake off the hands; Water a spinning column from ground to feet with spray; Earth a rock slab, dust wake and a launch pillar. HUD has a Flight bar under the Art bar.
  - Checked: `npx tsc --noEmit` clean, `npm test` green, and in the browser on Tim's Mac dev server: all four flights, earth charge + stomp-punch rock throw, no console errors. **Not checked:** `npm run build` (the Mac-only bundler; run Check and Run), phone frame rate, the other kata in live play, phone controls (holding the Jump button flies; not tried on a touch screen).
  - **Next ideas:** bots that fly; air-to-air bending; kata timing polish once Tim has played it; fist shapes (fingers are still open); flight meter tied to the quality tiers if particles cost frames on phones.

- **2026-12-05 (night) — Graphics: realistic ground, trees and vegetation; taller hills.**
  - Hills roughly doubled (`TERRAIN.hills` amps 6.5 / 1.9 / 0.4 at 96 / 34 / 11 m): the field now spans about -7 m to +12 m. Terrain tests still pass (open ground walkable, bases flat).
  - `src/game/nature.ts`: `detailGround` patches the ground material: three procedural tileable textures (grass, dirt, rock) sampled at two scales by world position, rock on slopes, dirt in large worn patches, tinted by the painted map so the base colours, lava and ice still show. `buildNature`: Japanese black pines (layered needle clouds) and autumn maples (red / orange / gold crowns) in groves and dense on the rim hills, wind-swept golden-green grass drifts (crossed blade cards with a wind shader), bushes and rocks. All instanced (about 6 draw calls); trunks are colliders inside the field. Desktop: 320 pines, 210 maples, 11k grass clumps; phones get roughly a third to a half of that.
  - Checked: tsc clean, `npm test` green, browser: ground texture, grass, rocks, bushes and tree groves visible; 53 fps on Tim's Mac with everything on (was 60). Not checked: phone frame rate (the perf governor will drop pixel ratio and shadows if needed; grass and tree counts are not yet tied to the quality setting).
  - **Next:** tie plant counts to the Low / Medium / High setting; golden-hour lighting, mist and colour grading; then fortresses and towers (steps 2 and 3).

- **2026-12-05 (night) — Map step 1 of 4: uneven terrain and a map twice the size.** Tim's choices: map ~2x, rolling hills + rocky ridges, element towers + archer towers + gate cannons / ballista, fortresses with walls, gates and 4 towers.
  - `src/game/terrain.ts` + `terrain.test.ts`: `heightAt(x, z)` = three layers of smooth noise (up to ~5 m of hills), six rocky ridges (5.5 to 7 m, with colliders) on the flanks between bases, every base on a flat plateau at 2.6 m (radius 36 m, 20 m ramp), the Water lagoon flat at plateau height, lava / ice pools flat, and a 9 m rim climbing past the field edge. Tests check flat bases / spawns / pools, real height range, walkable open ground (< 2% steep samples), ridges standing out and staying off the bases.
  - Map doubled: `WORLD_HALF` 180, `FIELD_LIMIT` 156, `BASE_DIST` 104 (were 90 / 78 / 52); hazards and lagoon moved and scaled. Camera far plane 700, fog 60 to 260, radar range 70.
  - Ground mesh: 180x180 segments displaced by `heightAt`. Everything `buildWorld` placed at y = 0 is lifted onto the terrain afterwards (instanced props per instance). Ridge boulders are instanced along each crest. The old flat boundary ring was removed.
  - Game: fighters render at `heightAt + mv.y` (move.ts still treats ground as 0, so jumps work the same on slopes); structures, ghosts, pulses, popups, hit effects, the slash trail, tower shots (and their aim), bending shots (`stepShot` now takes a ground function; boulders roll over hills; meteors land on the slope), the charge orb, the sun target and the camera (kept above the hills) all use terrain height. `fx.ts`: ground-level effects (cast, core hit / shatter) add terrain height.
  - Checked: real tsc clean, `npm test` green (11 files), browser: hills and ridges visible, captain and bots walk over them, no errors.
  - **Next (agreed plan):** step 2 bigger fortress bases (stone-foundation compound with walls, gates, core in a keep, sized for the new plateau); step 3 towers: element towers (fire lobs fireballs, water jets, earth hurls rocks, air blasts back), archer towers, gate ballista; step 4 graphics pass (grass, golden-hour light, mist, trees, better ground texture: the ground canvas is still 1024 px for a 360 m map, so it looks soft up close).

- **2026-12-05 (night) — Everyone on the new bodies; element bending.**
  - All soldiers now wear their element's rigged, motion-captured samurai (0.94 scale); animation updates at full rate near the camera, 30 Hz mid-range and 12 Hz far. Bot sword swings play their element's first cut. 60 fps on Tim's Mac (high tier).
  - **Bending** (Tim's design): tap Strike = sword combo as before (taps now; a tap is buffered 0.3 s so early taps still chain); **hold Strike to charge** (0.6x to 1.6x power over 1 s, a glowing orb in the hand, 40% move speed slow), **let go to bend**. Direction held on release picks the move; in the air gives the air move. Moves per element are in `BENDS` (`src/game/bend.ts`): Fire fireball / fan of 3 / ring of flame / meteor; Water blast / piercing jet / tidal wave / ice spear; Earth rock torn from the ground and thrown / rolling boulder / stone wall (reuses `castBulwark`) / rock drop; Air blast / wind blade / escape gust / air slam. The existing Arts (E / right-click) are unchanged.
  - Hits go through `hurtFighter` with the shot as the source, so block and parry work against bending too. Shots also damage enemy structures and cores. Blasts (fireball, meteor, rock, ice spear) splash 60% damage around the impact.
  - Bots bend (`botBendChoice`): soldiers check every 0.6 s, bend at 5 to 14 m (back move when closer than 3.2 m), with 2.5x the player's cooldown. Earth soldiers throw instead of raising walls.
  - Animation: new clips in `captain_anims.glb` (Spell_Simple_*, OverhandThrow, Punch_Cross): charging holds a spell stance, release plays a thrust, Earth throws overhand, the wall is a shove.
  - Test hook: `bendInfo()` (live shots, pending wind-ups, charge state).
  - Checked: real `npx tsc --noEmit` clean, `npm test` green (10 files), and in the browser: fireball, Earth rock lift and throw, Water jet and tidal wave, Air blast and escape gust; no errors. Not checked yet: the other moves in motion, phone frame rate with everyone rigged, `npm run build`.

- **2026-12-05 (late) — Realism, phase 1 prototype: real skeleton + motion capture for the player's captain.** Tim chose: stay in the browser (not Unity), Ghost of Tsushima-style look, no Adobe account (so no Mixamo).
  - **Also fixed:** strafing and mouse/finger look were mirrored (moving right went left). Checked in the browser.
  - Animations: Quaternius Universal Animation Library 1 + 2 (CC0; downloaded with Tim's OK, zips in his Downloads). 27 clips in `public/models/rigged/captain_anims.glb` (4.1 MB, ~1.5 MB gzipped), shared by all four captains.
  - Rigging without Mixamo: `tools/rigging/rig_samurai.py` (Python + numpy) fits the UAL 65-bone skeleton to the samurai (same proportions; arms re-posed to hang like the sculpt), poses the UAL mannequin the same way and copies skin weights from its nearest points. Fixes found by measuring stretched triangles (`stretch2.py`): the sheathed katana / hip gear is rigid on the pelvis (not the boots), sleeves and shoulder guards follow only their arm, arm weights are cut below the hands and away from the arm bones, and ~300 tiny triangles where the sculpt fuses the hands to the armour skirt are removed. `anim_render.py` draws any clip frame for checking.
  - Game: `src/game/captain.ts` (`CaptainAnimator`): idle / walk / jog / sprint blended by speed, plus one full-body action that fades in and out: jump start / air loop / land, double jump (NinjaJump), roll, air dash, block (held), each combo hit (per-element clip cuts in `CUTS`, squeezed into the combo timing), hit reactions, death. A simple katana is attached to `hand_r`. The rules (move / guard / combo) are unchanged. Only the player's captain uses it; bots and soldiers are as before. Falls back to the old static model + invented rig if the files are missing.
  - Checked: real `npx tsc --noEmit` clean (node_modules from Tim's install), `npm test` green, and in the browser: running, the combo, jump and roll all animate, no console errors. Not yet: `npm run build` (the native bundler in node_modules is for macOS; the double-click script runs it), phone frame rate, how each element's combo cuts look in motion.
  - **Next (proposed to Tim):** tune combo cuts and hit timing to the clips, foot sliding (match playback to speed), strafing / backpedal clips (Standard pack has forward locomotion only), soldiers on rigged models, then phase 2 graphics (lighting, post-processing, grass, terrain) behind the quality tiers.

- **2026-12-05 (night) — Character, step 5: poses checked on the real model; feet kept on the ground.** New dev tool `tools/pose-preview/` skins the Fire captain GLB with the game's own `rig.ts` maths and draws every pose from the side and front (no browser needed).
  - What it showed: jump tuck, run, block, air-dash lean, roll and flip, and all ten combo cuts bend the right way (overhead goes up then down, horizontal sweeps out then across, backhand mirrors it, the roll leads with the head).
  - **Bug found and fixed:** poses that lower the hips (heavy landing, Earth's slam, Water's sweep, thrusts) sank the feet into the ground by up to 31 cm. New `plantFeet` in `rig.ts` bends hips and knees to exactly match the drop with the shins kept upright (feet flat), and the body is lifted a little while leaning (`TOE_REACH` in `samurai.ts`). Slam / sweep / thrust crouch and lean were also made a bit shallower. Worst case now about 4 cm, briefly, at the end of a finisher. New tests in `rig.test.ts` lock this in.
  - Seen in the preview: with only 7 bones, the arms smear (stretch) at big swings. That is the "fuller skeleton" item (elbows, spine, head) still to do; it needs the same preview tool to tune the skin weights.

- **2026-12-05 (night) — Character, step 4: the four element combos.** Keep pressing (or hold) strike for a 4-hit combo; each element is different, as Tim asked:
  - **Earth** (slowest, heaviest, wide): overhead chop → wide horizontal → rising cut → **ground slam** that hits all around (1.9x damage, big knockback, shake, ground ring).
  - **Fire** (quick, aggressive, lunging): diagonal → reverse diagonal → long thrust → **full spin** that hits all around and burns 1.5x longer.
  - **Air** (fastest, lightest): quick cut → quick cut back → lunging thrust → **rising cut that throws you ~1 m into the air** (you keep your double jump and air dash).
  - **Water** (curved, flowing): horizontal → backhand → crescent overhead → **low sweep** about 130° wide that slows 1.6x longer.
  - Rules in `src/game/combo.ts` + `combo.test.ts`: presses only queue once the current hit has landed (mashing early does not skip hits); a 0.28 s grace window to continue after a hit; 0.32 s rest after a finisher; a dodge cancels the combo. Each hit faces where the camera looks and lunges forward. A test keeps each element's combo damage-per-second near its old single swing, so balance stays roughly where it was.
  - Animation: `rig.ts` `strikePose` with ten cut shapes (wind-up → follow-through, shoulders twist into the cut, spin, lean), blended in and out of the walk; the slash trail is angled per cut and widens for finishers. Bots still use the old single chop.
  - Checked: `npm test` green (9 files); stand-in type check clean. Not checked: build, browser. **Most likely to need tuning on first play:** the arm angles in `STRIKE_SHAPES` (guessed blind, never seen on the model), the `SLASH_LOOK` angles, lunge strength, and whether the Air launch feels good.

- **2026-12-05 (night) — Character, step 3: block and timed parry.** Hold **K** (phone: hold **Block**) to block. Press it just before a hit lands to parry.
  - Rules in `src/game/guard.ts` + `guard.test.ts` (in `npm test`): blocks hits from the front 130° only; blocked hits do 20% damage and 35% knockback, with no burn or slow; the parry window is 0.18 s from the press; a new press only opens a window 0.45 s after the last one (mashing only blocks); holding block slows you to half speed; you cannot block while rolling, swinging or staggered. All numbers are in `GUARD`.
  - Parry: no damage, a bright ring sound, a short hit-stop and shake, your next swing's cooldown is halved, and a melee attacker is staggered for 0.75 s (cannot move or swing, knees buckle, pushed back). A parried tower shot is simply cancelled.
  - Tower shots now push you away from the shot, not from the tower's owner (a small fix that came with blocking, since block needs the true direction).
  - Visual: sword arm raised across the chest while blocking (`applyMotion` `guard`).
  - Phone pad is now **4 wide x 2 rows**: Summon / Build / Art / (Place) on top, Dodge / Jump / Block / Strike on the bottom. A layout render at 844x390, 667x375 and 390x844 clears the radar, Sound and the kill feed with room to spare (63 px at 844x390).
  - Checked: `npm test` green (8 files); stand-in type check clean (no new errors). Same gaps as step 2: no `npm run build`, not run in a browser yet.

- **2026-12-05 (evening) — Character, step 2: jump and dodge in the game.** Tim approved the keys: **Space = jump, C = dodge, J / click = strike** (Space no longer strikes), Shift still sprints.
  - `game.ts`: player movement now runs through `move.ts` (`stepPlayerMove`); figure lifted by `mv.y`; a dodge cancels a swing that has not connected yet and blocks new swings while it runs; damage skips you in the roll's invulnerable window; lava/ice skip you while you are in the air; dying mid-air still falls; respawn resets movement; the camera follows half the jump height. Sounds: `audio.jump/dodge/land`; heavy landing adds a small shake and a dust burst.
  - Animation: `rig.ts` `applyMotion` (knee tuck in the air, knees bend on landing, lean in an air dash) and `rollOffset`; `samurai.ts` `poseFigure` takes optional `motion` and `roll`. Ground dodge = full somersault along the roll direction; double jump = front flip (0.42 s). Tailored soldiers only sink on landing (no legs to bend).
  - Phone: new **Jump** and **Dodge** buttons (fire on touch-down). The pad is now 3 wide: Dodge / Jump / Strike on the bottom row (Strike in the thumb corner), Summon / Build / Art above, Place on top while building. Checked in a layout render at 844x390 and 390x844: it clears the radar, Sound and four kill-feed lines, including with Place showing.
  - Tutorial and README controls updated. Test hook: `act('jump' | 'dodge')`; `snapshot().player` now has `y`, `grounded`, `dodging`.
  - Checked: `npm test` green (7 files, rig has new motion tests). Type check: `npm install` is still blocked here, so the full project was checked with tsc 6.0 **against a stand-in for three's types** (every three export typed `any`): no new errors versus the untouched code. This checks all of the game's own code, not calls into three itself.
  - **NOT checked:** `npm run build`, and it has **never been run in a browser**. Things most likely to need a tweak on first play: roll / flip spin direction (sign conventions), the roll pivot height (`ROLL_PIVOT` 0.72 in `samurai.ts`), how the tuck looks on the GLB captains, jump height and dodge distance (all in `MOVE`). Bots do not jump or dodge yet.

- **2026-12-05 (evening) — Character, step 1: pure movement rules.** `src/game/move.ts` + `src/game/move.test.ts`, added to `npm test`. Not wired into the game yet.
  - Jump (~1.3 m, ~0.55 s airtime), double jump (+~0.95 m), heavier gravity falling than rising, coyote time 0.1 s, jump buffer 0.12 s, gradual air steering, landing weight (`landImpact` 0..1; a double-jump fall is a heavy landing that briefly slows the run).
  - Dodge roll 4.2 m in 0.38 s (bursts out, eases to a stop, distance exact at any frame rate), invulnerable for the first 0.26 s, jump-cancel after 0.26 s, 0.45 s cooldown. Stick centred = backstep. In the air the dodge is a one-per-jump air dash (3.4 m, height holds).
  - API: one `MoveState` per fighter (`makeMoveState` / `resetMove`), fill a `MoveIntent` (wanted horizontal velocity, jump/dodge press edges, facing) and call `stepMove(s, intent, dt)`; use `s.vx/s.vz` (+ knockback, then `slideVelocity`) and `s.y`. Helpers: `isInvulnerable`, `isDodging`, `landingSlow`, `leaveGround` (for a future map with height). One-tick events `jumped/doubleJumped/landed/dodged` for sound and animation. All tuning in `MOVE`.
  - Checked: `npm test` green (all seven files) on Tim's Mac; `move.ts`/`move.test.ts` pass strict `tsc` with the project flags in a sandbox (tsc 7.0, not the project's 5.7); five deliberate rule breaks were each caught.
  - **Still blocked:** `npm install` fails both in the cloud sandbox and in the Mac-side sandbox (the npm registry is refused by the network proxy, 403), so full-project `npx tsc --noEmit` and `npm run build` are still NOT run. The failed install left empty folders in `node_modules/` (ignored by git); a real `npm install` fills them. On Tim's Mac in Terminal, `npm install && npx tsc --noEmit && npm run build` works without any sandbox.
  - **Next (done in step 2):** wire into `game.ts` (player first: `y` into `fig.root.position.y`, no swing during a dodge, dodge i-frames skip damage, `resetMove` on respawn), keys + phone buttons (jump, dodge), then rig poses for jump / roll / landing. Open question for Tim: Space is attack today; Battlefront-style would make Space = jump and keep J / mouse for attack.

- **2026-12-05 — Step 1, part 1 of 2: pure post rules.** `src/game/posts.ts` + `src/game/posts.test.ts` are done and in `npm test`. Not wired into the game yet.
  - Rules follow this file's spec: 8 s for one unit, 1 + (n-1) speed capped at 3x, contested holds progress, owned posts drain to neutral before the other team can take them, empty owned posts drift back to fully owned (30 s), partly taken unowned posts fall back to neutral (12 s), 150 tickets, a death costs 1, the team owning fewer posts bleeds 1 ticket per 4 s (ties bleed no one), tickets at 0 = defeat (both at 0 = draw). Every number is in the `POSTS` constant.
  - `views` match Gemini's `PostView` (progress -1..1, positive = team 0) and are updated in place, so `PostVisuals.sync(posts.views, dt)` can take them directly.
  - Victory rule chosen: **tickets only** ("can no longer spawn" is not used; a team with no posts just bleeds).
  - Checked: `npm test` green (all six files); `posts.ts` and `posts.test.ts` also passed `tsc --strict` with the project's flags in a separate sandbox; three deliberate rule breaks were each caught by the tests.
  - **NOT checked:** full-project `npx tsc --noEmit` and `npm run build` were not run. The sandbox that did this work could not reach the npm registry, so `node_modules` could not be installed. Run `npm install && npx tsc --noEmit && npm run build` before trusting the baseline after this commit.
  - **Next:** part 2 = thin `game.ts` hook: place posts on the current map, call `posts.update(dt, units)` each sim tick, `posts.onDeath(team)` in `fell()`, respawn via `nearestSpawn` (fallback: home core), ticket bar HUD (`ebk-` prefix, top-center), `victory`/`draw` ends the match. Decide and write down: teams (player's faction vs the other three is the simplest mapping), and whether core-break stays a win condition. Needs a full type check and build, so do it with the install working.

## CURRENT FOCUS (set by Tim, Sat 2026-12-05): the playable character

Tim paused the Battlefront roadmap to work on ONE thing: the player character. Posts/tickets part 2, classes, post visuals, bigger map and vehicles are parked until the character is good.

### Decisions Tim made
- Round 1 moves: jump + double jump, dodge roll/dash, block + timed parry, sword combo.
- Combo: 4 hits per element, each element different (Earth slow/heavy/wide ending in a ground slam; Fire aggressive with a spinning finisher; Air fast/light with an aerial finisher; Water curved flowing cuts ending in a sweep). Tim said "4 bending combos each different for different elements".
- Look: realistic proportions and motion (fuller skeleton: spine, head, elbows, hands; landing weight, idle breathing, cloth/hair motion).
- Types: round 1 = the four elemental fighters; round 2 = Battlefront-style classes (soldier, heavy, scout, officer).
- Build checks: Tim chose "allow package installs in network settings". Start a NEW chat after he enables it; this sandbox could not run npm install, full tsc or npm run build.

### Where the character is today
- rig.ts: 7 bones only (hips, 2 thighs, 2 shins, 2 arms), walkPose + one overhead strike. No jump, spine, head, elbows, hands.
- samurai.ts: static GLB captains skinned at runtime via computeSkin; soldiers are simple tailored figures.
- game.ts updateFighters: walk/strafe/sprint 1.32x, slideVelocity, trySwing (SWING 0.46, hit connects at 0.18). No jump.

### Plan for the next session
1. First check `npm install`, `npx tsc --noEmit`, tests and `npm run build` all work; report before changing anything.
2. Pure, Node-tested modules first (no three imports): movement/jump physics (gravity, coyote time, double jump), dodge/parry timing, combo state machine with per-element 4-hit tables, extended rig poses.
3. Then wire into game.ts and samurai.ts, add touch buttons (jump, dodge, block) to phone controls, and extend the skeleton.
4. One step at a time; commit after each; tell Tim what to try on his phone; do not deploy (Jarvis deploys).

## Roadmap

Do this in order. Ship a stable, playable step before starting the next. Keep it a static site.

1. **Command posts** — capture logic, contested state, drain-to-neutral, drift, tickets, bleed, victory, and spawn points (`spawnPoints` / `nearestSpawn`). This is the next step; see below.
2. **Classes + post visuals + ticket HUD** — integrate ChatGPT’s five classes (and the class picker) and Gemini’s post visuals / ticket HUD, after fixing the known bugs in the hook files. Rescale class units to the game.
3. **Bigger bot battles** — more soldiers, using the existing brain (slots, gather-then-push, retreat) without tanking phone frame rate. The perf governor should stay in charge of pixel ratio and shadows.
4. **A bigger map** — stretch or rewrite the field around the posts, still one map, still four elements as flavour or teams as you design it. Keep phone frame rate first.
5. **Vehicles** — only after posts, classes, and the larger field feel solid.

## Immediate next step: command posts

Write the capture / ticket rules as a **pure** module (suggested: `src/game/posts.ts` + `src/game/posts.test.ts`). Do not put the rules only inside `game.ts`. Then wire a first integration: posts on the current map, ticket HUD, spawn at the nearest owned post, and a tickets victory (you can keep cores in the world for now, or stop using core-break as the win condition once tickets work — say which you chose).

Spec (keep it deterministic — no `Math.random` in the rules; if you need variation, pass a seed or a `hash01` from `brain.ts`):

- Teams are `0 | 1`. Owner is `0 | 1 | -1` (neutral).
- About **8 seconds** for one unit standing alone to take a post from neutral to captured.
- More allied units speed capture, **capped at 3×**.
- If both teams are present, the post is **contested** (progress holds).
- If the occupiers leave mid-capture, progress **drains back to neutral**.
- After a team owns a post, empty ownership may **drift** toward locked-in ownership (define the rate in one obvious constant and test it).
- Each team starts with **150 tickets**.
- **Majority-hold bleed:** the team that owns fewer posts loses **1 ticket every 4 seconds**. Ties bleed no one.
- Victory when the other team’s tickets reach 0 (and/or when they can no longer spawn — pick a clear rule and test it).
- Export `spawnPoints` and `nearestSpawn` so fighters (player and bots) respawn at a sensible owned post, with a fallback (main base / core) if they own none.

Match Gemini’s `PostView` shape where you can (`id`, `name`, `x`, `z`, `radius`, `owner`, `progress` in `-1..1`, `contested`) so `PostVisuals.sync(posts, dt)` can be dropped in during step 2 without a rewrite.

After the pure module and its tests are green, a thin `game.ts` hook is enough: place a handful of posts, call the update each sim tick, show tickets, respawn via `nearestSpawn`, and end the match on ticket victory. Leave classes and Gemini visuals for the following batch if this one is already large.

## Next batch after posts: classes + post visuals

Files (not in `src/` yet):

- `ai-team/chatgpt-classes.ts`, `chatgpt-classes.test.ts`, `chatgpt-classes-hooks.md`
- `ai-team/gemini-post-visuals.ts`, `gemini-post-visuals.test.ts`, `gemini-post-visuals-hooks.md`

Known bugs to fix on merge (from the hook files):

- **Classes tests** import `'./classes'`. This repo’s tests use `'./classes.ts'`. Rename or fix the import.
- **Class scale.** Hook ChatGPT’s `CLASS_DEFS` / `CLASS_TUNING` when spawning the player or a bot, and keep one `AbilityState` per soldier. Call `tryUse(now)` before activating; `createAbilityRequest(id, position)` gives effect parameters (including the engineer wall). `showClassPicker(root, currentClass, onPick)` returns a close function. **Rescale to the game:** `attackRange` is 28–44 in the draft vs `STAT.attackReach` 2.35 and `soldierReach` 2.05; ability `radius` (10–12) and heavy `knockback` (18) are also in a different unit. Move speed (4.2–7.8) and HP (105–190) are already close to current `STAT` player/soldier values. The picker has no Escape / back button — add one, and stop game keys the same way settings does.
- **Gemini post visuals.** `new PostVisuals(scene)` once, `sync(posts, dt)` each frame, `dispose()` on teardown. `new TicketHud(hudRoot)`, `update([blue, red], startTickets, posts)` on state change, `flash('Command post captured')` on captures. **`sync()` calls `rig.ringGeo.setDrawRange`, but `PostRig` has no `ringGeo`** (tsc error). The ring geometry is **shared** across posts, so a per-post draw range must use a **per-rig clone** of the ring geometry, and you must dispose that clone when the rig is removed. The fill index count `segments * 6` is correct only per rig. The test imports `'./post-visuals'` (needs `.ts`). Gemini did not check WebGL, phone overlap with the kill feed and radar, or a live ticket HUD. Give the ticket HUD the `ebk-` CSS prefix (the draft uses `ebp-`, which is already progress).

## Unverified (as of this baseline)

Treat these as open, not as proven broken:

- Real-device vibration, and how shake intensity feels on a phone.
- Bot quality over a **full natural match** with a human player pushing (headless 60 s idle-player sims rarely dent cores; a 700 s A/B did show both the new and old AI landing some core hits, one seed only).
- `recordEvent` hooks for `kill`, `wall_built`, `tower_built`, and `core_destroyed` were read through and wired, but not driven in the last smoke (summon, art, match start/end were).
- iOS Safari layout of the radar / mute / kill-feed stack, and audio unlock on a real device.
- Auto quality under a live 60 fps or thermal-throttle session (headless SwiftShader is a poor stand-in).
- Pointer-lock look after closing the settings panel (scale was checked via `takeLook()`; lock is exited when the panel opens).
- The “Damage numbers” setting also hides the kill feed, because `CombatText.setEnabled` switches both off. That may or may not be what you want once tickets land.
- Real-phone frame rate with the current soldier count, let alone bigger battles.

## Rules of the road

- Stay a static site. Keep `sim.ts` (and new rules modules) pure and tested.
- Phone frame rate first.
- Do not commit secrets.
- Do not run Netlify deploys. When tsc, tests, and the build are green, tell Timothy the batch is ready for Jarvis to deploy.
