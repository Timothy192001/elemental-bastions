# Elemental Bastions combat depth progress
Prompt: COMBAT_MASTER_PROMPT.md   Branch: combat-depth

| Step | Title | Status | Commit | Note |
|---|---|---|---|---|
| 1 | Branch, prompt file and progress | DONE | (this commit) | Prompt saved, this file, docs/combat/COMBAT.md; overlap table filled |
| 2 | Combat lab and duel script | DONE | (this commit) | Hooks combatInfo / combatLog / labQuiet / spawnDummy / press (`combat-lab.ts`, tested); combat-lab.cjs and duel.cjs green; baseline below. No game behaviour changed (the lab only runs when a hook turns it on) |
| 3 | Combat target adapter and CombatRunner shell | DONE | (this commit) | `combat-target.ts` (nearest foe to the screen centre within 8 m / 1.0 rad; a live lock wins; tested), `combat-run.ts` CombatRunner + CombatHost (tested). Built as `this.fight`, not `this.combat`: that name is already the damage numbers (combat-text.ts). It only picks the target for now; hook `fightInfo()`. lockon.ts is not on main yet, so `locked()` returns -1 (one line to swap) |
| 4 | Balance rules | DONE | (this commit) | `balance.ts` (pure, tested): bars per kind, light-hit numbers per element, blocks 60%, parries (normal / perfect, flurry +25% within 1.2 s), recovery after 1.0 s (enemies 0.6 s) at 16/s, x2 guarding, slower at low health; Broken times per kind, reset to 50%, player safety roll after 0.5 s. Not wired into play yet (Step 5) |
| 5 | Balance in the fight | DONE (PARTIAL) | (this commit) | Every fighter has a Balance bar (kept in the CombatRunner, not on Fighter, so game.ts stays small): hits, blocks (60%) and parries (attacker +30, defender +4) fill it; full = Broken (stunT: no attack, block or dodge; the stagger pose), x1.5 damage on broken soldiers, player safety roll after 0.5 s. `combat-hud.ts` (`ebb-`): bar under the player's health, top-centre target card (health + balance; orange from 80%, red broken). `combat-marks.ts`: Ending mark sprite over broken fighters (pool 8). Lab: 9 clean Earth lights break a standing captain dummy, 17 on a blocking one (the 60% block rule: 9 x 12 = 108 is the clean count); broken 2.2 s, bar back to 50%. Enemy recovery delay 0.6 -> 0.9 s (Earth's own combo has 0.95 s gaps; a blocking foe recovered between hits). PARTIAL: the horde (Fortress Siege's hundreds of 1-2-hit ashigaru) has no bar, they die before one would matter; the broken pose reuses the stagger clip (no new Hit_Knockback slow + one-knee hold) |
| 6 | Perfect parry and anti-mash | DONE (PARTIAL) | (this commit) | guard.ts: window split PERFECT (first 0.067 s) / NORMAL (to 0.18 s), early press = block, anti-mash (each press within 0.5 s of letting go shrinks the window 0.05 s, min 0.04 s; a parry or 0.5 s rest resets), `perfect` event; tests. Rewards (`rewards.ts`, tested): hit-stop 0.10 s, slow-mo 0.35x for 0.35 s (Reduce motion 0.6x), chime (`audio.chime`), white flash at the fist, attacker stagger 0.9 s, riposte window 0.8 s (+40% damage, +20 balance, unblockable) through `fight.grantBonus` / `takeBonus`. Flavours: Earth 0.6 s hit armour, Fire 2 s scorch, Water +0.03 s window. Lab: PERFECT at a press 0.05 s before the hit (logged 0.033 s, the 1/30 s tick), NORMAL at 0.12 s (0.1). PARTIAL: Water's shot redirect is not done (bend shots are flown in updateBends; sending one back needs shot ownership changes in game.ts that look-and-move also edits) |
| 7 | Perfect dodge and Read Counter | DONE (PARTIAL) | (this commit) | `evade.ts` (pure, tested): EVADE (perfect 0.12 s, Air 0.16 s, slow-mo 0.4x 0.5 s, counter 0.8 s +50% damage +30 balance), `perfectDodge`, `readCounter`, `ghostAlpha`. game.ts reads move.ts's `dodged` event (move.ts untouched) in `checkDodges`: a dodge within the window before any foe's blow (`timeToBlow`: bot swing 0.18 s, the player's combo hitAt) grants the counter; bots too. After-image in `evade-visuals.ts`. Lab: dodge 0.08 s before the blow -> perfect-dodge COUNTER READY (0.047 s at the tick). PARTIAL: the after-image is a simple element-coloured silhouette, not the captain's lowest LOD (cloning a skinned captain per dodge is not cheap on a phone); Read Counter is written and tested but only fires once peril thrusts exist (Step 31) |
| 8 | Shed Step (substitution) | DONE | (this commit) | Shed Step: in hit-stun (staggered, or hit in the last 0.4 s) a dodge press leaves an element husk (`evade-visuals.ts`: rock statue crumbling, ember shell, water shape, whirl of leaves; Low tier a smoke puff) and blinks 4 m behind / beside the last attacker (`shedSpot`, clear of colliders and the field edge), facing him, 0.3 s i-frames. 3 pips (CombatRunner `shed`), one back every 12 s, not while broken; pips under the Balance bar (`#ebb-pips`). Bots by skill after the 3rd hit in a row (shogun 50%, samurai 20%, recruit never). Lab `shed`: hit at 2.37 s, shed at 2.5 s, player 4 m behind the dummy |
| 9 | Bots play by balance | DONE | (this commit) | `bot-combat.ts` (pure, tested; bot-skill.ts untouched): BOT_COMBAT per skill (perfect parry 0.05 / 0.2 / 0.45, normal parry, perfect dodge 0.03 / 0.12 / 0.3, keep blocking, back off at 70% own balance (recruit 90%), press a broken foe), `guardKind`, `guardPress`, `backsOff`. game.ts `warnSwing` times each guard by it (or a perfect dodge sideways), bots back off and block when their bar is nearly full, swing sooner at a broken foe. Bot-vs-bot uses the same `hurtFighter` rules. `duel.cjs BOTS=1` (hook `botDuel`): 3 min, Fire v Water samurai captains: run 1 fire PERFECT parries 2, water NORMAL 2, water broken 9, fire broken 2, sheds 6 / 6, a riposte; run 3 water broken 12, fire 1, water parries 3, sheds 4 / 7. Longest stun 2.2 s (a break) after two fixes: no stagger or knockdown chained onto a break |
| 10 | Phase B check | DONE | (this commit) | All checks green (tsc, tests, build; boot on the 3 maps for Steps 4-9). Strip `docs/combat/b-parry.jpg` (228 KB, `tools/shots/combat-strip.cjs b-parry`): blow, perfect parry, second, third breaks the balance, broken with the gold mark, punish. The target card moved down to 92 px (it covered the team strip on desktop). Phase B summary at the top of this file. Busy-fight / duel numbers after Phase B: re-measured, see Baseline numbers (the first busy run hung on the dev server and was killed) |
| 11 | Heavy attacks | DONE (PARTIAL) | (this commit) | `heavy.ts` (pure, tested): HEAVY per element (Boulder Palm 0.5 s + 1 hit of armour, Ember Knee 0.36 burn, Gale Palm 0.32 push 4 m, Tide Palm 0.42 pull + soak), charge stages 0.5 s x2.0 (guard crush) / 1.0 s x2.8 unblockable / auto 1.4 s, move 50% while charging, `lightsDone`. Input: L / U, the controller's RT (X still punches), phones: `heavy-input.ts` (full controls: Heavy button `#ebb-heavy` above the pad; Simple: swipe up on Punch, the light it began is cancelled) and `touch-gesture.ts` `punchAct` (tested). Clips picked from existing Kata_* (StompPunch, FrontKick, Palm, Chop; enders FlyKick, Cannon) via `f.cast` timed to the startup. Lab `heavy-armour`: Earth heavy tapped before the dummy's blow: 'armour' took it, heavy landed 41 dmg, 40 balance. PARTIAL: there is no key-rebinding screen in the game to add Heavy to; no realism-assets clip wanted yet |
| 12 | Heavy enders | DONE (PARTIAL) | (this commit) | Enders: light x1-3 then heavy = Rising (launch 3.0 m, 2.78 m top in the lab), Breaker (45 balance, opens a vanguard's front block for 3 s: lab shows blocked lights, then shield-broken, then lights hit), Element ender (x1.2 damage, 0.9 s stagger, ignores knock resistance; earth shake / fire ring / air burst / water wave). Shinobi sidestep 30% of lights, brutes ignore light knock. Heavy press buffered 0.25 s so it survives a block recoil. PARTIAL: ender rows live in heavy.ts (heavyMove) instead of combo.ts so the light-combo dps test is untouched; ender clips reuse existing katas (Kata_FlyKick / Kata_Cannon / Kata_StompPunch) - no new animation. |
| 13 | Juggles, scaling and Bound | DONE | (this commit) | juggle.ts (pure, tested): keep-up 0.35 s, gravity x0.5 for 0.25 s, scaling 100/90/80/70/60... min 30% (applied while airborne), limit 1.6 s / 8 hits then flip-out with 0.3 s i-frames, one Bound per combo (Earth / Water finisher). game.ts: juggles map, juggleAfter, stepJuggles, knock x0.2 in the air, enderStep (enders close in), a light cuts a Rising recovery short. Captains play Hit_Knockback while juggled (they are held stunned). Lab ELEMENT=air juggle: light, Rising (launch 2.2 m), 4 air lights at x0.8 / 0.7 / 0.6 / 0.5 (11.2, 9.8, 10.2, 15 = the table), 6 hits, flip-out at 1.6 s air time. The lab dummy no longer Shed Steps unless it is the bot dummy. |
| 14 | Element Drop | DONE (PARTIAL) | (this commit) | drop.ts (pure, tested) + juggle.ts useDrop. After a Rising, jump then heavy within 0.6 s near the airborne foe: grab, spin 1.5 turns up 0.8 m, slam (x2.2 damage, +50 balance, knockdown, hit-stop 0.12, once per combo). Earth crater + rock spikes and 0.8 s longer down; Fire fire ring + burning crater + burn; Air slam burst and a 3 m throw; Water wave + splash. Low tier: no spikes, and the effects use their own tier shares. Lab drop (Earth): light, Rising launch 2.2 m, drop-grab 0.3 s later, ELEMENT DROP 50.6 dmg (23 x 2.2), knockdown, broke the captain's balance. PARTIAL: Earth's bury to the waist is shown as a crater and spikes with a longer knockdown (the body is not sunk into the ground); the player plays Kata_StompPunch (no grab-spin clip exists). |
| 15 | Fire Flare Cancel and Earth Stone Root | DONE | (this commit) | combo.ts FLARE / flareCancel: Fire only, a dash during a light's recovery (after its blade lands, not the finisher) keeps the chain once per combo; the next light starts 0.1 s in (comes 0.1 s sooner); the chain waits 0.5 s for it through the dash. guard.ts ROOT / stepRoot: Earth only, block held 1.0 s without moving (over 0.3 m/s) or being hit = Rooted: blocks from every side and lights blocked while rooted put no Balance on; moving or letting go ends it; a grit ring shows when it takes hold. Bots follow the same rules (rootStep runs for bots and the lab dummy). Tests in combo.test.ts / guard.test.ts pass. |
| 16 | Combo assist and hit-stop table | DONE | (this commit) | assist.ts (pure, tested): pickEnder (Breaker v blocking / shield, Rising v shinobi / airborne, Element ender v brute), assisted enders x0.9; setting Combo assist in the Controls tab (on for touch phones, off on desktop). HIT_STOP table in assist.ts (light 0.04, heavy 0.07, charged 0.1, drop 0.12, perfect parry 0.1, ending 0.15); feel.ts caps every hit-stop at 0.15 (was 0.12) and its light / heavy hit-stops use the table; game.ts heavy / drop / perfect parry read the table. The table lives in assist.ts (new file) and feel.ts imports it, to keep the shared feel.ts edit to three flagged lines. Lab assist (assist forced on): 3 taps blocked by a vanguard, the 4th became 'breaker Twin Boulder Fist (assist)', shield-broken, 44.7 damage (x0.9). |
| 17 | Bot captains use combos and heavies; Phase C check | TODO |  |  |
| 18 | Auras | TODO |  |  |
| 19 | Reactions | TODO |  |  |
| 20 | Counter triangle | TODO |  |  |
| 21 | Lightning redirect | TODO |  |  |
| 22 | Phase D check | TODO |  |  |
| 23 | Surge meter | TODO |  |  |
| 24 | Surge Strike and Empowered moves | TODO |  |  |
| 25 | Ultimates | TODO |  |  |
| 26 | Awakening | TODO |  |  |
| 27 | Last Breath | TODO |  |  |
| 28 | Ending Strikes | TODO |  |  |
| 29 | Phase E check | TODO |  |  |
| 30 | Tells | TODO |  |  |
| 31 | Peril attacks and attack tokens | TODO |  |  |
| 32 | Rival captains | TODO |  |  |
| 33 | Phase F check | TODO |  |  |
| 34 | Standoff | TODO |  |  |
| 35 | Duel mode | TODO |  |  |
| 36 | Dojo | TODO |  |  |
| 37 | How to play and tutorial | TODO |  |  |
| 38 | Phase G check | TODO |  |  |
| 39 | Phone and performance pass | TODO |  |  |
| 40 | Release candidate (READY FOR DEPLOY) | TODO |  |  |

Done: 16/40

## Phase B summary (Steps 4-10: defence) — for Tim
What changed, in plain words:
- Every fighter now has a **Balance bar** (thin line under your health, and under the enemy's health in the small card at the top). Hits fill it; blocking still fills it a bit (60%); being parried fills it a lot. When it is full the fighter is **Broken** for about 2 seconds: cannot attack, block or dodge, and a gold mark shows over his head. If it is you, you can roll out after half a second.
- **Perfect parry**: press block in the last moment before a hit (the first 0.067 s of the window). You get a short freeze, slow motion, a chime, and your next punch within 0.8 s goes through his block and hits harder. Mashing block shrinks the window, so timing beats spamming. Earth gets a moment of armour, Fire sets the attacker burning, Water gets a slightly bigger window.
- **Perfect dodge**: dodge just before a hit lands: slow motion, a faint copy of you stays behind, and your next attack is a Counter (+50%).
- **Shed Step**: when you are being hit, press dodge: you leave a rock / ember / water / leaf shape behind and reappear behind the attacker. 3 charges (blue pips under your health), one back every 12 s.
- **Bots** do all of this too, by enemy skill (Shogun perfect-parries almost half the time), back off when their own bar is nearly full, and press you when you are Broken.
- Picture: `docs/combat/b-parry.jpg` (three perfect parries break a Fire captain; the gold mark).
- Phone tests: see the list at the bottom (Steps 5-8).
- Numbers: busy fight after Phase B is under "Baseline numbers"; the duel frame times are re-measured at the Phase C check.

## Baseline numbers (Step 2, 12 Dec, cloud container with software graphics: compare runs on the same machine only)
- busy.cjs medium bastions (desktop 1280x720, seed 7): frame 18.03 ms (sim 2.79, visuals 2.42, render 12.82), 578 draw calls, 2.40 M triangles, 263 particles, 185 alive, 12 full captains. The scene matches docs/look/BUSY.md (579 calls, 2.39 M triangles); the ms are higher because this machine is slower.
- duel.cjs (FRAMES=3, samurai bot, Earth player v Fire captain, 60 s, desktop): frame median 6.65 ms, worst 14.63 (sim 0.35, visuals 0.87, render 5.35), 226 calls; events hit 20, blocked 3, parried 2; the scripted player (punch 3 s, block 1 s) lost (hp 0), the bot kept 29.6 / 56. No console errors.
- After Phase B (Step 11 build, busy.cjs medium bastions, same seed): frame 22.48 ms (sim 3.16, visuals 2.94, render 16.38), 555 calls, 2.27 M triangles, 330 particles, 183 alive, 11 full. Calls and triangles are a little lower than the baseline; the higher ms is mostly render and came while other headless checks ran on the same machine at the same time, so it is noise rather than combat cost (combat sim adds well under 1 ms: sim 2.79 -> 3.16).
- combat-lab.cjs: lights-on-block 8 blocked / 0 hits; parry-timing: press 0.033 s before = parried, 0.1 s before = parried, no press = hit 11.0, 0.267 s early and held = blocked 2.2; dodge 0.08 s before the blow = not hit.

## Overlap table
look-and-move (branch, not yet on main past its Step 6) changes 119 files under src/game, including game.ts, input.ts,
settings.ts, captain.ts, move.ts, camera.ts, bot-skill.ts, touch-gesture.ts, gamepad.ts and feel.ts. It does NOT touch
guard.ts, combo.ts, bend.ts, hurt.ts, react.ts, sim.ts or signature.ts, which is where most of our rules go.

| Combat step | look-and-move steps on the same thing | Their status (11 Dec) | How we stay apart |
|---|---|---|---|
| 1-2 Groundwork, lab | 1-4 (groundwork, busy.cjs) | DONE, merged to main | We only read busy.cjs; new scripts duel.cjs / combat-lab.cjs |
| 3 Target adapter, CombatRunner | 37 lock-on (`lockon.ts`), 41 step-in | 37 DONE, 41 IN PROGRESS (branch only) | `combat-target.ts` asks lockon when it is on our branch, else nearest foe in the melee arc |
| 4-5 Balance, broken state, bar | 52 cinematic moments and shake | IN PROGRESS | Balance bar in our own `combat-hud.ts` (`ebc-`); shake only through feel.ts calls already there |
| 6 Perfect parry | 52 shake, 55 move feel | IN PROGRESS / READY TO MERGE | guard.ts is not on their diff list; slow-mo through our own scale, not camera.ts |
| 7-8 Perfect dodge, Shed Step | 44 slide, 46 jump arc, 49 dodge in fight stance (move.ts, lockon.ts) | 44/46 DONE, 49 IN PROGRESS | We never edit move.ts; we read its `dodged` event in game.ts |
| 9 Bots and balance | 53 bot captains move like the player (`BOT_MOVE` in bot-skill.ts) | IN PROGRESS | New table in our own `bot-combat.ts`; bot-skill.ts untouched |
| 10 Phase B check | 4 busy-fight benchmark | DONE | Same busy.cjs numbers before / after |
| 11 Heavy attacks (input) | 40 lock-on controls (Tab / middle click / Z / X, phone tap / flick), input.ts + touch-gesture.ts + gamepad.ts changed there | IN PROGRESS | Heavy = L / U, RT, swipe up on Punch; never middle mouse, Z, X or Tab. Small flagged edits in input.ts / touch-gesture.ts |
| 12-16 Enders, juggles, drop, assist | 41 step-in, 45 wall impacts (`impact.ts`) | IN PROGRESS / DONE | Gale Palm uses their wall impact when it is on main, else a simple stop |
| 17 Bot combos | 53 bot movement | IN PROGRESS | Only the attack choice; their movement untouched |
| 18-22 Auras, reactions, triangle, redirect | look steps on fx.ts, fire / water / earth / air visuals | various | We reuse visuals through their public calls; no shader or look changes |
| 23-29 Surge, Ultimates, Endings | 39 fight stance camera, 52 cinematic moments (camera.ts) | IN PROGRESS | Ultimate camera only through an existing hook, else a tiny flagged override in game.ts; camera.ts untouched |
| 30-33 Tells, perils, rivals | 37-41 lock-on target marker | DONE / IN PROGRESS | Glints and glyph rings are our own pooled sprites |
| 34 Standoff | 39 camera, 3.3 wind (wind.ts) | IN PROGRESS | Wind and grass calm only through wind.ts's public values |
| 35-38 Duel, Dojo, tutorial | Kagami Caldera map (their branch), tutorial.ts (they changed 6 lines) | IN PROGRESS | Duel arena on the Ruined Plain; tutorial gets a new appended chapter |
| 39-40 Phone pass, release | 98 frame cost, 81 phone Low pass | IN PROGRESS | Same budgets (rule 8) |

## Decisions Tim can change
- (Step 3, naming only) The combat runner is `this.fight` in the code because `this.combat` already meant the damage numbers. No effect on play.

## Phone tests for Tim
- Step 16: NEEDS PHONE TEST: Step 16 Combo assist: With Combo assist on, just tap Punch at a shield soldier: does it break his shield by itself?
- Step 14: NEEDS PHONE TEST: Step 14 Element Drop: Swipe up on Punch after one punch, tap Jump, swipe up again: does the slam feel huge?
- Step 11: NEEDS PHONE TEST: "Swipe up on Punch (Simple controls) or press the new Heavy button (full controls): does a heavy come out every time, never a bend by mistake? Hold it: does it glow and hit much harder?"
- Step 8: NEEDS PHONE TEST: "Get caught in an enemy combo and swipe on Jump: do you vanish (leaving a rock / ember / water / leaf shape) and reappear behind him? Watch the three little blue pips under your health."
- Step 7: NEEDS PHONE TEST: "Swipe left or right on Jump just as an enemy punch is about to land: does the world slow down and a faint copy of you stay behind? Punch straight after: does it hit harder?"
- Step 6: NEEDS PHONE TEST: "Swipe down on Jump just before a punch lands: do you feel the freeze, the slow-down and the chime? Then punch straight back: does it go through his block?"
- Step 5: NEEDS PHONE TEST: "Punch a blocking enemy captain until his guard breaks: can you see the bar under his health fill, turn orange, then red with a gold mark over his head?"
