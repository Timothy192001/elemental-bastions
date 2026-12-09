# Elemental Bastions — Master Plan

Owner: Tim. Written 7 December 2026.
This file is the step-by-step plan for making Elemental Bastions look and play like a finished, premium game.
Claude Code sessions (phone or Mac) work through it in order and tick the boxes.

---

## INSTRUCTIONS FOR CLAUDE CODE (read this first)

**If this plan was pasted into the chat and `MASTER_PLAN.md` is not in the repo yet:** save this whole text as `MASTER_PLAN.md` in the repo root, commit it ("Add master plan") and push it before doing anything else.

**Then run in AUTONOMOUS MODE:**
- Read `CLAUDE.md`, `HANDOFF.md` and this file. Work through the unticked steps in order, one at a time, without waiting for Tim.
- After each step: test, screenshot, commit, push, tick its box here, and add a HANDOFF.md entry. Then start the next step straight away.
- Where a step says **ASK TIM**, do not stop: pick the option you recommend as a master game designer, build it, and record the choice and the other options under "Decisions Tim can change" at the bottom of this file.
- Use your own design judgement to fill gaps and improve on any step, as long as the Rules for every step and the performance budgets are kept.
- Only stop if something is broken that you cannot fix after three different attempts, or if the work would need money, an account, a password or a deploy. Then write in HANDOFF.md exactly where you stopped and why.
- When the session is about to end or you run low on room, push everything, write a "Where I stopped" note at the top of HANDOFF.md, and tell Tim to say **"continue the master plan"** to carry on in a new session.

**Later sessions:** Tim only needs to say: `Continue the master plan.`

Tim may attach his own screenshots of the reference trailers when a graphics step starts (Phase 1 and Phase 3). Use them to judge the look; never add them to the repo.

---

## The look (art direction for every step)

**Goal:** Ghost of Tsushima's beauty and atmosphere + State of Decay 3's close-up realism, running smoothly on a phone.

References (Claude cannot watch video; this is what to aim for):
- **Ghost of Tsushima** (launch trailer, youtube.com/watch?v=Vt-8RG1jxzg): wind-blown golden grass and autumn trees that move in waves, golden-hour light, soft mist and depth haze, floating leaves and petals, strong readable silhouettes, cinematic colour grading, weighty and precise swordplay, wind as a guide.
- **State of Decay 3** (2026 Xbox showcase gameplay trailer): grounded, photo-real detail up close. Realistic skin with pores and sheen, worn scratched materials, dirt and grime in the creases, believable faces and eyes, natural body weight in every movement, moody realistic light and shadow.

Rules of the look:
1. **Real materials first.** Every surface reads as what it is: lacquer is glossy with a clear coat, gold is worn at the edges, leather creases, cloth has weave, skin has pores and subsurface warmth, stone is cold and rough.
2. **Wear tells a story.** Chips, scratches, dust, ash, mud and water marks, strongest on edges and lower parts.
3. **Light is the hero.** Golden-hour sun, soft sky light, warm bounce from the ground, long shadows, atmospheric haze that turns distant things blue-grey.
4. **Motion has weight.** Hips lead, arms follow, feet plant, cloth and hair lag behind, nothing snaps.
5. **Elements look physical, not cartoon.** Fire burns, water splashes and wets, earth breaks and dusts, air moves the world around it.
6. **Phone budget is a hard limit.** See the budgets below.

### Performance budgets (never break these)
- Target **60 fps on a mid-range phone at Medium**, never below 30 in a full 12-fighter fight.
- Per captain: **≤ 16 draw calls**, **≤ 40k triangles** (LOD 1 ≤ 15k, LOD 2 ≤ 5k), textures **≤ 2048** (1024 on phone).
- Particles: **≤ 400 live per element effect**, **≤ 2,500 on screen** (Medium), half that on Low.
- Each new feature has a Low / Medium / High setting and is tied to the existing quality setting in `settings.ts` / `perf.ts`.
- Measure a busy fight **before and after** each step and write both numbers into HANDOFF.md.

---

## Rules for every step

1. Read `CLAUDE.md` and `HANDOFF.md` first. Build on what is already there; never throw away working systems.
2. **One small, testable step at a time.** A step is done only when: type check passes, `npm test` passes, the game runs with no console errors, and you have before / after screenshots.
3. After each step: commit with a clear message, push, tick the box here, and add a dated entry to HANDOFF.md (what changed, numbers, what to tune next).
4. **Big choices** (marked ASK TIM): in autonomous mode, choose the option you recommend, build it, and log it under "Decisions Tim can change" with pictures of the other options, so Tim can swap later.
5. Explain everything in plain English. Tim is not a coder.
6. **Do not deploy.** Jarvis deploys to Netlify when Tim says a step is ready.
7. Never commit secrets (`.env`, `.netlify`, keys, tokens) or trailer screenshots.
8. Only use free assets with licences that allow this (CC0 preferred: Poly Haven, Quaternius, ambientCG, Kenney, freesound CC0). Record each one in `public/LICENSE.txt` or next to the asset. No Adobe / Mixamo.
9. **Character model note:** the captain models are built by the separate `character-forge` repo, which uses the Quaternius "Universal Base Characters" pack in Tim's Downloads (not on GitHub). If a character step needs a model rebuild and those files are not available in this session, do the code / shader / material parts here and write exactly what still needs rebuilding on the Mac into HANDOFF.md.

---

## Phase 1 — Characters (part by part)

The four captains share the Fire Samurai design, recoloured per element: **Fire** deep crimson + charcoal + antique gold, **Earth** moss / jade green + bronze, **Air** white / pale silver + pale gold, **Water** deep indigo / sea blue + silver. Keep the existing skeleton, animations and weapon grip. Each step: render the part close up from front, side and back, in daylight and at dusk, before and after.

- [x] **1.1 Hands and fingers** (7 Dec 2026, HANDOFF "Master plan 1.1: hands"; model-side leftovers listed there)
  > Make the hands look real at close range. Bare fingers with natural knuckle creases, tendons on the back of the hand, short clean nails with a pale moon and slight gloss, skin with pores, warm subsurface tint at the fingertips and palm, and slightly darker skin on the knuckles. Gauntlet armour on the back of the hand and wrist: lacquer plates with worn gold edges and leather straps that crease. The fingers must curl fully around the katana grip with no gaps or clipping, and relax into a natural half-curl when idle. Add a fist pose for punches and an open-palm pose for palm strikes and bending casts. Check the hands in all 13 kata clips and the 4-hit combos.

- [x] **1.2 Arms and shoulders** (7 Dec 2026, HANDOFF "Master plan 1.2: arms and shoulder guards"; muscle shapes left for the Mac, see there)
  > Arms must deform like real muscle. The deltoid rounds the shoulder, the biceps bunches when the elbow bends, the forearm twists without candy-wrapper pinching (add twist correction if needed), and the elbow keeps its point. Sleeve cloth folds at the inside of the elbow. Sode shoulder guards hang and swing slightly behind the arm's motion (simple spring bones, no physics engine). Check full overhead swings, the spin finisher and a T-pose for stretching or clipping, and fix any armour poking through.

