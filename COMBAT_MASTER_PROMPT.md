ELEMENTAL BASTIONS COMBAT DEPTH: MASTER PROMPT FOR CLAUDE CODE
(Paste this whole thing in one go. It is one complete prompt. Do not ask me to split it.)
Written Dec 11, 2026 by Jarvis for Tim Campbell. Repo: https://github.com/Timothy192001/elemental-bastions (public).

WHO I AM AND HOW TO TALK TO ME
I am Tim. I do not write code. I direct you and check the results on my phone. Explain things in plain English, short sentences. After every step give me 3 lines: what changed, how to try it, anything I must decide. Do not ask me technical questions. Where this prompt says PICK, choose the option you recommend, build it, and list the other options under "Decisions Tim can change" in COMBAT_PROGRESS.md.

THE GOAL
Make the fighting in Elemental Bastions as deep and fun as the best samurai, ninja and fighting games, while staying simple on a phone. We borrow MECHANICS ONLY (timing windows, meters, structure) from Sekiro, Ghost of Tsushima, Ghost of Yotei, Nioh 2, Nine Sols, Wo Long, Sifu, Absolver, For Honor, Ninja Gaiden, Shinobi, Naruto Ultimate Ninja Storm, Mortal Kombat 1, Tekken 8, Street Fighter 6, Super Smash Bros. and Genshin Impact. Never copy names, characters, art, sounds, UI layouts or text from any of them, and never use any name or term from Avatar or Star Wars. All names below are original.

WHAT THE GAME IS TODAY (read CLAUDE.md and HANDOFF.md; they are the truth, this is a summary)
- Phone-first single-player browser game: Vite 6 + TypeScript 5.7 strict + Three.js 0.170, static site, PWA. No physics engine. Pure rule modules with node tests (*.test.ts listed in the package.json "test" script). Test hook window.__bastions (advanceSim steps at 1/30 s, hold, act, warp, pinCamera ...). Picture scripts in tools/shots/ (Playwright).
- Battlefront-style: four walled cities (Fire Ashmark, Water Tidecrest, Earth Stoneward, Air Galehorn) with cores; modes siege, conquest, stand (Last Stand vs the Hollow Legion), assault (Fortress Siege). Maps: bastions, ruined-plain, hollow-citadel (Kagami Caldera is being built on branch look-and-move).
- Fighters punch, kick and bend BARE-HANDED (no swords since 8.1). Captains are rigged GLBs with Kata_* clips (captain.ts, move-anim.ts).
- Combat that ALREADY EXISTS (build on it, do not rebuild it):
  - combo.ts: tap Punch = per-element 4-hit combo (COMBOS: Earth hitAt 0.30 s, Fire 0.17, Air 0.13, Water 0.20; grace 0.28 s; finisherRecover 0.32 s). Bots do NOT use combos yet (single swing).
  - guard.ts: hold block = 65 deg front arc, 20% damage / 35% knock through; parry window 0.18 s after the press; parryRetry 0.45 s; parried attacker staggered 0.75 s; riposte 0.5.
  - move.ts: tap dodge = sidestep, hold = roll (early i-frames), dash 0.28 s, double jump, flight, ground pound.
  - bend.ts: hold Punch to charge, release to bend (neutral / forward / back / air move per element).
  - signature.ts Energy (max 100, regen 16/s after 0.8 s); signature moves; techniques.ts (2 per element); kit.ts skill button (Bending Wall, control: Lightning / Ice Prison / Earth Pillar / Updraft, utility, Art).
  - hurt.ts (hit weight, stagger at weight 1, 0.8-1.05 s, 1.6 s stagger guard), react.ts (flinch, knockdown at knock 22: fall 0.45 / lie 0.35 / rise 0.7 / guard 1.5; match-winning slow-mo 0.25x for 1.1 s), feel.ts (hit-stop, shake), sim.ts strikeFor / resist (Fire burn 3.2 s, Water slow 2.3 s, Air knock 14, Earth x1.4 vs structures; Earth takes x0.78; Fire immune to burn; Water immune to slow).
  - classes.ts samurai / vanguard / shinobi / taisho; bot-skill.ts recruit / samurai / shogun; legion.ts raider / slinger / brute / warlord (+ warlord-bar.ts); heroes.ts Homura / Mizuki / Iwao / Hayate / Kanade (Harmonist); storm.ts Harmony Storm (Harmonist-only super).
  - Burn / soak / frost / gust timers already live on every Fighter (burnT, soakT, frostT, gustT): reuse them for element auras.
- Controls today. Keyboard: J / click punch (hold = charge bend), K block, C dodge, Q dash, Space jump, E / right mouse attack move, R swap, F skill, T swap skill, G storm. Controller: X or RT punch, A jump, B dodge, LT block, RB dash, Y attack move, LB swap, D-pad up skill, D-pad down swap skill, R3 storm. Phone "Simple controls" (3 buttons, touch-gesture.ts: swipe 22 px, hold 0.1 s): Punch (tap / hold), Element (tap / hold, swipe up / down to change move), Jump (tap / hold = jump / fly, swipe left / right = dodge, up = dash, down = block, a well-timed one parries).

ANOTHER CHAT IS WORKING ON THIS REPO (READ THIS)
- Branch `look-and-move` runs a 100-step look and movement plan (ELEMENTAL_BASTIONS_MASTER_PLAN.md, PROGRESS.md on that branch). About 21 steps were done on Dec 11 and a Claude Code chat may still be active there. It owns: lock-on and fight stance (lockon.ts, Steps 37-41: target pick 18 m, switch, drop at 24 m, auto stance in 6 m / out 8 m, step-in up to 2.5 m), dodge direction in fight stance (Step 49), camera and shake (camera.ts, Step 52 stackTrauma), bot movement (Step 53, BOT_MOVE in bot-skill.ts), crowd flow (squad.ts), traverse.ts, smooth.ts, see-through.ts, the Kagami Caldera map, and all look work.
- A realism prompt may also be running on branch `realism-assets` (assets, Quaternius animation clips, crowd art).
- This prompt adds COMBAT RULES ONLY. Never write a competing lock-on, camera, movement curve or art pass. If you need a target, use the adapter in Step 3. If you need a clip, map an existing Kata_* clip or ask realism-assets' clips through move-anim.ts tables.

