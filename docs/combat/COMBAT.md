# Elemental Bastions combat design

The move list and every number, in plain English. This is a copy of "THE DESIGN" (D1-D13) from
`COMBAT_MASTER_PROMPT.md`. When a step changes a number, the new number is written here and the
reason goes in `COMBAT_PROGRESS.md`.

Every name here is original. We borrow timing and structure ideas only, never names, art, sounds or text.

## THE DESIGN

D1. BALANCE (posture). From Sekiro posture, Sifu structure, Nioh Ki break.
- Every fighter has a Balance bar that FILLS as it takes pressure. Max: captain 100, hero / rival 120, crowd soldier 40, vanguard 60, Legion brute 110, warlord 240.
- Balance damage per clean hit: light punches Earth 12, Fire 9, Air 7, Water 9; heavies in D3. A BLOCKED hit puts 60% of its balance damage on the blocker (blocking is not free; Sifu / SF6 Drive drain). A normal parry: defender +4, attacker +30 (heavy hit parried: +45). A PERFECT parry: defender +0, attacker +50 (heavy: +70). Several parries within 1.2 s stack +25% each (Sekiro flurry rule).
- Recovery: starts 1.0 s after the last balance damage (enemies 0.9 s; was 0.6 s, changed in Step 5 because Earth's own combo has gaps of up to 0.95 s and a blocking foe recovered between every hit), 16 per second, x2 while holding block and not being hit (Sekiro), x0 while attacking or staggered. Scaled by health (Sekiro table): health >= 75%: 1.0, 50-75%: 0.66, 25-50%: 0.33, under 25%: 0.15. A fighter with low health is easier to break.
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
- Shed Step (substitution): while in hit-stun (flinch or combo), press dodge: you leave an element husk (Earth: a rock statue that crumbles; Fire: an ember shell; Water: a splash that keeps your shape; Air: a whirl of leaves) and blink 4 m behind or beside the attacker with 0.3 s i-frames. 3 charges (pips under the health bar), one comes back every 12 s. Not while Broken. Bots: shogun (and master, 60%) uses it after the 3rd hit of a combo 50% of the time, samurai 20%, recruit never.

D3. OFFENCE (heavy.ts, juggle.ts). From Ghost of Tsushima heavy enders, For Honor light / heavy, MK1 strings, Tekken juggles, Ninja Gaiden Izuna Drop and Ultimate Technique, Smash direction + button.
- Light = a chain of five blows, punches and kicks mixed (since 23 Dec, every mode and everybody; `combo.ts`): Earth hook, uppercut, snap kick, axe kick, double hammer; Water two whips, crescent kick, heel kick, whirl; Fire two jabs, roundhouse, heel kick, jumping spin kick; Air push, snap kick, vortex, crescent kick, flying double kick. Damage per second is as it was with four. Hit-stop: fist 0.035 s, kick 0.05, finisher 0.11.
- HEAVY (new button, D13): a slower, stronger strike. Neutral heavy per element (startup = seconds to the hit, recovery after it):
  Earth "Boulder Palm": startup 0.50, active 0.10, recovery 0.45, damage x1.8, balance 40, 1 hit of armour during startup (like SF6 Drive Impact).
  Fire "Ember Knee": startup 0.36, active 0.08, recovery 0.36, damage x1.5, balance 28, sets burn.
  Air "Gale Palm": startup 0.32, active 0.08, recovery 0.34, damage x1.3, balance 24, push 4 m (wall impact if a wall is within 4 m, using look-and-move's wall impact if merged, else a simple stop).
  Water "Tide Palm": startup 0.42, active 0.10, recovery 0.38, damage x1.5, balance 30, pulls the foe 1.5 m toward you and soaks.
- CHARGED heavy: keep heavy held. Stage 1 at 0.5 s (blue-white glow on the fists): x2.0 damage, a blocked hit puts 2x balance on the blocker (guard crush). Stage 2 at 1.0 s (gold glow, ringing tone): x2.8, UNBLOCKABLE (must be dodged or parried perfectly). Releases itself at 1.4 s. Moving at 50% speed while charging. (Ninja Gaiden two-stage charge, For Honor unblockable.)
- HEAVY ENDERS after lights (Ghost of Tsushima stance enders, mapped to soldier types so phone players do not need stance buttons):
  After 1 light, heavy = RISING ENDER (launcher; best vs shinobi): pops the foe 2.2 m (soldiers 3.0 m). Earth "Stone Lift" (a pillar under the foe), Fire "Rising Flame Kick" (Kata_FlyKick), Air "Sky Sweep" (pops 3.0 m and you rise 1.5 m with it), Water "Spout Lift" (a water column).
  After 2 lights, heavy = BREAKER (best vs vanguard / shields): balance 45, breaks a vanguard's front block. Earth "Twin Boulder Fist", Fire "Ember Elbow" (1.5 m burst), Air "Palm Gust" (wall splat), Water "Undertow Palm" (pull and soak).
  After 3 lights, heavy = ELEMENT ENDER (after the 3rd light; best vs brutes): ignores brute knock resistance, staggers anything but a rival. Earth "Quake Stamp" (radius 4 m), Fire "Blaze Wheel" (spin kick, fire ring radius 3.5 m), Air "Cyclone Step" (5 hits over 0.6 s pulling foes within 3 m in), Water "Ice Lance" (freezes a soaked foe, D6).
  Ender timings = the element's neutral heavy x1.1 startup, damage x1.2.
- JUGGLES: a launched foe is "airborne" until it lands. Light hits on an airborne foe keep it up 0.35 s each (gravity x0.5 for 0.25 s after each hit). Damage scaling inside one combo (Tekken): hit 1 100%, 2 90%, 3 80%, 4 70%, 5 60%, then -10% per hit down to 30%. Limit: 1.6 s total air time or 8 hits, then the foe flips out (air recovery, 0.3 s i-frames). One BOUND per combo: an Earth slam or Water drag-down that bounces the foe off the ground for one more launch (Tekken Tornado / bound). Built in Step 13: hits are counted from the first hit of a combo, but the scaling is applied only once the foe is in the air (ground combos keep their full damage, so the light combo's balance is unchanged); a foe in the air takes 20% of the knockback; enders step in to the target (up to 3 m, matching a foe still sliding away), and a light cuts the Rising ender's recovery short to chase.
- ELEMENT DROP (Izuna Drop): after a Rising Ender, jump and press heavy within 0.6 s near the airborne foe: grab, spin, slam down. Damage x2.2, balance 50, knockdown. Earth: buries them to the waist 0.8 s; Fire: fire trail and a burning crater; Air: corkscrew, throws 3 m on landing; Water: a water vortex. Once per combo.
- FLARE CANCEL (Fire only, SF6 Drive Rush feel): during the recovery of any light, a dash cancels the recovery once per combo and the next light comes 0.1 s sooner.
- STONE ROOT (Earth only): hold block 1.0 s without being hit: Rooted. Blocks from every side, lights put no balance on you. Moving ends it.
- Combo ASSIST (SF6 Modern auto-combo, phones): setting "Combo assist" (default ON on phones, OFF on desktop). With it on, mashing light picks the ender for you: Breaker vs a blocking or shield foe, Rising vs shinobi or airborne foes, Element ender vs brutes, otherwise the normal finisher (it comes in at the 5th light). Assisted enders deal x0.9 damage (like SF6's simple-input penalty, but smaller).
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
- AS BUILT (Step 20): the planned +15% / +35% / -10% failed the 4-team sim (Fire 35.5%). Tuned to ALIGNED +12% damage, +25% balance, -0.03 s on their parry window; AGAINST -8% damage. Sims (seed 12345): 1v1 earth 45.3%, fire 43.4%, air 59.2%, water 51.2%; 4-team earth 23.3%, fire 31.2%, air 22.1%, water 23.4%. The setting is in the Controls tab (there is no Gameplay tab).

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
- AS BUILT (Steps 18-19): breaking a Freeze (Shatter, Melt) skips the 1 s cooldown, since a Freeze (0.8-1.2 s) is shorter than it. Words are their own pooled labels (reaction-words.ts), not combat-text.ts. Lab: Fire light 18.8 plain, 28.2 as STEAM (x1.5); Earth heavy on a frozen foe 74.2 SHATTER (46.4 plain).

D7. LIGHTNING REDIRECT (Fire, from Sekiro's lightning reversal). If a Lightning (Fire control move) is about to hit you while you are in the air, or you press heavy within 0.25 s of being struck in the air, you catch it and throw it back before you land: no damage to you, the bolt hits the nearest foe in front for x1.2. Fire captains and shogun bots can do it; others only by the airborne rule. Teaches: jump when you see sparks gathering. AS BUILT (Step 21): the bolt flies back towards its caster (the catcher's facing mid-jump is not a good aim) and hits the nearest foe that way. Lab: caught in the air, 73.9 damage to the caster (55 x1.2 x1.12 aligned), the player unhurt; on the ground without heavy the player takes 50.6.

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
- Done in Step 37: `fight-guide.ts` holds the Fighting chapter (12 lines, worded per device: simple phone, full phone, keyboard, controller; each with a Dojo or Duel try-it). How to play has a **Fighting** button that swaps it in. README "Fighting" and `PAD_HELP` (Challenge, Shed Step, Ending Strike) match it.