- [x] **1.3 Torso, armour and cloth** (7 Dec 2026, HANDOFF "Master plan 1.3: waist guards, medallion, lacing dust"; lacquer scratches and crease grime left for the Mac texture bake)
  > Polish the breastplate, back plate, waist guards and cloth panels. Waist guards and cloth panels must swing with the hips and settle after a stop (spring bones), and must not stretch in wide stances or high kicks; split them into more hanging pieces if needed. Add fine wear: scratches on the lacquer that catch the light, dust in the lacing, darker grime in the creases. The Fire Clan medallion gets a subtle ember glow in the engraving when the captain is charging.

- [x] **1.4 Head, face, eyes and hair** (done 7 Dec 2026: eyes that lead the look and dart, blinks, lid shells, moving brows, four expressions, swaying topknot tail, warmer face, dark-brown hair. Texture work (pores, stubble, oil sheen, wet eyes, iris) and a moving mouth are Mac / Forge leftovers in HANDOFF.)
  > Make the face believable up close, State of Decay 3 level. Skin with pores, oil sheen on the nose and forehead, and subsurface warmth on the ears and cheeks. Eyes with a wet highlight, a visible iris pattern, and slightly darker lids; eyes that blink every 3–6 seconds and look toward the current target. Eyebrows and a light stubble shadow. Long dark-brown hair that moves with head turns and wind (a few spring-bone strands), tied so it never covers the face in combat. Facial poses: a calm neutral, an effort grimace on heavy strikes and charging, a pained wince on being hit, and a battle shout on finishers. ASK TIM to pick between two hair ties (high topknot or low tie) with renders.

- [x] **1.5 Legs and feet** (done 7 Dec 2026: boots tilt to slopes, never sink, settle when hovering; all captains. Hakama cloth needs new trousers in the model: Mac / Forge leftover in HANDOFF.)
  > Legs and feet must look planted and powerful. The hakama cloth folds at the knee and swings with each step, and the knee guards stay on the knee in deep stances. The boot soles sit flat on the ground with no floating and no sinking (check slopes with the existing foot IK). The ankle flexes without the boot collapsing. Check horse stance, kicks, landing and the dodge roll.

- [x] **1.6 Materials and the four element looks** (done 7 Dec 2026: element palettes, trims, ash / mud / stone dust / damp hems, ember glow, pearl shimmer, blue-white sheen; draw calls 23 to 21. Atlas and painted inlays are Forge leftovers in HANDOFF.)
  > Finish all four captains. Each element keeps the same armour design with its own colours (above) and its own small details: **Fire** ember-orange enamel in the engraved flames and ash on the lower armour; **Earth** jade inlay, dried mud on the boots and stone dust in the creases; **Air** pale silver trims, clean cloth and a light blue-white sheen; **Water** silver and mother-of-pearl inlay, and damp darkening on the hakama hem. Same lighting test for all four, side by side in one screenshot.

- [x] **1.7 Character LODs and phone check** (done 7 Dec 2026: four levels per captain made at load, switched where the change is under 1.5 px; busy-fight captain triangles cut by two thirds. Budgets 40k / 15k / 5k and 16 draw calls still need a Forge decimation and atlas: see HANDOFF.)
  > Make 3 levels of detail for each captain and soldier (full / 15k / 5k triangles), swapping by distance with no visible pop (fade or dither). Check the budgets at the top of this file. Measure the 12-captain bench before and after.

---

## Phase 2 — Movement (smooth, realistic, karate)

Feel: grounded karate — low centre of weight, hips drive every move, feet grip the ground, clean stops. In flight: almost flying, Avatar-style bending, with every element moving differently. Each step: record a short clip (GIF or frames) of before and after.

- [x] **2.1 Walk, run and sprint** (done 8 Dec 2026: foot locks that pivot heel to toe, stride clock from measured clip speeds, lean into acceleration and turns, steadier head, arm pump at sprint; foot slide down from 1-4 m/s to about 0.)
  > Make locomotion smooth and weighty. Blend walk → run → sprint by speed, with no foot sliding (match the step length to the speed). Lean into acceleration and turns (body tilt up to about 8°), let the head stabilise while the body moves, and add a slight bob that matches each footstep. Stride gets longer and arms pump harder at sprint.

- [x] **2.2 Starts, stops and turns** (done 8 Dec 2026: boots stay planted and step when turning on the spot, lean-in on starts, a forward-then-back settle on stops; turning slide down from 1.3-3.5 m/s to about 0.)
  > Add a start (a lean-in and push-off step), a stop (a plant step with the body settling forward then back), and a plant-and-pivot for a 180° turn, done procedurally since there are no clips. Turning in place shuffles the feet instead of spinning on the spot. Nothing should slide or snap.

- [x] **2.3 Idle and fighting stance** (done 8 Dec 2026: breathing, weight shifts with planted feet, hand and sword-tip wander, glances; relaxed lower guard after 8 s calm, back in the stance in 0.15 s when an enemy is within 15 m.)
  > Idle is a living kamae stance: breathing (chest and shoulders rise), a weight shift between feet every few seconds, the sword tip drifting slightly, and an occasional glance around. Out of combat for 8 seconds or more, relax into a lower guard. Re-enter the stance fast when an enemy comes within 15 m.

- [x] **2.4 Jump, double jump and landing** (done 8 Dec 2026: 0.08 s crouch and arm swing, flip or twist per element, soft / hard / roll landings, dust, grass pressed flat, lagoon splash.)
  > The jump crouches for 0.08 s, then pushes off from the legs with the arms swinging up. The double jump is a tucked flip or a twist, chosen per element (ASK TIM with 2 options). Landing scales with fall height: a soft knee bend, a hard crouch with dust, or a roll for big falls. Landing in grass bends the grass; landing in water splashes.

- [x] **2.5 Dodge, dash and roll** (done 8 Dec 2026: tap = low 1.6 m sidestep, hold = roll with a smooth speed-up, same invulnerable window, element trails, camera never turns.)
  > The dodge reads as a martial-arts evade: a short low sidestep for quick taps and a full roll for held or long dodges. Show a brief element trail on the dodge (Fire embers, Water spray, Earth dust, Air wind streak). Keep the existing invulnerable window. The camera must not whip around.

- [x] **2.6 Block and parry feel** (done 8 Dec 2026: blocked hits rock the body back and skid the boots 0.23 m; a parry flicks the blade aside with a big white spark burst, a 0.06 s hit-stop and the attacker staggered.)
  > Block: a tight guard with the blade angled, the body squared, and a small skid back on each hit. Parry: a sharp deflection where the blade flicks the enemy weapon aside, a bright spark burst, a 0.06 s hit-stop and the attacker stumbling. Make a perfect parry feel amazing to land.