RULES YOU MUST FOLLOW (every step)
1. FIRST COMMANDS, NOW: `git checkout main && git pull --rebase origin main && git fetch --all --prune && git log --oneline -15`. Then create the branch: `git checkout -b combat-depth` (if it already exists on origin: `git checkout combat-depth && git pull --rebase origin combat-depth`).
2. BEFORE EVERY PHASE (and before any step that edits game.ts, captain.ts, input.ts, settings.ts or package.json): `git fetch --all --prune`, `git pull --rebase origin combat-depth` (if pushed), then read the other chats' newest state WITHOUT checking them out: `git show origin/look-and-move:PROGRESS.md | head -140`, `git show origin/look-and-move:HANDOFF.md | head -120`, and `git log --oneline -5 origin/realism-assets` (skip if missing). If main moved (`git log combat-depth..origin/main --oneline` is not empty) merge it in: `git merge origin/main`. If a merge conflicts in a file another chat owns, keep THEIR version and redo your change on top in the smallest way. If you cannot resolve it cleanly, stop and tell me in plain English.
3. COLLISION CHECK before editing any existing file: `git diff --stat origin/main origin/look-and-move -- <file>`. If that branch changed the file, keep your edit small, append-only where you can, wrapped in comments `// combat-depth <step>: ...`, and note it in the commit message. Put new logic in NEW files (list below). In COMBAT_PROGRESS.md keep an OVERLAP TABLE: each of my steps, the look-and-move steps that touch the same thing, and their status there.
4. ONE STEP AT A TIME, in order. Do all sub-steps, run the checks, update COMBAT_PROGRESS.md and HANDOFF.md (short dated entry, newest first) and CLAUDE.md's file map, then commit with the message `Combat N: <title>` and push the BRANCH: `git push -u origin combat-depth`. Pushing a branch publishes nothing.
5. CHECKS before a step counts as done: `npx tsc --noEmit` exits 0; `npm test` exits 0; `npm run build` exits 0; the game starts with no console errors on every map (after the build: tools/shots/boot.cjs with `START=1 MAP=bastions MODE=siege`, `START=1 MAP=ruined-plain MODE=stand`, `START=1 MAP=hollow-citadel MODE=assault`, plus `MODE=duel` once Step 34 exists). Paste the last lines of each command's output in your reply.
6. NEVER MERGE TO MAIN AND NEVER PUSH MAIN ON YOUR OWN. A push to main publishes the live game automatically (GitHub Pages). Only I decide, by typing the word "deploy". When I type deploy (and only then): (a) `git fetch --all && git checkout combat-depth && git merge origin/main` and fix anything; (b) run `npx tsc --noEmit && npm test && npm run build` and the boot checks in rule 5; (c) run the phone check: build, `npx vite preview --outDir dist --port 47400 --host`, run tools/shots/boot.cjs and tools/shots/duel.cjs (Step 2) in phone emulation 844x390 with touch, and confirm 3 things in the output (match starts, the Surge / balance HUD fits the phone screen, one perfect parry and one Ending Strike happen in the scripted duel); (d) only if all pass: `git checkout main && git pull --rebase origin main && git merge --no-ff combat-depth`, bump VERSION in public/sw.js, commit, run tsc / test / build again, `git push origin main`; (e) give me the live link https://timothy192001.github.io/elemental-bastions/ and say "give it about 2 minutes, then close and reopen the game on your phone". Never merge look-and-move or realism-assets into main; only their own owner does that.
7. Never run netlify deploy or any deploy tool. Never change repo visibility or Pages settings. Never edit PROGRESS.md (that is look-and-move's file); this prompt uses COMBAT_PROGRESS.md.
8. PHONE BUDGET (from MASTER_PLAN.md): 60 fps on a mid-range phone at Medium, never below 30 in a full fight; <= 2,500 particles at Medium; every new effect has Low / Medium / High tied to perf.ts / settings.ts. Measure the busy fight (tools/shots/busy.cjs, docs/look/BUSY.md on main or on look-and-move) before and after any step that adds effects; if a step costs more than 1 ms per frame on Medium, cut it back.
9. Tuning numbers go in ONE exported table at the top of the file that uses them (like GUARD, COMBO_TUNING). Every number in this prompt is a starting value: keep it unless a test or playtest shows it is wrong, and write any change in COMBAT_PROGRESS.md with the reason.
10. Every pure rule module gets a *.test.ts next to it, added to the package.json test script. Keep pure modules pure (no DOM, no Three).
11. Phone-only judgement (feel, readability): mark the step NEEDS PHONE TEST with ONE line telling me exactly what to try. That counts as finished if all automated checks pass.
12. If a step is impossible as written, do the closest honest version, mark DONE (PARTIAL) with the reason, continue. Do not loop on the same failure more than 3 times.
13. Times are in SECONDS (the sim is not frame-locked). Where I give frames, they are at 60 fps (1 frame = 0.0167 s).
14. Every new move must be possible with: phone Simple controls, phone full controls, keyboard and mouse, and a controller. Every new HUD piece must fit 844x390 with safe-area insets. Respect Settings: Reduce motion (no camera cuts, no slow-mo below 0.6x), Cinematic (letterbox on supers only if on), colour-blind team colours.
15. Tasteful, not gory: no blood, no dismemberment. Finishers read through element effects (ash, frost, stone, wind) and a fall to the ground.
16. Bots must play by the same rules as the player (same windows, same meter), only their reaction time and choices change with difficulty (bot-skill.ts SKILL).

NEW FILES THIS PROMPT EXPECTS (all under src/game/, each with a test unless it is visuals or HUD)
balance.ts, evade.ts, heavy.ts, juggle.ts, assist.ts, aura.ts, affinity.ts, surge.ts, ultimate.ts, ultimate-run.ts, ultimate-visuals.ts, finisher.ts, peril.ts, tells.ts, rival.ts, standoff.ts, duel.ts, combat-target.ts, combat-run.ts (a CombatRunner like KitRunner, built in game.ts as this.combat, talking to the game through a small CombatHost), combat-hud.ts (`ebc-` CSS), duel-hud.ts (`ebd-` CSS). Scripts: tools/shots/duel.cjs, tools/shots/combat-lab.cjs. Doc: docs/combat/COMBAT.md (the move list and every number, plain English).

COMBAT_PROGRESS.md FORMAT (create in Step 1)
# Elemental Bastions combat depth progress
Prompt: COMBAT_MASTER_PROMPT.md   Branch: combat-depth
| Step | Title | Status | Commit | Note |
(one row per step 1-40)
Done: N/40
## Overlap table
## Decisions Tim can change
## Phone tests for Tim
Status is TODO, IN PROGRESS, DONE, DONE (PARTIAL), NEEDS PHONE TEST, or READY FOR DEPLOY (Step 40 only).

======================================================================
THE DESIGN (the source of truth for every step; copy it into docs/combat/COMBAT.md in Step 1)
======================================================================

D1. BALANCE (posture). From Sekiro posture, Sifu structure, Nioh Ki break.
- Every fighter has a Balance bar that FILLS as it takes pressure. Max: captain 100, hero / rival 120, crowd soldier 40, vanguard 60, Legion brute 110, warlord 240.
- Balance damage per clean hit: light punches Earth 12, Fire 9, Air 7, Water 9; heavies in D3. A BLOCKED hit puts 60% of its balance damage on the blocker (blocking is not free; Sifu / SF6 Drive drain). A normal parry: defender +4, attacker +30 (heavy hit parried: +45). A PERFECT parry: defender +0, attacker +50 (heavy: +70). Several parries within 1.2 s stack +25% each (Sekiro flurry rule).
- Recovery: starts 1.0 s after the last balance damage (enemies 0.6 s), 16 per second, x2 while holding block and not being hit (Sekiro), x0 while attacking or staggered. Scaled by health (Sekiro table): health >= 75%: 1.0, 50-75%: 0.66, 25-50%: 0.33, under 25%: 0.15. A fighter with low health is easier to break.
- BROKEN at full: captain 2.2 s, soldier 1.4 s, warlord / rival 2.6 s. A broken fighter cannot attack, block or dodge, plays a stagger-to-one-knee pose (Hit_Knockback slowed, then Kata_Horse hold), and shows the Ending mark (D9). Afterwards the bar resets to 50%.
- The player broken: 1.2 s, but after 0.5 s a dodge press does a safety roll (Sekiro) with 0.25 s i-frames.
- Hits on a broken fighter deal x1.5 health damage (soldiers) or allow the Ending Strike (captains).

D2. DEFENCE. From Sekiro, SF6 Drive Parry, For Honor, Smash, MK1 Flawless Block.
- Block (existing): unchanged arc and soak, but now drains Balance (D1). Chip: while blocking, element hits still leak 5% as burn / soak / frost time.
- Parry window, split into two parts (guard.ts): PERFECT = first 0.067 s (4 frames) after the press; NORMAL = 0.067-0.18 s. Too early still becomes a block (Sekiro rule: pressing early is safe).
- Anti-mash, replacing the hard parryRetry: each new press within 0.5 s of releasing block, without a parry in between, shrinks the next window by 0.05 s (min 0.04 s total, perfect part min 0.0). It resets after a successful parry or after 0.5 s with no new press.
- Perfect parry reward: hit-stop 0.10 s, world slow-mo 0.35x for 0.35 s (Reduce motion: 0.6x), a ringing chime and an element flash on the fists, attacker staggered 0.9 s (normal parry keeps 0.75 s), the next strike within 0.8 s is a RIPOSTE: +40% damage, +20 balance, cannot be blocked.
- Element parry flavour (Absolver defence styles): Earth ABSORB (a perfect parry also gives 0.6 s of hit armour); Fire SCORCH (a perfect parry sets the attacker burning 2 s); Air EVADE (Air's perfect-dodge window is 0.04 s longer instead, see D2b); Water REDIRECT (a perfect parry against a SHOT sends it back at the shooter at 1.2x speed; Water's whole parry window is +0.03 s).
D2b. EVASION (evade.ts). From Ghost of Tsushima perfect dodge, Sekiro Mikiri, Naruto substitution.
- Perfect dodge ("Mirage"): a dodge started 0.0-0.12 s before a hit would land (Air: 0.16 s) makes the attacker whiff, world slow-mo 0.4x for 0.5 s (Reduce motion 0.6x), leaves a faint element after-image, and the next attack within 0.8 s is a COUNTER: +50% damage, +30 balance.
- Read Counter (Mikiri-style): dodging FORWARD into a peril THRUST (D10) within its last 0.25 s steps onto the attacker's arm: no damage taken, attacker +60 balance, 0.6 s stagger.
- Shed Step (substitution): while in hit-stun (flinch or combo), press dodge: you leave an element husk (Earth: a rock statue that crumbles; Fire: an ember shell; Water: a splash that keeps your shape; Air: a whirl of leaves) and blink 4 m behind or beside the attacker with 0.3 s i-frames. 3 charges (pips under the health bar), one comes back every 12 s. Not while Broken. Bots: shogun uses it after the 3rd hit of a combo 50% of the time, samurai 20%, recruit never.

D3. OFFENCE (heavy.ts, juggle.ts). From Ghost of Tsushima heavy enders, For Honor light / heavy, MK1 strings, Tekken juggles, Ninja Gaiden Izuna Drop and Ultimate Technique, Smash direction + button.
- Light = the existing 4-hit combo, unchanged.
- HEAVY (new button, D13): a slower, stronger strike. Neutral heavy per element (startup = seconds to the hit, recovery after it):
  Earth "Boulder Palm": startup 0.50, active 0.10, recovery 0.45, damage x1.8, balance 40, 1 hit of armour during startup (like SF6 Drive Impact).
  Fire "Ember Knee": startup 0.36, active 0.08, recovery 0.36, damage x1.5, balance 28, sets burn.
  Air "Gale Palm": startup 0.32, active 0.08, recovery 0.34, damage x1.3, balance 24, push 4 m (wall impact if a wall is within 4 m, using look-and-move's wall impact if merged, else a simple stop).
  Water "Tide Palm": startup 0.42, active 0.10, recovery 0.38, damage x1.5, balance 30, pulls the foe 1.5 m toward you and soaks.
- CHARGED heavy: keep heavy held. Stage 1 at 0.5 s (blue-white glow on the fists): x2.0 damage, a blocked hit puts 2x balance on the blocker (guard crush). Stage 2 at 1.0 s (gold glow, ringing tone): x2.8, UNBLOCKABLE (must be dodged or parried perfectly). Releases itself at 1.4 s. Moving at 50% speed while charging. (Ninja Gaiden two-stage charge, For Honor unblockable.)
- HEAVY ENDERS after lights (Ghost of Tsushima stance enders, mapped to soldier types so phone players do not need stance buttons):
  After 1 light, heavy = RISING ENDER (launcher; best vs shinobi): pops the foe 2.2 m (soldiers 3.0 m). Earth "Stone Lift" (a pillar under the foe), Fire "Rising Flame Kick" (Kata_FlyKick), Air "Sky Sweep" (pops 3.0 m and you rise 1.5 m with it), Water "Spout Lift" (a water column).
  After 2 lights, heavy = BREAKER (best vs vanguard / shields): balance 45, breaks a vanguard's front block. Earth "Twin Boulder Fist", Fire "Ember Elbow" (1.5 m burst), Air "Palm Gust" (wall splat), Water "Undertow Palm" (pull and soak).
  After 3 lights, heavy = ELEMENT ENDER (replaces hit 4; best vs brutes): ignores brute knock resistance, staggers anything but a rival. Earth "Quake Stamp" (radius 4 m), Fire "Blaze Wheel" (spin kick, fire ring radius 3.5 m), Air "Cyclone Step" (5 hits over 0.6 s pulling foes within 3 m in), Water "Ice Lance" (freezes a soaked foe, D6).
  Ender timings = the element's neutral heavy x1.1 startup, damage x1.2.
- JUGGLES: a launched foe is "airborne" until it lands. Light hits on an airborne foe keep it up 0.35 s each (gravity x0.5 for 0.25 s after each hit). Damage scaling inside one combo (Tekken): hit 1 100%, 2 90%, 3 80%, 4 70%, 5 60%, then -10% per hit down to 30%. Limit: 1.6 s total air time or 8 hits, then the foe flips out (air recovery, 0.3 s i-frames). One BOUND per combo: an Earth slam or Water drag-down that bounces the foe off the ground for one more launch (Tekken Tornado / bound).
- ELEMENT DROP (Izuna Drop): after a Rising Ender, jump and press heavy within 0.6 s near the airborne foe: grab, spin, slam down. Damage x2.2, balance 50, knockdown. Earth: buries them to the waist 0.8 s; Fire: fire trail and a burning crater; Air: corkscrew, throws 3 m on landing; Water: a water vortex. Once per combo.
- FLARE CANCEL (Fire only, SF6 Drive Rush feel): during the recovery of any light, a dash cancels the recovery once per combo and the next light comes 0.1 s sooner.
- STONE ROOT (Earth only): hold block 1.0 s without being hit: Rooted. Blocks from every side, lights put no balance on you. Moving ends it.
- Combo ASSIST (SF6 Modern auto-combo, phones): setting "Combo assist" (default ON on phones, OFF on desktop). With it on, mashing light picks the ender for you: Breaker vs a blocking or shield foe, Rising vs shinobi or airborne foes, Element ender vs brutes, otherwise the normal 4th hit. Assisted enders deal x0.9 damage (like SF6's simple-input penalty, but smaller).
- Hit-stop (feel.ts): light 0.04 s, heavy 0.07, charged stage 2 0.10, element drop 0.12, perfect parry 0.10, Ending Strike 0.15.

D4. SURGE METER AND SUPERS (surge.ts, ultimate.ts). From SF6 Drive (segmented, one meter many uses), MK1 Fatal Blow, Tekken Heat, Naruto awakening, Ninja Gaiden essence.
- Surge meter: 300 points shown as 3 segments under Energy. Starts at 100 each match / round. Gains: landing a hit +4 (heavy +8), taking a hit +3, being blocked +2, normal parry +15, perfect parry +25, perfect dodge +20, breaking balance +30, captain kill +40, soldier kill +3, reaction (D6) +10. No passive regen. Separate from Energy (moves) and from the Harmonist's Storm meter.
- 1 segment: SURGE STRIKE. Startup 0.42 s, 2 hits of armour during startup, advances 3 m, damage x2.0, balance 60, knocks down; against a wall: wall splat (a free juggle); against a Broken or low-balance (>= 80%) foe: crumple 1.2 s. On block: blocker takes +40 balance, attacker safe (pushback 2 m).
- 1 segment: EMPOWERED move: the next technique (techniques.ts) or signature costs no Energy and is x1.4 bigger (EX move). Toggle: tap the Surge button then use the move within 2 s.
- 3 segments: ULTIMATE, a short cinematic super. Startup flash 0.25 s (a white-gold ring, everyone sees it, it can be dodged at that moment), then if it connects a 1.4-2.0 s cinematic: other fighters freeze (sim keeps running for them at 0x), camera cut to a fixed side angle (not with Reduce motion), letterbox only if Cinematic is on, tap anywhere to skip to the end. Damage: 30% of a captain's max health (rival / warlord 20%), soldiers inside the area die.
  Fire "Phoenix Dive": leap 8 m up, dive, burning crater radius 7 m, burn 4 s.
  Water "Maelstrom": whirlpool radius 8 m pulls foes in for 2 s, then freezes and bursts.
  Earth "Mountain's Fall": a ring of rock spikes radius 7 m launches everyone, the spikes stay 8 s as cover.
  Air "Heaven's Gale": you blink through up to 6 foes within 14 m, one wind cut each, then they all fall at once (Ghost-style streak).
  Harmonist: keeps Harmony Storm as its super; its Surge meter only buys Surge Strike and Empowered moves.
- AWAKENING (alternative use of 3 segments, Tekken Heat / Naruto awakening): hold the Surge button 0.5 s: 10 s of Awakening (the timer pauses while a foe you hit is in hit-stun or down; hard cap 16 s): +15% damage, moves cost 50% Energy, your blocked hits leave grey RECOVERABLE health on the foe that it gets back only by hitting you (Tekken white health). During Awakening the Surge button becomes "Release": an Ultimate at 70% damage that ends Awakening (Heat Smash). PICK the default of the 3-segment button (recommend: tap = Ultimate, hold = Awakening).
- LAST BREATH (MK1 Fatal Blow): once per match (once per duel, not per round), when your health is at or under 30%: a free Ultimate-lite (no meter): startup flash 0.3 s, 25% max health damage, 1.2 s cinematic. If it misses or is blocked it comes back after 12 s. A small flame icon by the health bar shows it is ready. Bots and rivals can use it too.

D5. COUNTER TRIANGLE / ELEMENT ADVANTAGE (affinity.ts). From Ghost of Yotei weapon alignment and Ghost of Tsushima stances; elemental logic.
- Cycle: Water beats Fire (quenches), Fire beats Air (air feeds fire), Air beats Earth (wears it down, too fast to catch), Earth beats Water (dams it). Same element and the non-adjacent pairs (Fire-Earth, Water-Air) are neutral.
- ALIGNED (you beat them): +15% damage, +35% balance damage, their parries against you have 0.03 s less window. Against you: -10% damage. Show a small gold chevron by the target marker when aligned, grey when against you.
- Harmonist: aligns by the element it is using (bendEl), so switching moves to align is its whole skill (like swapping weapons in Ghost of Yotei).
- Settings -> Gameplay -> "Element advantage": On (default) / Off.
- Balance test: a pure sim of 2,000 random 1v1 captain duels at samurai skill must give every element a 40-60% win rate overall, and a 4-team bot match simulation must give every element 18-32% of wins. Tune numbers until it does.

D6. ELEMENT REACTIONS (aura.ts). From Genshin Impact (aura + trigger, amplifying vs transformative, internal cooldown).
- Hits apply an AURA to the target (reuse the existing timers): Fire -> Scorched (burnT, 4 s), Water -> Soaked (soakT, 5 s), Water ice moves (ice spear, ice daggers, ice prison, Ice Lance) -> Chilled (frostT, 4 s), Earth -> Dusted (new dustT, 4 s), Air applies no aura; it triggers Swirl.
- A hit of a DIFFERENT element on an aura triggers a REACTION (then the aura is used up):
  Steam (Fire on Soaked): that hit x1.5, a steam cloud radius 3 m for 2.5 s; foes inside lose their lock and bots aim 40% worse.
  Quench (Water on Scorched): ends the burn, that hit's BALANCE damage x2 (a posture reaction, not health).
  Freeze (ice on Soaked, or Water on Chilled): frozen 1.2 s (captains 0.8 s, rivals 0.5 s), then 4 s immune to Freeze.
  Shatter (Earth or any heavy on a Frozen foe): +60% damage and +40 balance, ends Freeze.
  Melt (Fire on Chilled or Frozen): that hit x2.0.
  Magma (Earth on Scorched): a glowing pool radius 2.5 m for 3 s, 8% of a soldier's health a second, slows 30%.
  Mire (Earth on Soaked): mud, 40% slower for 3 s, no rolls (sidestep only).
  Swirl (Air on any aura): spreads that aura to every foe within 4 m and deals 25% extra damage of that element. Air on burning foes also grows Fire: a Fire hit within 1 s after an Air hit on the same foe gets +1.5 m reach (Firestorm).
  Sandblast (Air on Dusted): blinds 1.5 s (no lock-on, screen dust edge for the player).
  Mudlock (Water on Dusted): roots 0.6 s.
- Reactions work from ANY source on any target: your hit on an aura an ally or enemy put there, an enemy captain's fire on a foe your water soaked, and on YOU. Friendly fire still does no damage; it only counts for reactions when an ALLY's move touches a FOE.
- World auras: standing in water or rain = Soaked (rain: everyone lightly Soaked, Fire -10%, Fire's Lightning +20%); lava edges = Scorched; ice pools = Chilled; dust storms (weather) = Dusted.
- Internal cooldown: one reaction per target per 1.0 s; each attacker re-applies an aura at most every 0.5 s. Reactions give +10 Surge.
- Read: a floating word in the reaction's colour (combat-text.ts), a short distinct sound (element-sfx.ts), and the aura shown as a thin coloured rim on the target's feet ring (cheap, one decal).

D7. LIGHTNING REDIRECT (Fire, from Sekiro's lightning reversal). If a Lightning (Fire control move) is about to hit you while you are in the air, or you press heavy within 0.25 s of being struck in the air, you catch it and throw it back before you land: no damage to you, the bolt hits the nearest foe in front for x1.2. Fire captains and shogun bots can do it; others only by the airborne rule. Teaches: jump when you see sparks gathering.

D8. CHALLENGE AND STANDOFF (standoff.ts). From Ghost of Tsushima standoffs.
- Start: when an enemy CAPTAIN, hero or rival is 6-14 m away and has not hit anyone for 3 s, a small "Challenge" chip shows near the target. Phone: tap the chip. Keyboard: hold block 0.6 s while standing still and looking at them. Controller: hold LT 0.6 s standing still. Bots within 20 m are told to hold back (no third parties) for the standoff and the next 8 s.
- Both stand 5 m apart, camera to the side 1.2 s (no cut with Reduce motion), the wind drops, grass stills, music cuts to one drum. Player HOLDS the light button (phone: hold Punch; the bend charge is suspended during a standoff).
- The foe attacks after a random 1.4-4.0 s. Feints (samurai 1, shogun 2, rival 2-3): a shout and a shoulder twitch with NO foot movement; real attacks always slide the front foot first (the tell, exactly like the reference: watch the feet). Window to release: from the foot slide to 0.35 s after it (recruit 0.5 s, shogun 0.25 s, rival 0.22 s).
- Win ("Clean Draw"): a soldier dies; a captain takes 40% health and is Broken; a rival takes 25% and is Broken. Then up to 2 nearby soldiers charge one after another: release again when each is within 2.5 m for a streak (Ghost streak). Lose (released early, on a feint, or too late): you take 20% health and are staggered 0.8 s, the fight starts.
- Duels (D12) start every round with an optional standoff.

D9. ENDING STRIKES (finisher.ts). From Sekiro deathblows, Sifu takedowns, Ninja Gaiden obliteration, MK finishing moves made tasteful.
- A Broken captain or soldier shows the Ending mark (a thin red-gold ring at chest height, colour-blind safe shape: a diamond) for its broken time. Press light within 3 m (phone: tap Punch; the mark makes the next tap an Ending Strike).
- The Ending Strike plays a 0.9-1.3 s kata with i-frames for you; nearby foes 2 m away are pushed back.
  Fire "Ash Bloom": palm to the chest, the foe burns from inside and falls as ash and embers blow away (soldiers) or drops to its knees smoking (captains).
  Water "Still Water": a spiral of water locks them, it freezes and shatters into mist; captains stay frozen kneeling 1 s.
  Earth "Stone Tomb": the ground closes over their legs and the stone cracks around them; captains are thrown out of it.
  Air "Last Breeze": a rising palm lifts them, a column of wind carries them up and away out of sight (soldiers) or slams them down (captains).
- Damage: soldiers die; captains lose 35% max health; rivals and warlords lose one LIFE PIP (they have 2; health also drains to the pip line). The match-winning Ending Strike uses react.ts's finish slow-mo.
- Grounded Finish (Ninja Gaiden obliteration, tasteful): a knocked-down soldier can be finished with heavy within 2 m: one stamp / palm, 0.5 s.
- Ending Strikes give +30 Surge and refill 1 Shed Step pip.

D10. ENEMY TELLS AND PERIL ATTACKS (tells.ts, peril.ts). From Sekiro perilous attacks, Wo Long critical blows, For Honor indicators.
- Every attack has a readable wind-up. Light: an element glint on the fist 0.2 s before contact. Heavy: a pull-back plus a white glint 0.4 s before. Charged stage 2 / unblockable: gold glint and a rising tone. Visible only on fighters within 25 m and on the lock-on target always (cheap: one sprite per glint, pooled 16).
- PERIL attacks (rivals, warlords, brutes, shogun captains): a red glyph ring under the attacker plus a sharp two-note chime 0.6 s before the hit. Four kinds, each with one right answer:
  THRUST (a straight lunge): cannot be blocked; Read Counter (dodge forward, D2b) or sidestep.
  SWEEP (a low spinning kick or ground wave): cannot be blocked or parried; JUMP over it; pressing jump again on top of the attacker within 0.4 s = Head Stomp (+50 balance, you bounce up).
  GRAB (open hands, brutes and Earth): cannot be blocked or parried; dodge to the side or jump.
  STORM (Fire Lightning, Water geyser burst): jump and redirect (D7) or roll out.
- Feints: shogun captains and rivals may cancel a heavy at 0.25 s into it (For Honor); the glint flickers and dies, that is the tell.
- Attack tokens (Sifu / crowd games): at most 2 melee attackers start a swing on the player at the same time (recruit 1, samurai 2, shogun 3); others circle at 3-5 m. Use the existing horde tokens if they fit.

D11. ENEMY TYPES AND RIVALS (rival.ts).
- Soldier types and the answer to each (one ender each, so phones need no stance switch):
  samurai: balanced; any string works.
  vanguard (shield / heavy class): blocks lights from the front; answer: BREAKER ender, a charged heavy, or Swirl from behind.
  shinobi: fast, sidesteps 30% of lights, throws shots; answer: RISING ENDER (launch and juggle) or a Read Counter.
  taisho (officer): aura buffs allies 10%; drops +30 Surge when beaten; answer: Ending Strike first.
  Legion brute: ignores light knockback, GRAB peril; answer: ELEMENT ENDER, Shatter, or dodge its grab and hit its back.
  Legion slinger: hangs back; answer: Water Redirect of its shots, Air Gale Palm, dash in.
- RIVAL CAPTAINS (original names, one per enemy city): Fire "Akane of the Ember Gate", Water "Nagisa of the Deep Tide", Earth "Ganjiro the Unmoved", Air "Hibari the Swift". Each: hero stats x1.2, 2 life pips, Balance 120, the full player move set at shogun skill, plus 2 signature peril moves:
  Akane: "Cinder Lunge" (THRUST, 9 m flaming dash) and "Falling Star" (STORM: leaps, calls lightning).
  Nagisa: "Riptide Sweep" (SWEEP, water wave 8 m) and "Drowning Grip" (GRAB, water binds 1.5 s).
  Ganjiro: "Mountain Grip" (GRAB) and "Fault Line" (SWEEP, a crack runs at you).
  Hibari: "Needle Wind" (THRUST, blink-through) and "Downburst" (STORM, a column of air from above).
- Three phases by health: 100-60% normal; 60-30% she / he gets 1 more peril per 10 s and 10% faster; under 30% uses Last Breath and an Ultimate when the meter allows. A phase change plays a 0.8 s pose and one announcer line (stand-calls.ts announce style).
- Where they appear: Siege and Conquest: the enemy city's rival takes the field at 5:00 or when the player gets 15 kills, whichever first, and is announced; once beaten he / she does not return that match. Last Stand: the warlord gains a life pip and 2 peril moves (Legion "Iron Sweep" SWEEP and "Hollow Grasp" GRAB). Duel: the opponent (D12).
- Boss bar: reuse warlord-bar.ts for the rival (name, element, life pips, balance bar under it, flashing on peril).

D12. DUEL MODE (duel.ts, duel-hud.ts). Fighting-game structure (SF6 / Tekken / MK rounds) in the third-person arena.
- New mode id 'duel' in modes.ts ("Duel": you against one captain or rival). Arena: PICK (recommend: the open courtyard round the Heartstone on The Ruined Plain, with a 26 m ring of torches as the edge and no horde; if Kagami Caldera's Mirror Shrine is on main, offer it too).
- Best of 3 rounds (setting 1 / 3 / 5), 99 s per round, health bars top left / top right with the chunk-lost piece (hurt.ts), balance bars under them, 3-segment Surge meter at the bottom corners, round pips, "Round 1" and "Hajime!" countdown (flow.ts), timeout = higher health % wins.
- Surge carries between rounds (SF6 resets Drive; we carry Surge but reset Balance, Energy and Shed Step pips). Last Breath once per match.
- Optional round-opening standoff (setting On / Off, default On).
- Ring out is not a loss; the ring pushes you back softly.
- Opponents: any element captain at recruit / samurai / shogun, or one of the 4 rivals (unlocked after beating them in a match; account.ts records it). A "Duel ladder": 4 rivals in a row, health carries 30%.
- End screen (flow.ts endScreen): rounds, perfect parries, perfect dodges, reactions, Ending Strikes, best combo.
- DOJO (training): the Duel arena with a practice dummy whose behaviour you pick (stand, block, attack every 2 s, peril every 5 s, shogun bot). It shows on screen: the last hit's timing ("parry 0.05 s early", "PERFECT"), combo hits and damage, balance numbers, and the window bars (a thin strip showing the parry window and where your press landed). This is how I will learn the timing on my phone.

D13. CONTROLS (every input type; Rule 14).
- Phone SIMPLE (3 buttons + one new round button):
  Punch: tap = light; SWIPE UP = heavy (keep the finger down after the swipe = charged heavy); hold still = charge a bend (unchanged); tap on a marked foe = Ending Strike; during a standoff, hold and release.
  Element: unchanged.
  Jump: unchanged (swipe left / right = dodge, perfect dodge is the timing; up = dash; down = block / parry). Dodge swipe while being hit = Shed Step.
  NEW round "Surge" button above Punch (same style as the Harmonist's Storm button), dim below 1 segment: tap = Surge Strike; tap then use an element move within 2 s = Empowered; with 3 segments: tap = Ultimate, hold 0.5 s = Awakening; with Last Breath ready it glows red and a hold = Last Breath.
  Challenge: tap the chip.
- Phone FULL controls: add a Heavy button next to Punch and the Surge button; everything else as Simple.
- Keyboard and mouse: J / left click = light; L = heavy (hold = charge); if L is taken, use U; middle mouse is look-and-move's lock key, do not use it); V = Surge (tap / hold); K hold = block, and K hold 0.6 s still = Challenge. Check input.ts and the rebinding list for clashes first and add the new keys to rebinding.
- Controller: X = light, RT = heavy (RT stops being a second light; hold = charge), LB+RB pressed together within 0.08 s = Surge (hold 0.5 s = Awakening / Last Breath), LT = block, LT hold 0.6 s still = Challenge. LB alone still swaps and RB alone still dashes; delay those by 0.08 s only when the other bumper might follow.
- Update README "Controls", How to play (tutorial.ts), the controller help lines in gamepad.ts, and docs/combat/COMBAT.md.

======================================================================
THE 40 STEPS (8 phases). Each step: what to build, files, Done when.
Before each PHASE: rule 2 (pull, fetch, read look-and-move PROGRESS.md, merge main if it moved).
======================================================================

PHASE A: GROUNDWORK (Steps 1-3)

Step 1: Branch, prompt file and progress
- 1.1 Rule 1 commands. Save this whole prompt as COMBAT_MASTER_PROMPT.md in the repo root. Create COMBAT_PROGRESS.md (format above) with all 40 rows TODO, and docs/combat/COMBAT.md with section "THE DESIGN" D1-D13 in plain English.
- 1.2 Read CLAUDE.md, HANDOFF.md (top 10 entries), README Controls, guard.ts, combo.ts, bend.ts, hurt.ts, react.ts, feel.ts, sim.ts (strikeFor, resist), classes.ts, bot-skill.ts, legion.ts, input.ts, touch-gesture.ts, gamepad.ts, and the parts of game.ts that call stepCombo, resolveGuard, hurtFighter, castBend, botBend. Then `git show origin/look-and-move:src/game/lockon.ts` and its PROGRESS.md rows 37-55.
- 1.3 Fill the OVERLAP TABLE for all 40 steps.
- Done when: the three files exist and are committed; your reply lists in 5 lines where the combat code lives today.

Step 2: Combat lab and duel script
- 2.1 Test hook additions (window.__bastions): combatInfo() (player and target: hp, balance, surge, shed pips, aura, last parry timing, combo count, airborne), spawnDummy(element, behaviour) (behaviour: 'stand' | 'block' | 'attack2s' | 'peril5s' | 'bot'), and press(action, atSeconds) for scripted inputs (light, heavy, block, dodge, surge, jump).
- 2.2 tools/shots/combat-lab.cjs: starts a match on bastions, spawns a dummy 3 m ahead, runs a scripted sequence and prints combatInfo after each action. tools/shots/duel.cjs: a 60 s scripted fight (player vs 'bot' dummy at samurai) that records frame times and every combat event; PHONE=1 runs it at 844x390 with touch.
- 2.3 Baseline: run busy.cjs and duel.cjs on Medium; write the numbers in COMBAT_PROGRESS.md.
- Done when: both scripts run green and print numbers; no game behaviour changed.

Step 3: Combat target adapter and CombatRunner shell
- 3.1 combat-target.ts (pure): combatTarget(foes, player, camYaw) returns the lock-on target when look-and-move's lockon.ts exists on this branch (after a main merge), otherwise the foe nearest the camera centre within 8 m and 1.0 rad (inMeleeArc rules). One function, so the swap later is one line. Test it.
- 3.2 combat-run.ts: class CombatRunner with update(dt), events list, info(); built in game.ts as this.combat, given a CombatHost (units, foe, hurt -> hurtFighter, stagger, launch, push, shake, hitStop, slowMo, text, sfx). Nothing uses it yet.
- Done when: tsc / test / build green; boot checks green.

PHASE B: BALANCE AND DEFENCE (Steps 4-10)

Step 4: Balance rules
- 4.1 balance.ts (pure): BALANCE table (D1 maxima, light / block / parry numbers, delays, regen, health scaling table, broken times, reset 50%), BalanceState, addBalance(state, amount, kind), stepBalance(state, dt, {guarding, attacking, staggered, hpShare}), isBroken, brokenLeft.
- 4.2 balance.test.ts: break at max; broken time per kind; regen delay; x2 when guarding; health table (0.15 at 20% health); flurry stacking +25%.
- Done when: tests pass.

Step 5: Balance in the fight
- 5.1 Add balance to every Fighter (game.ts spawnFighter) and to horde soldiers (horde.ts: a small Float32Array, no objects). hurtFighter and hurtHorde add balance; blocks add 60%; parries add to the attacker.
- 5.2 Broken state: no attack, block or dodge; pose (Hit_Knockback slowed to 0.5, then hold); Ending mark sprite (pooled 8). Player safety roll after 0.5 s.
- 5.3 combat-hud.ts: a thin balance bar under the target's health (lock-on target or rival) and under the player's health; it flashes orange from 80% (Sekiro) and red when broken. Fits 844x390.
- Done when: combat-lab: 9 Earth lights on a blocking dummy break it; broken time 2.2 s; NEEDS PHONE TEST: "Punch a blocking enemy captain until his guard breaks: can you see the bar fill?"

Step 6: Perfect parry and anti-mash
- 6.1 guard.ts: split the window (perfect 0.067 s, normal to 0.18 s); replace parryRetry with the shrinking window (D2); keep `parried` and add `perfect`. Update guard.test.ts with: perfect vs normal, early press = block, mash shrinks to 0.04 s, reset after a success and after 0.5 s.
- 6.2 Rewards: hit-stop 0.10 s, slow-mo 0.35x for 0.35 s (Reduce motion 0.6x), chime, fist flash, attacker stagger 0.9 s, riposte window 0.8 s (+40% damage, +20 balance, unblockable).
- 6.3 Element parry flavours (Earth absorb armour 0.6 s, Fire scorch 2 s, Water +0.03 s window and shot redirect, Air via Step 7).
- Done when: tests; combat-lab shows PERFECT on a press 0.05 s before the hit and NORMAL at 0.12 s; NEEDS PHONE TEST: "Swipe down on Jump just before a punch lands: do you feel the freeze and the chime?"

Step 7: Perfect dodge and Read Counter
- 7.1 evade.ts (pure): EVADE table (perfect window 0.12 s, Air 0.16 s, slow-mo 0.4x 0.5 s, counter window 0.8 s, +50% damage, +30 balance), perfectDodge(timeToHit, element), readCounter(dodgeDir, attackKind, timeLeft). Test it.
- 7.2 Hook into the dodge (move.ts is look-and-move's: do NOT edit it; read its events `dodged` in game.ts and decide there). After-image: one pooled ghost mesh of the captain (reuse the LOD's lowest level, 40% opacity, 0.3 s).
- Done when: tests; combat-lab perfect dodge prints COUNTER READY.

Step 8: Shed Step (substitution)
- 8.1 evade.ts: SHED (3 pips, 12 s each, blink 4 m, i-frames 0.3 s, not while broken), canShed, shedSpot (behind or beside the attacker, not inside walls: use the game's existing ground / wall checks).
- 8.2 Husk per element (pooled, one each): rock statue, ember shell, water shape, leaf swirl; 1.0 s, Low tier = a puff only. Pips under the health bar.
- 8.3 Bots use it by SKILL (shogun 50% after a 3rd hit, samurai 20%, recruit 0).
- Done when: tests; NEEDS PHONE TEST: "Get caught in a combo and swipe on Jump: do you vanish and reappear behind him?"

Step 9: Bots play by balance
- 9.1 bot-skill.ts: ONLY add new fields to SKILL in a separate exported table BOT_COMBAT in a new file bot-combat.ts (bot-skill.ts is shared with look-and-move): perfect parry chance (recruit 0.05, samurai 0.2, shogun 0.45), normal parry chance, perfect dodge chance, keep-blocking time, back off when own balance > 70%, press a broken player.
- 9.2 Bots block, parry and break each other's balance in bot-vs-bot fights too.
- Done when: a 3-minute bot-only match log (duel.cjs BOTS=1) shows breaks and parries from both sides and no stun-locks longer than 3 s.

Step 10: Phase B check
- 10.1 All checks, busy fight and duel numbers before / after, a frame strip (6 frames) of a perfect parry into a balance break into a broken pose, saved to docs/combat/b-parry.jpg (under 400 KB).
- 10.2 Write the Phase B summary for me in COMBAT_PROGRESS.md (what changed, the phone tests). Do NOT merge. Continue.

PHASE C: OFFENCE (Steps 11-17)

Step 11: Heavy attacks
- 11.1 heavy.ts (pure): HEAVY table per element (D3 neutral heavies, charge stages 0.5 / 1.0 / auto 1.4 s, x2.0 / x2.8, unblockable flag, move 50% while charging), HeavyState, stepHeavy. Test timings and stages.
- 11.2 Input: heavy on every device (D13): touch-gesture.ts gains punchAct(g) (tap light, up heavy, hold bend). Add L / U, RT, phone Heavy button in full controls. Add to key rebinding.
- 11.3 Clips: PICK from existing Kata_* clips (Kata_Palm, Kata_StompPunch, Kata_FrontKick, Kata_Chop, Kata_Cannon) through move-anim.ts tables; note any clip you would like from realism-assets.
- Done when: tests; combat-lab: an Earth heavy absorbs one light (armour); NEEDS PHONE TEST: "Swipe up on Punch: does a heavy come out every time, never a bend by mistake?"

Step 12: Heavy enders
- 12.1 combo.ts: after light n (1, 2, 3) a heavy press during the grace or after hitAt goes to the ender (Rising, Breaker, Element ender, D3) with its own ComboHit rows; keep the dps-balance test passing and add ender tests.
- 12.2 Ender effects per element (D3 list) using existing visuals (earth-visuals spikes, fire-visuals rings, water-visuals columns, air-visuals ripples). Low tier: half the particles.
- 12.3 Soldier types: vanguard front block stops lights (not Breaker); shinobi sidesteps 30% of lights; brute ignores light knock but not Element ender.
- Done when: tests; combat-lab: Breaker opens a vanguard, Rising launches a shinobi 3.0 m.

Step 13: Juggles, scaling and Bound
- 13.1 juggle.ts (pure): airborne state, hit keep-up 0.35 s, gravity x0.5 for 0.25 s, scaling table (100 / 90 / 80 / 70 / 60 ... min 30%), limit 1.6 s or 8 hits, flip-out 0.3 s i-frames, one Bound per combo. Test.
- 13.2 Wire into hurtFighter and the captain pose (airborne tumble, using Hit_Knockback and the existing knockdown fall).
- Done when: tests; combat-lab: an Air Rising + 4 lights lands 6 hits and the foe flips out; damage matches the scaling table.

Step 14: Element Drop
- 14.1 After a Rising ender, jump + heavy within 0.6 s near the airborne foe: grab, spin, slam (D3 numbers, one per combo). Element looks per D3, Low tier simple.
- Done when: combat-lab shows ELEMENT DROP and the knockdown; NEEDS PHONE TEST: "Swipe up on Punch after one punch, tap Jump, swipe up again: does the slam feel huge?"

Step 15: Fire Flare Cancel and Earth Stone Root
- 15.1 Fire: dash during a light's recovery cancels it once per combo, next light 0.1 s sooner (combo.ts flag). Earth: hold block 1.0 s still = Rooted (all-round block, no balance from lights). Tests in combo.test.ts / guard.test.ts.
- Done when: tests pass.

Step 16: Combo assist and hit-stop table
- 16.1 assist.ts (pure): pickEnder(target info) per D3 assist rules; x0.9 damage on assisted enders. Setting "Combo assist" (settings.ts, Controls tab): phones On, desktop Off. Test.
- 16.2 feel.ts: hit-stop per D3 table (one exported table), never stacking above 0.15 s.
- Done when: tests; NEEDS PHONE TEST: "With Combo assist on, just tap Punch at a shield soldier: does it break his shield by itself?"

Step 17: Bot captains use combos and heavies; Phase C check
- 17.1 Bot captains (not crowd soldiers) use the real combo, heavies, enders and charged heavies by BOT_COMBAT (combo length from SKILL.comboLength; shogun uses enders that answer the player's class).
- 17.2 All checks, numbers, a frame strip of Rising -> juggle -> Element Drop to docs/combat/c-juggle.jpg, Phase C summary. Do NOT merge. Continue.

PHASE D: ELEMENTS (Steps 18-22)

Step 18: Auras
- 18.1 aura.ts (pure): AURA table (D6), Aura kinds scorched / soaked / chilled / dusted (add dustT to Fighter), applyAura with the 0.5 s per-attacker cooldown, the world sources (water, rain, lava, ice, dust weather). Map every existing hit source (combo, heavy, bends, techniques, kit, signature, pound) to its element and ice / not ice in one table.
- 18.2 Show an aura as a thin coloured rim on the foe's ground ring (one decal per fighter, existing ground decals if possible). Colour-blind safe palette respected.
- Done when: tests; combat-lab prints the target's aura after each element hit.

Step 19: Reactions
- 19.1 aura.ts: react(aura, hit) -> reaction per D6 list (Steam, Quench, Freeze, Shatter, Melt, Magma, Mire, Swirl, Firestorm, Sandblast, Mudlock) with the 1.0 s per-target cooldown, Freeze immunity 4 s, captain / rival shorter freezes. Exhaustive tests (every pair).
- 19.2 Effects: steam cloud (smoke bus), magma pool (reuse lava look, small), mud (ground decal), ice shell (water-visuals frost), swirl (air spiral carrying the colour). Floating word (combat-text.ts) and sound (element-sfx.ts). +10 Surge (after Step 23 exists, store it until then).
- 19.3 Reactions between teams and from allies (D6). Friendly fire still zero.
- Done when: tests; combat-lab: Water then Fire = STEAM x1.5, ice then Earth heavy = SHATTER; busy fight on Medium within 1 ms of before.

Step 20: Counter triangle
- 20.1 affinity.ts (pure): cycle Water > Fire > Air > Earth > Water, aligned / against numbers (D5), Harmonist uses bendEl. Setting "Element advantage" On / Off. Gold / grey chevron by the target marker.
- 20.2 Balance sims (D5): 2,000 random 1v1 captain duels (pure sim using combo and heavy damage per second, balance, parry chances) give every element 40-60%; a 4-team bot match model gives every element 18-32% of wins. Put both in affinity.test.ts. Tune until they pass; write the final numbers in COMBAT.md.
- Done when: tests pass with the numbers printed.

Step 21: Lightning redirect
- 21.1 D7 rules in peril.ts (pure: canRedirect(airborne, timeSinceStrike, element)); the bolt comes back with fire-visuals' existing lightning look. Fire captains and shogun bots do it.
- Done when: tests; combat-lab: player jumps into a dummy's Lightning, presses heavy, the bolt hits the dummy.

Step 22: Phase D check
- 22.1 All checks, numbers, a picture sheet of 6 reactions to docs/combat/d-reactions.jpg, Phase D summary. NEEDS PHONE TEST: "Fight next to an ally of another element: do you see reaction words pop up, and can you tell what they did?" Continue.

PHASE E: SURGE, SUPERS AND ENDINGS (Steps 23-29)

Step 23: Surge meter
- 23.1 surge.ts (pure): SURGE (max 300, 3 segments, start 100, every gain in D4, no regen), gainSurge(event), spend(n). Test.
- 23.2 HUD: 3 segments under Energy (combat-hud.ts); the round Surge button on phones (dim / lit / full gold / Last Breath red); keyboard V and pad LB+RB chord (D13). Harmonist: Storm stays as is.
- Done when: tests; NEEDS PHONE TEST: "Does the Surge button sit where your thumb reaches without covering Punch?"

Step 24: Surge Strike and Empowered moves
- 24.1 Surge Strike per D4 (armour, 3 m advance, wall splat into a juggle, crumple on high-balance foes, safe on block). Element look: Earth rock shoulder, Fire jet elbow, Air spiral palm, Water wave palm.
- 24.2 Empowered: tap Surge then use a technique or signature within 2 s: free and x1.4.
- Done when: tests in surge.test.ts; combat-lab wall splat into 3 lights.

Step 25: Ultimates
- 25.1 ultimate.ts (pure): ULTIMATE per element (D4: radius, pull, launch, damage shares, durations), startup flash 0.25 s, targets inside, cinematic length. Test.
- 25.2 ultimate-run.ts + ultimate-visuals.ts: Phoenix Dive, Maelstrom, Mountain's Fall, Heaven's Gale. Reuse fire-visuals, water-visuals, signature-visuals (tornado shaders), earth-visuals spikes. Cinematic: others frozen, fixed side camera through camera.ts's existing cinematic hooks only (do not change camera.ts; if no hook exists, add a tiny override in game.ts flagged in the commit), skippable by tap, Reduce motion = no cut, Cinematic setting = letterbox. Budget: under 1,500 extra particles on Medium, 600 on Low.
- Done when: tests; a 6-frame strip per element in docs/combat/e-ultimates.jpg; NEEDS PHONE TEST: "Fill the Surge meter and tap the gold button: is it awesome and short enough?"

Step 26: Awakening
- 26.1 D4 Awakening: hold 0.5 s with 3 segments, 10 s with timer pause on hit-stun / down, cap 16 s, +15% damage, half Energy cost, recoverable grey health on blocked hits (health bar shows the grey part), Release = 70% Ultimate. PICK the default (tap Ultimate / hold Awakening). Aura glow on the captain (emblem glow already exists: glowEmblem).
- Done when: tests; combat-lab: grey health is returned when the foe hits you.

Step 27: Last Breath
- 27.1 D4 Last Breath for player, bots, rivals: once per match, health <= 30%, 25% damage, 0.3 s flash, 12 s back if missed / blocked; red glow on the Surge button; a short element cinematic (reuse the Ultimate's camera, 1.2 s).
- Done when: tests; combat-lab.

Step 28: Ending Strikes
- 28.1 finisher.ts (pure): canEnd(target broken, distance <= 3), END table per element (length 0.9-1.3 s, damages, pip rules, i-frames, push 2 m), grounded finish. Test.
- 28.2 The 4 Ending Strikes per D9 (tasteful), the Ending mark, the match-winning one into react.ts finish slow-mo. Soldiers: ash / mist / stone / wind away (pooled, Low tier simpler).
- 28.3 +30 Surge, +1 Shed pip.
- Done when: tests; strip docs/combat/e-endings.jpg; NEEDS PHONE TEST: "Break a captain's guard and tap Punch on the red diamond: does each element's ending look right and not gory?"

Step 29: Phase E check
- 29.1 All checks, numbers (the Ultimate frame cost on Medium and Low), Phase E summary. Continue.

PHASE F: ENEMIES THAT READ WELL (Steps 30-33)

Step 30: Tells
- 30.1 tells.ts (pure): which glint for which attack and when (light 0.2 s, heavy 0.4 s, unblockable gold, feint flicker), visible range 25 m, pool 16. Hook every melee start for captains and soldiers.
- Done when: tests; picture of the three glints docs/combat/f-tells.jpg.

Step 31: Peril attacks and attack tokens
- 31.1 peril.ts: kinds THRUST / SWEEP / GRAB / STORM, warning 0.6 s (red glyph ring + two-note chime), the right answer per kind (Read Counter, jump + Head Stomp, side dodge or jump, redirect or roll). Test every answer and every wrong answer (block a thrust = full damage).
- 31.2 Brutes get GRAB, shogun captains get 1 peril, warlord gets Iron Sweep and Hollow Grasp.
- 31.3 Attack tokens per D10 (reuse HORDE_SKILL tokens if they fit, else a small token pool in combat-run.ts).
- Done when: tests; NEEDS PHONE TEST: "When the red ring flashes under an enemy, can you tell in time whether to jump or dodge?"

Step 32: Rival captains
- 32.1 rival.ts (pure): RIVALS (Akane, Nagisa, Ganjiro, Hibari: stats, 2 pips, balance 120, two peril moves each, phases 60% / 30%), rivalCall(time, kills), phase(hp). Test.
- 32.2 Spawn in Siege and Conquest (5:00 or 15 kills), announce (stand-calls announce style), boss bar (warlord-bar.ts) with pips and balance, end screen line "Rival beaten". Their look: their city's captain with a unique colour trim and a crest (captain.ts recolour only; no new models).
- 32.3 account.ts records rivals beaten (for Duel unlocks).
- Done when: tests; a match with WARP to 5:00 shows the rival's entrance.

Step 33: Phase F check
- 33.1 All checks, numbers, a 3-minute rival fight via duel.cjs RIVAL=fire, Phase F summary. Continue.

PHASE G: CHALLENGES AND DUELS (Steps 34-38)

Step 34: Standoff
- 34.1 standoff.ts (pure): STANDOFF (start range 6-14 m, quiet 3 s, distance 5 m, attack delay 1.4-4.0 s, feints per skill, release windows per skill, rewards and penalties per D8, streak 2 within 2.5 m). Deterministic with a seed. Test feints and every window.
- 34.2 The Challenge chip and the start per device (D8); hold-off order for bots within 20 m; side camera (no cut with Reduce motion); wind and grass calm (wind.ts settings only through their public API), one drum; the foot slide tell (a short foot step pose on the attack; feints move shoulders only).
- Done when: tests; combat-lab standoff win and loss; NEEDS PHONE TEST: "Challenge a captain and hold Punch: can you tell his fake-outs from the real attack by his feet?"

Step 35: Duel mode
- 35.1 duel.ts (pure): rounds (1 / 3 / 5), 99 s, timeout by health share, carry rules (Surge carries; Balance, Energy, pips reset; Last Breath once a match), ladder of 4 rivals with 30% health carry. Test.
- 35.2 modes.ts 'duel'; the arena (PICK, D12); setup panel rows (opponent, skill, rounds, round standoff On / Off); duel-hud.ts (two health bars with chunk-lost, balance bars, 3-segment Surge each, round pips, timer) that fits 844x390; flow.ts countdown "Round 1 ... Hajime!"; end screen stats.
- Done when: tests; boot check MODE=duel; duel.cjs PHONE=1 green.

Step 36: Dojo
- 36.1 Dojo option in the Duel setup: the practice dummy behaviours (stand, block, attack every 2 s, peril every 5 s, bot at chosen skill), timing read-out ("parry 0.05 s early", "PERFECT"), window strip, combo counter, damage and balance numbers, a reset button.
- Done when: NEEDS PHONE TEST: "In the Dojo, set the dummy to attack every 2 s and practise parries: does the read-out help you find the timing?"

Step 37: How to play and tutorial
- 37.1 tutorial.ts: a short "Fighting" chapter (light, heavy, enders, block / parry, dodge / perfect dodge, Shed Step, balance and Ending Strike, Surge, reactions, perils) with one-line tips and a try-it prompt each in the Dojo. README Controls, gamepad.ts help lines, docs/combat/COMBAT.md complete with every number.
- Done when: the How to play screen fits a phone; nothing in it names another game or show.

Step 38: Phase G check
- 38.1 All checks, numbers, a duel strip docs/combat/g-duel.jpg, Phase G summary. Continue.

PHASE H: POLISH AND READY FOR DEPLOY (Steps 39-40)

Step 39: Phone and performance pass
- 39.1 duel.cjs PHONE=1 and busy.cjs on Low / Medium / High: frame times within the budget (rule 8); fix the worst offender first. Touch: no gesture conflicts (swipe up on Punch never fires a bend; swipe down on Jump never jumps); tap targets >= 44 px.
- 39.2 A 10-minute bot-only Conquest and a 10-wave Last Stand run with no errors, no stun-lock over 3 s, no fighter stuck broken.
- Done when: numbers in COMBAT_PROGRESS.md; NEEDS PHONE TEST list complete.

Step 40: Release candidate (READY FOR DEPLOY)
- 40.1 Merge origin/main into combat-depth (rule 2), all checks, boot on every map and mode, final busy and duel numbers.
- 40.2 Write a one-screen summary for me at the top of COMBAT_PROGRESS.md: what is new, the 10 phone tests, the decisions I can change. Set Step 40 to READY FOR DEPLOY. Push the branch. Then STOP and tell me: "Type deploy when you want it live." Do not merge or push main.

======================================================================
START NOW
Run the rule 1 commands, do Step 1 and Step 2, then keep going step by step. If you are not running under /goal, stop after each step and wait for me to type "continue".

HOW I RUN THIS (Tim's notes)
1. Open Claude Code in the elemental-bastions folder on the Mac, paste this whole prompt, and let it do Step 1.
2. Press Shift+Tab until it says auto mode, then paste the /goal line below. Type /goal alone to see progress, /goal clear to stop.
3. When it says READY FOR DEPLOY and the phone tests look good, type: deploy

/goal Every step of COMBAT_MASTER_PROMPT.md from the first step in COMBAT_PROGRESS.md that is not finished through Step 40 is finished in order, following its RULES 1-16, on branch combat-depth. A step counts as finished only when COMBAT_PROGRESS.md marks it DONE, DONE (PARTIAL) with a written reason, or NEEDS PHONE TEST with a one-line test for Tim, and it is committed as "Combat N: <title>" and pushed to origin combat-depth after npx tsc --noEmit, npm test and npm run build all exit 0 and the boot checks pass. Before each phase run git fetch --all, pull combat-depth, read origin/look-and-move PROGRESS.md, and merge origin/main if it moved; never edit files or systems owned by look-and-move (lock-on, camera, movement curves, bot movement, crowd flow, Kagami Caldera, looks) beyond small flagged hooks. Work one step per turn and end each turn with "Combat N done - X/40", the busy-fight and duel numbers if the step changed the scene, and the last lines of the tsc, test and build output. Never merge into main and never push main during this goal; main goes live and only Tim's word "deploy" allows that. Never run netlify deploy or any deploy, never change repo visibility or Pages settings. Must hold the whole time: every mode and map still starts and plays; phone Simple controls, full phone controls, keyboard and mouse and controller all work; the phone budget holds; no names, art, sounds or text from other games or shows; no gore. If a step fails the same way 3 times mark it DONE (PARTIAL) with the reason and move on. The goal is met only when, in the final turn, you print the COMBAT_PROGRESS.md table with none left TODO or IN PROGRESS and Step 40 READY FOR DEPLOY, show tsc, test and build exit 0, show git status clean with combat-depth pushed, and say "Type deploy when you want it live." Or stop after 160 turns and report the last finished step.