- [x] **2.7 Element flight (bend-flight)** (done 8 Dec 2026: the body leans into each flight, robes and hair stream back, falling embers and heat shimmer, grass wave and leaves, drops and splashes, crumbling pebbles; props grow in at take-off and fade, sink or fall away at the drop-out.)
  > Make flight look and feel like Avatar bending. **Fire:** jet propulsion from the palms and feet, a roaring flame core, heat haze, embers falling below, and the body tilting forward into the thrust. **Air:** a glider pose with arms wide and robes streaming; the grass below parts in a moving wave and leaves are carried in the wake. **Water:** standing on a spinning water spout, spray around the column, droplets falling and rain-like splashes on the ground below. **Earth:** launched by a stone pillar bursting up, then surfing a floating rock slab with pebbles crumbling off its underside and a dust trail. Add bank turns, a smooth takeoff and a smooth drop-out. Keep the flight meter rules in `move.ts`.

- [x] **2.8 Camera feel** (done 8 Dec 2026: softer lag, eases back and widens at a sprint and in flight, over-the-shoulder, frames a foe within 8 m, shake only on big hits, a Reduce motion setting, the camera and its line of sight kept clear of hills, walls and trees.)
  > A third-person camera that frames the action like a film: a small lag behind the player, slight zoom-out at sprint and in flight, a gentle shoulder offset, a shake only on big hits (scaled down when Reduce Motion is on), and auto-framing of the target in fights. Never clip into terrain or walls.

---

## Phase 3 — Map, graphics and lighting

Each step: screenshots from the same 5 camera spots before and after (a wide shot of the whole field, a close-up of a captain in grass, a base gate, a forest edge, and the lava or ice area).

- [x] **3.1 Sky, sun and time of day** (done 8 Dec 2026: three looks (golden hour, dawn mist, overcast dusk) with a low sun, long shadows and a sky-made reflection map; golden hour is the default; switch in Settings.)
  > Golden-hour sky with a physically based sun and sky (warm low sun, blue-to-amber gradient, soft clouds). Use a sky-made environment map so the armour reflects the sky. Shadows: soft-edged, long and warm. ASK TIM to pick a default time of day (late afternoon gold, dawn mist or overcast dusk) with 3 screenshots.

- [x] **3.2 Atmosphere, fog and colour grading** (done 8 Dec 2026: valley mist, blue-grey far haze, sun shafts on Medium / High, warm-highlight / cool-shadow grade, the existing contact shadows (AO) on High, a Cinematic setting with letterbox and film grain.)
  > Add height fog that pools in valleys, distance haze that turns far hills blue-grey, sun shafts through the trees (Medium and up), and a cinematic colour grade (warm highlights, cool shadows, gentle contrast). Add ambient occlusion so objects sit in the world (n8ao or equivalent). Add a "Cinematic" toggle in settings for a film-grain and letterbox look.

- [x] **3.3 Grass, trees and wind** (done 8 Dec 2026: one world wind with rolling waves and travelling gust bands, grass parts around the player, crowns lean and flutter, falling leaves around the camera, cherry trees with blowing petals behind each base, grass / bush / rock / leaf counts follow Low / Medium / High.)
  > Ghost of Tsushima wind. Grass moves in big rolling waves driven by one world wind direction, with gusts travelling across the field, and the player bends grass when walking through it. Maple leaves and pine needles flutter, falling leaves drift across the screen, and petals blow from flowering trees near the bases. Tie plant counts to Low / Medium / High.

- [x] **3.4 Ground detail** (done 8 Dec 2026: mud in wet dips, dirt on slopes, a sharp close-up texture layer, footprints and drag marks that fade by 20 s, small stones and twigs near the camera.)
  > The ground up close must look photo-real: blend grass, dirt, rock and mud by slope and wetness; add footprint and drag decals from fights that fade after 20 s; add small stones and twigs near the camera. Fix any softness from the low-resolution ground canvas.

- [x] **3.5 The four bases** (done 8 Dec 2026: each base's wall ring in its own stone with props: lava channels, braziers and embers and a forge at Fire; mossy granite, terraces and bamboo at Earth; pale stone, a five-storey pagoda, prayer flags and chimes at Air; wet stone, lanterns reflected in the lagoon and a waterfall at Water. Wall colliders unchanged.)
  > Each bastion reflects its element in its stone, colours and props. **Fire:** dark basalt walls, glowing lava channels, braziers, and banners with embers. **Earth:** massive mossy granite, terraces, and bamboo and pine. **Air:** pale stone on high ground, wind chimes, prayer flags snapping in the wind, and a tall pagoda. **Water:** a moat and lagoon, wet stone, waterfalls, and lanterns reflected in the water. Keep collision and gameplay layouts the same unless Tim approves a change.

- [x] **3.6 Water, lava and ice surfaces** (done 8 Dec 2026: lagoon with sky reflection, fresnel edge, depth colour, waves, shore foam, caustics and ripple rings; lava with drifting, cracking crust, embers and heat shimmer; ice with frost rim, surface and deep cracks and sharp glints.)
  > Water: reflective with a fresnel edge, depth colour, foam at the shores, ripples from fighters and hits, and refraction where it is shallow. Lava: a dark crust cracking over a glowing core, heat haze above, and drifting embers. Ice: translucent blue with white frost edges, sharp specular highlights, and cracks.

- [x] **3.7 Weather (optional)** (done 8 Dec 2026, built as Tim's ASK TIM default: a Weather choice in the match setup, Clear by default; rain with a grey sky, slanted streaks, splashes, wet ground with puddles, wet stone and armour, raindrops on the lagoon and stronger gusts; ash around the Fire base in any weather. Rain sound is left for 4.5 ambience.)
  > Add rain (wet materials, puddle reflections, splashes, darker sky), wind gusts and falling ash near the Fire base. Weather is a match setting (Clear / Rain / Random). ASK TIM before starting.

---

## Phase 4 — Sound (pitch, frequency, volume)

Mix rules: dialogue and UI on top, hits and parries next, then bending, then footsteps and ambience. Nothing clips. Pitch varies ±5% on repeated sounds so they never repeat exactly. Sounds are 3D (louder when near, muffled when behind walls).

- [x] **4.1 Mixer and settings** (done 8 Dec 2026: Master / Music / Effects / Ambience / Voices sliders, a limiter on the master, music and ambience dip 4 dB under finishers, kills, parries and broken cores, far sounds quieter, duller and panned left / right, sounds behind a hill muffled, every sound varies ±5% in pitch.)
  > Set up sound groups (Master, Music, Effects, Ambience, Voice) with sliders in settings, a limiter on the master so loud fights never distort, ducking (music and ambience drop about 4 dB during big hits and finishers), and distance falloff with a low-pass filter for far sounds.

- [x] **4.2 Footsteps, cloth and armour** (done 8 Dec 2026: a step sound on every footprint for grass, dirt, stone, wood, water and lava rock, louder from walk to run to sprint to landing; armour chinks and robe swish on top, loudest on rolls and landings; wet squelch in the rain; other fighters' steps quieter, panned and fading with distance.)
  > Footsteps by surface (grass, dirt, stone, wood, water and lava rock) and by speed (walk, run, sprint, land). Add armour rattle and cloth swish on movement, louder on rolls and landings.

- [x] **4.3 Sword and combat** (done 8 Dec 2026: sword-draw scrape and ring at the start and on respawn; a whoosh per cut whose pitch rises with blade speed; clean hits thump on cloth and clank on armour, blocks clang, parries ring bright with a short reverb tail; finishers land a deep thud; sound and hit-stop on the same frame.)
  > Sword draw ring, whooshes whose pitch rises with swing speed, flesh and armour hits (different for blocked, parried and clean hits), a bright metallic parry ring with a short reverb tail, and a heavy low thud for finishers. Hit-stop and sound land on the same frame.

- [x] **4.4 Element sounds** (done 8 Dec 2026: every bending move has a cast, flight and landing sound from the plan's list (fire whoomp, crackle, burst, meteor boom, sizzle on water; water rush, splash by size, jet hiss, tidal crash, ice crack and shatter; earth groan, boulder grind, crumbling debris, sub-bass impact; air rising blade whoosh, pressure thump, leaves rustling), a looping sound for each flight (flame jet roar, water column, stone-slab grind, glide whistle), and the Arts.)
  > **Fire:** an ignition whoomp, a crackling flame body, a roaring jet for flight, a sizzle on water, and a deep boom for the meteor. **Water:** a rushing pull, a splash that scales with size, a high pressure hiss for the jet, a crashing tidal wave, and an ice crack-and-shatter for the spear. **Earth:** a deep stone groan as rock tears from the ground, a heavy grind for the rolling boulder, crumbling debris, and a sub-bass impact. **Air:** a whoosh with pitch rising for wind blades, a pressure thump for blasts, a whistle for gliding, and leaves rustling in the wake.

- [x] **4.5 Ambience and music** (done 8 Dec 2026, built as the recommended ASK TIM direction: a small traditional Japanese ensemble in the in scale (drone, koto, shakuhachi, taiko, shime-daiko); calm koto and drone while exploring, drums and flute build with the fight around you, brighter when winning, darker when losing, heavier drums at the last enemy core. Ambience by place: wind (stronger in rain and in flight), birds, cicadas, lagoon lapping, the waterfall, lava rumble and bubbles, banner and prayer-flag flaps, rain. Samples: `docs/master-plan/4.5-music-calm.mp3`, `4.5-music-battle.mp3`.)
  > Ambience layers per area: wind in the grass, birds, cicadas, the creek and lagoon, lava bubbling, and banner flaps. Music stays calm while exploring and builds into drums and shakuhachi in fights, reacting to the match state (winning, losing, last core). ASK TIM to approve the music direction with 2 short samples.

---

## Phase 5 — Strategy and gameplay

- [x] **5.1 Bot brains** (done 8 Dec 2026: an Enemy skill choice in the match setup, Recruit / Samurai (default) / Shogun, changing only reaction time and decision quality; bots block and parry sword swings they see coming, roll out of bending shots, chain 1-4 hits at the same average pace, bend more often (captains most), captains fly to far targets, wounded bots fall back and heal, and Samurai and Shogun bots march on a clearly weaker rival core. Picture `docs/master-plan/5.1-bots.jpg`.)
  > Bots fight like players: they block and parry (with a reaction time set by difficulty), dodge bending shots, use combos and bends, fly (bots do not fly yet), retreat to heal, and focus on the weakest core or post. Difficulty levels Recruit / Samurai / Shogun change the reaction time and decision quality, not damage numbers.

- [x] **5.2 Conquest finish (Stage 2b)** (done 9 Dec 2026: Conquest is now a mode in the match setup, for free-for-all, 2 v 2 and 1 v 3. Five command posts, one at each bastion's gate (owned by that bastion at the start) and the Crossroads Shrine in the centre; 60 tickets per bastion; a team loses a ticket per death and bleeds while it holds fewer posts than the leader; you respawn at your held post nearest where you fell. Banner posts with capture rings on the field, ticket chips and post diamonds in the HUD. Pictures `docs/master-plan/5.2-*.jpg`.)
  > Finish Conquest as already planned in HANDOFF.md: posts, tickets, owned doorstep posts, respawn at owned posts, the ticket HUD and post visuals.

- [x] **5.3 Troops, towers and bases** (done 9 Dec 2026: soldiers marching to the same place form squads and walk in a wedge behind a leader who waits for stragglers; about half the squads swing wide and come in on a flank; in Conquest two soldiers stay on each post their side takes, sides raid enemy gates in waves, and one defender guards each gate. Each element has its own tower type (Fire brazier and Earth catapult lob shots with a landing ring on the ground; Water ice spring and Air gale spire fire fast bolts), every tower's crystal glows and sounds before it fires, and shots fly where you were heading instead of homing in, so they can be dodged. Each gate now has two of its element's towers. Pictures `docs/master-plan/5.3-*.jpg`.)
  > Make troops march in formations, flank and hold posts. Towers fire element shots with telegraphs (a glow or wind-up before firing) so players can dodge. The base core is defended by its element's tower types.

- [x] **5.4 Classes** (done 9 Dec 2026: ASK TIM built as recommended, logged under "Decisions Tim can change". A "Your class" row in the match setup: Samurai (soldier), Vanguard (heavy), Shinobi (scout), Taishō (officer). A class changes health, speed, sword damage, tempo and reach, plus one passive; no new buttons. Bot soldiers come in a mix of all four. Pictures `docs/master-plan/5.4-setup-*.jpg`.)
  > Add Battlefront-style classes as planned (soldier, heavy, scout, officer), each with its own role, scaled to the game's units. ASK TIM to approve the class list and numbers.

- [x] **5.5 Match flow** (done 9 Dec 2026: a 3-2-1 "Hajime!" countdown before each match (camera free, fight frozen); a pause menu (P or Esc, or the II button; Resume / Restart / Change setup / Settings / Quit), which also comes up by itself when you switch tabs or the mouse lock is lost; end screens per mode with a match record (Conquest: posts taken and tickets left; Siege: cores broken and ore) and Play again / Change setup / Main menu; settings in four tabs (Sound / Controls / Display / Access) with new camera distance, field of view, HUD size and colour-blind-safe team colours. Key rebinding, touch layout and gamepad are left for Phase 6, which is changing the controls. Pictures `docs/master-plan/5.5-*.jpg`.)
  > A countdown before the match, per-mode victory and defeat screens with stats, Play again, a pause menu, and the complete settings (the 7 Modes & Settings stages in HANDOFF.md).

- [x] **5.6 Online and offline** (done 9 Dec 2026: offline vs bots checked with no internet (after one online visit, a full match runs from the saved files; `tools/shots/offline.cjs`, picture `docs/master-plan/5.6-offline.jpg`). The online plan is in `docs/online-plan.md`. ASK TIM: nothing online built; the recommendation is logged under "Decisions Tim can change".)
  > Offline vs bots works with no internet. Plan online play (who hosts, how fights sync). ASK TIM before building anything online.

---

## Phase 6 — Attacks and moves (the full move list)

Every move needs, in this order: an animation with anticipation → strike → follow-through → recovery; a hitbox that matches what you see; sound (Phase 4); realistic effects; hit reactions on the target; and a balance check (keep the combo damage-per-second test passing). Each step below covers one element, done as one step per element.

### Realistic element effects (use for every move)
- **Fire:** layered flame — a white-yellow core, an orange body and dark-red tips that break into grey smoke; heat-haze distortion; embers with gravity and drift; a real light that flickers onto nearby armour and ground; sparks on impact; scorch marks that fade after 8 s; grass catches small flames briefly.
- **Water:** clear blue-green water with a bright fresnel edge and white foam where it moves fastest; fine spray and mist; droplets that fall and splash; the ground darkens where it lands (a wet decal fading over 10 s); targets drip after being hit. **Ice:** translucent with white frost edges; shatters into shards that tumble and glint.
- **Earth:** real rock chunks with scanned rock textures, torn out of the actual ground leaving a crater decal; brown-grey dust clouds that roll and settle; pebbles that bounce; ground cracks; heavy camera shake scaled by distance.
- **Air:** mostly invisible — shown through what it moves: distortion ripples, dust and leaves swept along, grass flattened in a moving wave, cloth and hair blown, and faint white streak lines on the fastest moves only.

### Move list (keep the current controls: tap Strike = combo; hold Strike to charge, release to bend, with the held direction choosing the move as in `bend.ts`; E / right-click = Art; hold Jump in the air = flight)

- [x] **6.1 Fire — quick, aggressive, lunging** (done 9 Dec 2026, ahead of 5.2-5.6 at Tim's request: ember trail, edge sparks, glowing thrust and a real ring of flame on the combo; fireballs with flame, smoke, embers, heat shimmer and a flickering light; impacts with a flash, sparks and scorch marks that fade by 8 s; a rolling ring of flame; the meteor's glowing crater and ember shockwave; grass catching; fire hits heat the armour and make the target flinch. Picture `docs/master-plan/6.1-fire.jpg`.)
  > 1. **Combo 1, diagonal cut:** a fast lunge with the blade leaving a thin ember trail. 2. **Combo 2, reverse diagonal:** the hips snap back and the blade sparks at the edge. 3. **Combo 3, long thrust:** a forward step with the blade glowing orange on the tip. 4. **Finisher, full spin:** a 360° cut releasing a ring of flame at waist height that scorches the grass. **Bends:** **Fireball:** a punch that throws a roaring fireball with heat haze and a smoke trail, exploding with a light flash, embers and a scorch mark. **Fan of 3:** a sweeping arm that sends three smaller fire bolts in a fan. **Ring of flame:** a stomp and both fists down, a flame ring rolling outward along the ground. **Meteor (air):** a dive with a burning fist, the impact crater glowing, a shockwave of embers. **Flight:** jets (Phase 2.7). **Hit reaction:** the target's armour glows hot for a moment and they flinch back from the heat.

- [x] **6.2 Water — curved, flowing** (done 9 Dec 2026: a thin water ribbon follows the blade, curls over on the backhand, drops fly off the crescent, and the low sweep sends a curling 130° wave along the ground that leaves it wet; the water blast gathers water out of the ground and air, flies as a wobbling sphere and splashes hard with spray, mist and a wet patch; the jet trails mist and cuts a wet line; the tidal wave rolls out all round, tallest in front, foaming at the crest and leaving everything wet; the ice spear flies point-first and shatters into tumbling, glinting shards; water hits soak the target (dripping, darker and glossier cloth, a short slow) and ice leaves frost on the armour. Wet ground fades over 10 s. Picture `docs/master-plan/6.2-water.jpg`.)
  > 1. **Combo 1, horizontal:** a flowing cut with a thin water ribbon following the blade. 2. **Combo 2, backhand:** the body turns through, the ribbon curling. 3. **Combo 3, crescent overhead:** a high arc with droplets flung off the blade. 4. **Finisher, low sweep:** a 130° sweep sending a low wave along the ground that slows targets, with wet ground left behind. **Bends:** **Water blast:** water pulled from the ground or air into a sphere and pushed out, splashing hard with spray and a wet decal. **Piercing jet:** a thin high-pressure jet with mist and a hiss, cutting a wet line along the ground. **Tidal wave:** both arms lift a curling wave that rolls forward, foaming at the crest and leaving everything wet. **Ice spear (air):** water freezes mid-air into a spear that shatters into shards on impact. **Flight:** water spout (Phase 2.7). **Hit reaction:** the target is soaked (dripping, darker cloth) and slowed, with frost on armour edges when hit by ice.

- [x] **6.3 Earth — slow, heavy, wide** (done 9 Dec 2026: the chop cracks the ground, the wide swing kicks up dust, the rising cut flicks pebbles up, the slam bursts a ring of rock spikes round you with a crater, rock chunks and a dust cloud; rocks are real rock now (the scanned rock texture on lumpy shapes); the rock throw tears its rock out of the ground leaving a crater and breaks into tumbling chunks where it lands; the boulder throws dust and chips and presses the grass as it rolls, and crumbles at the end; the stone wall rises out of the ground in five rock segments, middle first, and crumbles into rubble when it goes; the rock drop leaves a big crater; camera shake from every earth impact fades with distance from you; earth hits stagger the target briefly with dust bursting off them (and the knockback skid leaves drag marks). Cracks and craters fade by 14 s. Picture `docs/master-plan/6.3-earth.jpg`.)
  > 1. **Combo 1, overhead chop:** a slow, heavy swing that cracks the ground on contact. 2. **Combo 2, wide horizontal:** a full-body swing with dust kicked up. 3. **Combo 3, rising cut:** an upward cut that flicks pebbles into the air. 4. **Finisher, ground slam:** both hands bring the sword down; a ring of rock spikes bursts up around the player, with a big dust cloud and camera shake. **Bends:** **Rock throw:** a stomp tears a boulder from the ground (leaving a crater) and a punch throws it, breaking into chunks on impact. **Rolling boulder:** a forward push sends a boulder rolling, crushing grass and bouncing over hills. **Stone wall:** both fists up raise a wall that rises in segments with dust and stays for its time, then crumbles. **Rock drop (air):** a dive hammering rocks down, with a crater and debris. **Flight:** pillar launch + rock slab surf (Phase 2.7). **Hit reaction:** a heavy stagger, dust bursting off the target, a knockback skid with drag marks.

- [x] **6.4 Air — fastest, lightest** (done 9 Dec 2026: air is shown by what it moves. The quick cuts leave a faint white streak along the blade (clearer on the dash and the rising cut), the return cut puffs grass bits and dust, the dash leaves a wind trail of dust and pressed grass, the rising cut lifts you in a spiral of leaves; the air blast and wind blade bend the picture round them as they fly (a new ripple in the screen pass), press the grass and sweep dust and leaves along, and the wind blade cuts grass bits; the blast bursts in a ring of bent air; the escape gust and the air slam send a ring of bent air and a wave of flattened grass rolling out, with dust and leaves; air hits throw leaves and dust off the target, whip their hair and hanging armour, and strong hits lift them off their feet. Picture `docs/master-plan/6.4-air.jpg`.)
  > 1. **Combo 1, quick cut:** almost no wind-up, a faint wind streak along the blade. 2. **Combo 2, quick cut back:** an instant return with a puff of grass and dust. 3. **Combo 3, lunging thrust:** a long dash forward with a wind trail. 4. **Finisher, rising cut:** launches the player about 1 m up in a spiral of leaves; the player keeps the double jump and air dash. **Bends:** **Air blast:** an open palm pushes a ball of pressure that ripples the air, flattens grass and knocks back. **Wind blade:** a slicing arm throws a crescent of compressed air, shown by distortion and cut grass along its path. **Escape gust:** a burst behind the player with a dust ring, launching them away. **Air slam (air):** a dive with a shockwave ring that flattens the grass in a circle. **Flight:** glider (Phase 2.7). **Hit reaction:** the target is knocked off balance, cloth and hair whipping, and lifted slightly off the ground on strong hits.

- [x] **6.5 Arts (E / right-click) and ultimates** (done 9 Dec 2026: ASK TIM built as recommended, no separate ultimates; logged under "Decisions Tim can change". Every Art now has a short wind-up with a warning ring on the ground (a cone for Air's Gale) that brightens up to the hit, so foes can step out, block or parry, and bots answer it like a sword swing; Cinder Burst rolls a ring of flame out with a flash, smoke and a scorched ring; Undertow sends a wave out all round; Gale sends a wall of bent air forward, flattening the grass with dust and leaves; Bulwark cracks the ground before the stone wall rises. The first Art of each match swings the camera round to the front for about a second (looking around or striking skips it; off with Reduce Motion). Picture `docs/master-plan/6.5-arts.jpg`.)
  > Review each element's existing Art and make it a showpiece with realistic effects, a 1-second cinematic camera moment the first time each match (skippable), and clear counterplay. ASK TIM whether to add a separate ultimate move per element; if yes, propose one each with sketches.

- [x] **6.6 Hit reactions and finishers polish** (done 9 Dec 2026: a clean hit makes the body flinch away from the side it came from (front, back, left or right), captains and soldiers alike; a hard hit (knockback 22 or more: Air's Gale, a charged air blast, heavy finishers) knocks the target down, they lie a moment and get up (1.5 s in all, then 1.5 s before they can be floored again); a sword cut that is blocked bounces the attacker's blade back and staggers them for 0.16 s; the blow that wins the match plays in slow motion for about a second while the camera closes in on it (not with Reduce Motion). Picture `docs/master-plan/6.6-reactions.jpg`.)
  > Directional hit reactions (from the front, back, left and right), knockdowns with a get-up, a blocked-hit recoil, and a brief slow-motion close-up on the last-core kill or the match-winning blow (respecting Reduce Motion).

## Phase 7 — Element signature moves and beyond

Ideas from Tim turned into steps. Same rules as Phase 6: anticipation, a hitbox that matches the picture, sound, realistic effects, hit reactions, and a balance check.

- [x] **7.1 Element signature moves** (done 9 Dec 2026, Tim's idea: one big move per element that you cycle to with a button. **Swap** (R, or the Swap button on the phone) switches the element button between the Art and the signature move; the signature moves run on a new **Energy** bar (100, refills 16 a second after 0.8 s of rest) shown in the Art row. **Fire, Flamethrower:** hold the button and a roaring stream of flame pours from the hands, white-yellow at the hands to orange and red with smoke and falling embers at its end, lighting the ground, shimmering with heat and scorching the grass, burning anyone in front until you let go or the Energy runs out. **Water, Water Whip:** a long tube of real water (the 6.2 water look) lashes from right to left, throwing drops and spray and wetting the ground, pulling anyone it catches toward you and slowing them. **Earth, Fissure:** a stomp with a crater and shake, then a crack races along the ground (cracks, dust, chips, pressed grass), bending after the nearest foe in front if they move, and a rock spike bursts up under them with rock chunks and a dust cloud, throwing them into the air. **Air, Tornado:** a dusty, spinning funnel with rocks whirling round it sets off ahead and follows the nearest foe for 4.5 s, bending the air, flattening the grass and whirling up dust and leaves, pulling in, lifting and battering anyone it catches. The spike and the tornado cannot be blocked (they come from below and all round); the flame and the whip can. Picture `docs/master-plan/7.1-signatures.jpg`.)

- [x] **7.2 Controller support** (done 9 Dec 2026, for playing on a PC or Mac with an Xbox, PlayStation or other standard controller: left stick runs (full push or a click sprints), right stick looks with a fine-to-fast curve, A jump, B dodge, X / RT strike, Y / RB element (hold Y for the flamethrower), LB swap, LT block and parry, D-pad up summon, down build (left wall, right tower, X places in front of you), Menu pauses. Menus, the match setup, pause, settings and the how-to-play card work with the D-pad or stick, A and B, with a gold highlight on the chosen button; left and right change sliders. The controller rumbles where phones vibrate. Hints and the how-to-play card show controller help when one is plugged in. Picture `docs/master-plan/7.2-controller.jpg`.)

---

## Done log

Tick the boxes above and add the date and the HANDOFF.md entry name here when a phase is finished.

- Phase 1:
- Phase 2:
- Phase 3:
- Phase 4:
- Phase 5:
- Phase 6:

## Decisions Tim can change

(Claude adds each ASK TIM choice here: the step, what was chosen, the other options, and where their screenshots are.)

- **1.4 Hair tie: kept the high topknot.** Why: it is the samurai look the captains already have, it can never fall over the face in a fight, and its tail now sways on a spring. Pictures: `docs/master-plan/1.4-face-day.jpg` (side and back views). **Other option: a low tie** (hair gathered at the nape, longer tail down the back). That means new hair in the model, so it is a Character Forge rebuild on the Mac; the game side (the `hair_tail` spring bone) finds the tie by itself and will work with either. I could not render the low tie here because the hair would need to be modelled first. To switch: say "use the low tie" in a Mac session.

- **2.4 Double jump: Fire and Earth flip, Water and Air twist.** Why: a tucked forward flip is explosive and powerful (Fire's burst, Earth's weight driving forward), a twist turns about the body like a whirlpool or a whirlwind (Water, Air), so each element moves the way it fights. Pictures: `docs/master-plan/2.4-jumps.jpg` (rows 1-4 show all four). **Other options:** everyone flips, everyone twists, or any other mix. To switch: change `DOUBLE_JUMP` at the top of `src/game/captain.ts` (one word per element), or say e.g. "make Earth twist".

- **3.1 Time of day: late afternoon gold.** Why: a warm low sun gives long shadows, warm rim light on the armour and a blue-to-amber sky, which matches the samurai-film look best. It keeps colours readable for play, and the autumn maples glow in it. Pictures: `docs/master-plan/3.1-time-of-day-options.jpg` (the three options from the same five camera spots: wide field, captain in grass, base gate, forest edge, lava pool). **Other options:** Dawn mist (a pale sun on the other side, a pink horizon, thick low mist: very atmospheric, but it hides the far field) and Overcast dusk (a heavy cloud deck with the last red light: moody but darker). **To switch:** any player can pick one in Settings, "Time of day". To change the default, change `DEFAULT_TIME` in `src/game/sky.ts`, or say e.g. "make dusk the default".

- **3.5 Bases: four small new obstacles behind the bases.** The walls, gates, cores, spawns and towers are exactly where they were. New solid things stand only behind each base, outside the wall, at least 20 m from every spawn and tower point, with a 2 m path left behind the wall: three bamboo groves at Earth, the forge at Fire, the pagoda at Air and the waterfall rocks at Water. Why: a landmark you can walk through looks fake. Pictures: `docs/master-plan/3.5-earth.jpg`, `3.5-fire.jpg`, `3.5-air.jpg`, `3.5-water.jpg` (before on the left, after on the right). **Other options:** make them walk-through (no collision), or move them further out. Also not done: Air's base is on the same height as the others ("high ground" would change the terrain and the fights), and Water uses the existing lagoon as its moat. **To switch:** the places and sizes are in `landmarks()` in `src/game/base-plan.ts`; to make them walk-through, say "no collision on the base landmarks".

- **3.7 Weather: built it, Clear by default.** The plan said to ask before starting. In autonomous mode I built it, because rain changes the whole mood of the map for very little cost, but left **Clear** as the default so the game looks exactly as before unless a player picks Rain or Random in the match setup (Random gives rain 40% of the time). Ash falls round the Fire base in every weather, because the base is always burning. Pictures: `docs/master-plan/3.7-weather.jpg` (each row: before this step, clear now, rain now). **Other options:** remove weather (say "take weather out"); make Random or Rain the default (`DEFAULT_WEATHER` in `src/game/weather.ts`); change how often Random rains (`RANDOM_RAIN`); ash only when it rains; heavier or lighter rain (`RAIN.drops`).

- **4.2 Footsteps: which ground sounds like what.** Inside each base's wall ring the floor has the base's own sound: lava rock at Fire, stone at Earth and Water, **wooden decks at Air** (the pagoda base; nowhere else on the map is wood). Roads and steep slopes are dirt, steep ridge sides are stone, the ring round each lava pool is crunchy lava rock, ice sounds like stone, the lagoon splashes, everything else is grass. Sound sample: `docs/master-plan/4.2-footsteps.mp3` (boosted for listening). **Other options:** stone at Air too, or wood on the Earth terraces. **To switch:** `FOOT.baseFloor` in `src/game/footsteps.ts`.

- **4.5 Music: a small traditional Japanese ensemble.** Drone (a soft reed-organ pad), koto (plucked zither), shakuhachi (bamboo flute, with the breathy scoop into each note), shime-daiko (small high drum) and taiko (big drums), all in the "in" scale on D (D, E-flat, G, A, C), which is the classic Japanese minor sound. Exploring: drone and a sparse koto, a distant flute now and then. A fight near you brings in the taiko, then the shime and the flute's phrases, and the beat speeds up (from about 71 to 100 beats a minute). Winning lifts the koto and flute higher; losing drops them and darkens the drone; the last enemy core adds the heavier drum pattern. Fire plays a little faster, Earth a little slower. Samples (not boosted, as loud as in the game): `docs/master-plan/4.5-music-calm.mp3` (26 s exploring by the lagoon, with the ambience) and `docs/master-plan/4.5-music-battle.mp3` (30 s: exploring, then a fight starts at 5 s, winning at 12 s, last enemy core at 19 s, losing at 24 s); picture `4.5-music.jpg`. **Other options:** (B) cinematic hybrid: the same drums under a string-and-brass orchestra, bigger and more like a film trailer but less distinctive and harder to make sound good from synthesized instruments; (C) ambient only: no tunes, just drones and drums that swell in fights, so the world sounds carry more. **To switch:** the notes and patterns are in `src/game/score.ts` (`KOTO_FIGURES`, `FLUTE_PHRASES`, `TAIKO`, tempo in `SCORE`), the instrument sounds in `src/game/music.ts`; or say e.g. "try the orchestral music" or "less melody, more drums".

- **5.2 Conquest numbers: 60 tickets per bastion, gates at 72% of the way out.** A team gets 60 tickets for each bastion on it (so 120 in 2 v 2; in 1 v 3 you have 60 against 180). One ticket per death; a team holding fewer posts than the leader loses 1 ticket every 6 s. In test runs a free-for-all lost about 30 tickets per team in 5 minutes, so a match lasts roughly 10-12 minutes. Gate posts stand about 41 m in front of each bastion, on open ground, so defenders can reach them quickly but attackers do not have to break into the base. A third of the bots are "raiders" that go for an enemy gate instead of the crowded centre. Pictures: `docs/master-plan/5.2-gate.jpg`, `5.2-centre.jpg`. **Other options:** more tickets for longer matches (100 per bastion made about 20-minute matches), gates right at the base wall (hard to take), or no gate posts (just the centre and three field posts). **To switch:** `POSTS.ticketsPerBastion` in `src/game/posts.ts`; `CONQUEST.doorstep` and `raidPull` in `src/game/conquest.ts`; or say e.g. "make Conquest matches longer".

- **5.4 Classes: four samurai roles, numbers and one passive each, no new buttons.** The plan named soldier, heavy, scout and officer; the earlier AI draft had rifle troopers, medics and engineers, which do not fit a sword-and-element game, so I made samurai versions:
  - **Samurai** (soldier): the element's numbers unchanged. Passive *Steady*: starts healing 30% sooner after a hit.
  - **Vanguard** (heavy): 35% more health, 13% slower, swords hit 18% harder but swing 18% slower, 0.35 m more reach, knocks foes back 40% further. Passive *Unshaken*: takes half the knockback. Dodges recover 25% slower. A little bigger.
  - **Shinobi** (scout): 22% less health, 16% faster, swings 15% quicker for 10% less damage, a bit less reach. Passive *Quick feet*: dodges come back a third sooner. Takes a bit more knockback. A little smaller.
  - **Taishō** (officer): 5% more health, 5% less damage. Passive *Command*: allies within 10 m hit 12% harder and heal 2 health a second out of a fight; your summons cost a quarter less (26 ore instead of 35).

  Bot soldiers are 45% Samurai, 20% Vanguard, 25% Shinobi and 10% Taishō. Why no ability buttons: the full move list is Phase 6 (being done in another chat), and the phone screen is already full of buttons; a class that changes how you fight is enough for now. Pictures: `docs/master-plan/5.4-setup-phone.jpg`, `5.4-setup-desktop.jpg`. **Other options:** (B) give each class one ability on a new button (Vanguard ground slam, Shinobi smoke-bomb vanish, Taishō rally banner, Samurai focus strike); (C) class-specific weapons (Vanguard naginata, Shinobi twin short blades), which needs new animations; (D) the AI draft's five rifle-era classes rescaled (does not fit the setting). Also possible: let bots be all Samurai like before. **To switch:** the numbers are `CLASSES` and `BOT_MIX` in `src/game/classes.ts`; or say e.g. "make the Vanguard tougher" or "add class abilities".

- **5.3 Towers: two per gate at 60% each, shots that can be dodged.** Each bastion's gate has two towers of its element (left and right of the gate), each hitting for 60% of a full tower, so the gate is about 1.2 times as dangerous as the old single tower. Every tower winds up before it fires (Water 0.6 s, Air 0.45 s, Fire 0.85 s, Earth 1.1 s), and shots fly to where the target was heading instead of chasing it, so a sidestep or roll at the right moment dodges them. Pictures: `docs/master-plan/5.3-towers.jpg`, `5.3-windup.jpg`. **Other options:** one tower per gate at full strength (as before); homing shots again (no dodging, steadier damage); a longer wind-up (easier). **To switch:** `STARTER_DAMAGE`, `TOWERS` (wind-up, damage, speed) in `src/game/towers.ts`; the second tower is `towers` in `layoutOf` (`src/game/elements.ts`); or say e.g. "one tower per gate".

- **5.1 Bot difficulty: Samurai by default,** with Recruit and Shogun in the match setup ("Enemy skill"). Why: Samurai bots guard and dodge sometimes, so fights feel like duels without being frustrating; new players can pick Recruit. **Other options:** make Recruit the default (gentler first match), or put the difficulty in Settings instead of the match setup. **To switch:** `DEFAULT_DIFFICULTY` in `src/game/bot-skill.ts`, or say e.g. "make Recruit the default".

- **6.2 Water: three small gameplay touches.** (1) The **water blast now takes 0.22 s to throw** (was 0.1 s), so you can see water gather into your hands first; the other three water bends are unchanged. (2) **Any water hit slows the target a little** (0.35 s), because the plan says a soaked target is slowed; before, only the blast, jet, tidal wave, ice spear and the finisher slowed. (3) The finisher's wave is **drawn** 130° wide as the plan says, but its **hit area is unchanged** (wider), so the combo plays exactly as before. Options: set the blast's `windup` back to 0.1 in `bend.ts`; set `WATER.soak.slow` to 0 in `water-fx.ts`; or narrow the finisher's hit to match the wave (`minDot` about 0.42 for the `sweep` in `combo.ts`, a little harder to land).

- **6.5 Ultimates: no separate ultimate move for now; the Art is the big move.** Each element's Art (E / right mouse) was made the showpiece instead: a short wind-up you can see (a warning ring on the ground, or a cone for Air's Gale), a big effect, and a one-second camera moment the first time you use it each match (skipped by looking around or striking; never with Reduce Motion on). Why: the phone screen already has eight buttons; a ninth for a move you use once a minute would crowd it, and a bigger, rarer Art gives the same "big moment" with nothing new to learn. Counterplay for each Art (also in `src/game/art-fx.ts`): Fire's Cinder Burst and Water's Undertow show their ring for 0.4-0.45 s, so step or roll out, or block (a block also stops the burn or the slow); Air's Gale only blows forward, so step aside or block to keep your feet; Earth's Bulwark is a wall with health that falls after its time, so go round it or break it. Bots get the same warning as a sword swing, so they block, parry or roll out. **Other options:** (a) **one ultimate per element**, charged by fighting (a bar that fills from hits and kills, about once a match), on a long-press of the Art button so no new button is needed: Fire *Phoenix Dive* (leap up and crash down in a burning crater), Water *Maelstrom* (a whirlpool that pulls foes in for 3 s), Earth *Mountain's Fall* (a ring of huge rock spikes that rise and stay as cover for 8 s), Air *Typhoon* (a moving tornado that lifts and throws everyone it crosses). (b) An ultimate on its own button for desktop only. (c) Make each Art stronger the longer you go without using it. Tell Claude "build ultimates" for (a).

- **5.5 Colour-blind team colours: a choice in Settings, not the default.** Settings → Access → "Team colours": **Element colours** (default, as before) or **Colour-blind safe** (the Okabe-Ito set: Fire vermillion, Water blue, Earth yellow, Air pink-purple). The safe set changes the HUD chips, the post diamonds, the radar and the post banners; armour and bases keep their element look. A test checks that under red-green colour blindness every pair of teams is further apart in the safe set than in the element set (Air and Water were the closest pair). Picture: `docs/master-plan/5.5-settings.jpg` (bottom row). **Other options:** make the safe set the default; also recolour armour (needs new armour tints, a bigger job); add shapes (each team's mark a different shape) on the radar. **To switch:** the colours are `SAFE` in `src/game/palette.ts`; the default is `teamColors` in `DEFAULTS` in `src/game/settings.ts`.

- **5.6 Online play: nothing built; recommended plan is co-op with one phone hosting, after Phase 6.** The full plan, with a table of the options, is in `docs/online-plan.md`. Why: the fight code still runs mixed with the drawing, Phase 6 is changing the moves, and every online option needs at least one account (matchmaking and a relay server) that only Tim can make. The recommended later plan: friends together vs bots (2-4 players), one player's phone runs the fight, the others join with a room code (WebRTC), the host decides every hit. **Other options:** a game server (fairer and bigger matches, but a monthly bill and upkeep); a ready-made service such as Photon (quick to start, tied to that company, paid past a small free tier); stay offline for good. **To choose:** say e.g. "plan co-op online", "use a server" or "stay offline".

## Ideas for later

(Tim or Claude add new features here. When the six phases are done, turn these into Phase 7 steps in the same format and keep going.)

(The six phases are done, 9 Dec 2026. Tim's signature-move idea became Phase 7 step 7.1. Add more ideas here and say "continue the master plan".)
