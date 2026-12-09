# Last Stand: plan (MASTER_PLAN Phase 9)

Tim (9 Dec 2026): a new game mode on a new map from the map system (8.7). It should be an Earth-nation fortress, horde-survival style like a "zombies" mode. Five benders defend it as one team: Fire, Water, Earth, Air, and one who can bend all four. They hold out against about 100 enemies. The all-element bender wears every element's colours, has a few moves from each element that he swaps through, and goes into a **super mode** after enough kills. In super mode he flies inside a wind bubble with rock, fire and water circling him, and he can shoot each one. Build it in step-by-step chunks.

Names in this plan are working names (ours, not from any show). Tim can rename anything.

- Mode: **Last Stand**
- Map: **Stonegate Hold**
- The all-element bender: **the Harmonist**
- His super mode: **Harmony Storm**
- The enemy: **the Hollow Legion**

House rules for every step: the same rules as every step so far.

- Realistic looks, with before / after pictures in `docs/master-plan/`.
- A pure rules module with a test for every rule.
- `npx tsc --noEmit`, `npm test` and `npm run build` stay green.
- No slowdown on a phone.
- Bump `public/sw.js` when a step ships.
- A HANDOFF.md entry per step.

---

## The match in one paragraph

You pick one of the five heroes, and the other four are allies run by the game. The match starts inside Stonegate Hold, a walled mountain fortress in a narrow valley, guarding the **Heartstone** at its centre. The Hollow Legion attacks in **10 waves** that grow from 12 enemies to **100** in the last wave. They pour out of three war camps and pound on the fortress's three gates. Between waves you get 20 seconds to breathe: everyone heals, the downed get back up, and broken gates mend a little. A hero who falls is **downed**, not dead: a teammate standing next to them for 3 seconds brings them back. You **lose** if the Heartstone breaks or all five heroes are down at once. You **win** by holding through wave 10. After that, an optional **Endless** setting keeps the waves coming for a high score.

---

## Step 9.1: Stonegate Hold (the map)

> **Replaced (9 Dec 2026):** Last Stand runs on the Ruined Plain (MASTER_PLAN 8.8), made two-sided: your side's two cities to one end, the two cities that send the waves to the other. The Heartstone is your city's core. What 9.1 planned for the fortress (three gates, wall walks, war camps) is not built; 9.2 below was built on the plain.

**Goal:** a second map that feels like an Earth-nation fortress: one huge stone stronghold in a mountain pass, with enemy camps outside.

**The map system needs one extension.** Today every map has four walled cities (`MapDef.bases`, and `mapProblem` insists on all four). Add an optional style per base to `MapDef`:

```ts
/** What stands at each base spot: a walled city (default), an enemy war camp, or nothing. */
sites?: Partial<Record<ElementId, 'city' | 'camp' | 'none'>>
```

- `cities.ts` / `bases.ts` draw a **war camp** for `'camp'`:
  - tents in rings, palisade stakes, banners of the Hollow Legion, smouldering fires, weapon racks;
  - no stone wall, no gate, no core;
  - the camp's centre is where enemies come out.
- `mapProblem` checks walls and plateaus only for `'city'` sites.
- The first map has no `sites`, so its fingerprint (`tools/maps/snapshot.ts`) stays identical. A test proves it.

**Stonegate Hold, the numbers:**

| What | Value | Why |
| --- | --- | --- |
| Earth site | `city` at (0, -70), facing the valley mouth | The fortress the heroes defend |
| Fire, Water, Air sites | `camp` at about (-100, 90), (0, 120), (100, 90) | Three enemy war camps fanned out down the valley |
| `fieldLimit` / `worldHalf` | 150 / 175 | About the first map's size |
| `terrain.hills` | Lower amplitude on the valley floor; steep `rim*` (rimHeight 26, rimWidth 40) | Mountain walls on three sides, so the fight funnels |
| `ridges` | Four rock spurs between the camps and the fortress | They split the horde into lanes and make choke points |
| `hazards` | Two small lava cracks near the camps, none near the fortress | Danger on the enemy side only |
| `lagoon` | `null` | No moat |
| `centrePost` | "Valley Shrine" | Not used by Last Stand, but Conquest still works on the map |

**Fortress changes (Earth city drawing, used only when a map asks for it):**
- **Three gates instead of one:** front, left and right.
  - Each gate is the existing breakable gate (`createGate`, 2200 hit points for Earth).
  - Needs `gateSpot` and `routeTo` to take a gate list. Today they have one gate per city: a pure change in `base-plan.ts` with route tests from 16 angles, as 8.2 did.
- **Wall walks** the heroes can stand on: ramps up inside each gate. Heroes can hold the wall like a real siege; enemies can't climb.
- **The Heartstone** replaces the core in the plaza: a big glowing green crystal on a stone pedestal, using the existing core with a new look. It has 6000 hit points and pulses faster as it takes damage.
- **Look:** the 8.2 Earth city style, made grander. The tall granite walls, green glazed roofs, stone lanterns and the 8.2 roof and plaster look from the graphics pass stay. Add mountain cliffs behind, pines on the slopes, and mist in the valley.

**Test (`maps.test.ts`):**
- the map passes `mapProblem`;
- routes from each camp reach every gate;
- no camp is inside the fortress;
- the first map's fingerprint is unchanged.

**Pictures:** the valley from above, each gate from outside, the wall walk, a war camp.

---

## Step 9.2: The Last Stand mode (rules and waves)

**Goal:** the mode exists end to end with the heroes we have today (four element captains plus the player), and plain enemies.

**Pure module `src/game/stand.ts`** (no three.js), tested in `stand.test.ts`.

**Tuning numbers (`STAND`):**

| Setting | Value |
| --- | --- |
| Waves | 10 |
| Enemies per wave | 12, 18, 25, 32, 40, 50, 60, 72, 85, **100** |
| Break between waves | 20 s |
| Revive | 3 s standing next to the downed hero |
| Bleed-out | 30 s (then out until the next wave) |
| Heartstone | 6000 hit points |
| Gate mend per break | 25% |
| Most enemies alive at once | phone 60, desktop 95 |
| Spawn pace | one enemy every 0.4 s per camp until the wave's count is out |

**Functions:**
- `waveSize(wave, difficulty)`: Recruit × 0.7, Shogun × 1.25.
- `spawnPlan(wave, aliveNow, cap)`: how many to release this tick and from which camp. The camps take turns, and a camp whose lane is blocked sends fewer.
- `standStatus(view)`: one of 'break', 'wave', 'won' or 'lost'.
  - Lost when the Heartstone is broken or no hero is standing.
  - Won when wave 10 is cleared.
- `reviveStep(downed, helperNear, dt)` and `bleedOut(...)`.
- `objectiveLine` text for each phase, for example "Wave 7 · 43 left" or "Next wave in 12".

**In `modes.ts`:**
- `ModeId` gains `'stand'`.
- Its `MODES` entry has:
  - win rule `'waves'`;
  - respawn rule `'revive'`;
  - systems: no Conquest posts, no city towers for the enemy, and gate towers on for the heroes.
- Team setup **`'squad'`**: the five heroes on team 0, the horde on team 1. TypeScript flags every `switch` that needs a branch, as the file already promises.

**Match setup panel:**
- Picking Last Stand shows only the rows that apply: **Map** (defaults to Stonegate Hold), **Your hero** (step 9.3), **Enemy skill** and **Weather**.
- Army and Teams rows are hidden.

**Game side (`game.ts`):**
- `tickSpawns` asks `spawnPlan` in this mode.
- `checkEnd` asks `standStatus`.
- The wave banner goes in the top centre (`ebk-` HUD area): "Wave 3", then "They are coming".
- The end screen shows waves held, kills per hero, revives and time.

**Account:** XP for a Last Stand is 30 per wave held + 2 per kill, plus a win bonus (`account.ts` `ACCOUNT.xp`, tested).

**Check:**
- a scripted match with `advanceSim` runs all 10 waves with the heroes made invulnerable;
- the end screen is right;
- `stand.test.ts` covers the wave sizes, the spawn cap never being exceeded, revive and bleed-out timing, and the win / lose rules.

---

## Step 9.3: The five heroes

**Goal:** five named heroes, one per element plus the Harmonist. The player chooses one; the game plays the other four as allies.

| Hero | Element | Role in the squad | Uses (all existing moves) |
| --- | --- | --- | --- |
| Fire hero | Fire | Damage: clears crowds | Combo punches, Fire Volley, Fire Wheel, Flamethrower |
| Water hero | Water | Support: slows and **heals** (new: a 2 s healing water ring round them, every 20 s) | Water Whip, Ice Daggers, Geyser |
| Earth hero | Earth | Tank: holds a gate | Earth Wave, Boulder Toss, Fissure; Bulwark walls block a breach |
| Air hero | Air | Mobility: rescues and revives fastest (revive 2 s instead of 3) | Air Cannon, Wind Blade, Tornado; flight |
| The Harmonist | All four | Flex: builds the super meter (steps 9.5 and 9.6) | A few moves from each element |

**Allies (bot brains, `brain.ts` / `squad.ts` style pure rules, tested):**
- Each ally has a **post**, a gate or the wall above it:
  - Earth hero at the gate with the most enemies;
  - Fire hero on the wall walk over the busiest lane;
  - Water hero near the most hurt teammate;
  - Air hero roaming to whoever is downed;
  - the Harmonist with the player, or at the Heartstone.
- **Revive comes first:** a downed teammate within 25 m pulls the nearest ally unless that ally is downed or under 30% health.
- When enemies reach the Heartstone plaza, everyone falls back to it.
- They use the existing Enemy skill numbers (`bot-skill.ts`) for blocking, dodging and combos, at Samurai level whatever the enemy skill is.

**Downed state:**
- The hero kneels; it reuses the existing knockdown pose held, with a slow red pulse.
- A ring on the ground fills while someone revives them.
- The player, when downed, can still look around and sees a "Hold on, help is coming" countdown.

**HUD:** five small hero cards down the left edge on the phone layout. Each shows element colour, health, downed state and, for the Harmonist, his super meter. They must not overlap the gear or "?" (re-check 1280×800 and 844×390, as CLAUDE.md asks).

**Pictures:** the hero picker, the five heroes lined up at the gate, a revive in progress.

---

## Step 9.4: The Hollow Legion (100 enemies)

**Goal:** the horde looks and fights like an army that keeps coming, and 100 of them run on a phone.

**Enemy types:** they reuse the rigged soldiers and their crowd level from step 3, with new looks.

| Type | Share | Behaviour | Look |
| --- | --- | --- | --- |
| Raider | 55% | Charges the nearest hero or gate; punch combos | Dark, ragged armour, a bone-white mask, a torn grey cloak |
| Slinger | 20% | Hangs back 15-25 m and throws element shots (the existing bends, weaker) | Lighter armour, a hood, a glowing hand in its element's colour |
| Brute | 15% | Big (×1.4 size), slow, goes for gates and the Heartstone, staggers heroes | Heavy plate, a horned mask |
| Warlord | 1 per wave from wave 5 | A boss with 8× health who uses Arts and signature moves (the existing captain brain at Shogun skill) | A captain model with a dark crown and a cloak of smoke; a health bar over it |

- All enemies share the Hollow Legion's colours: dark iron, bone and a sickly violet glow.
- The masks and glow make them read at a glance as one army, even at the crowd level (the colours are baked into the crowd mesh's vertex colours already).

**AI:**
- Squads (`squad.ts`) march down the lanes to a gate.
- At a shut gate they hit it until it breaks: the existing `breach` rule.
- Brutes go straight for gates.
- Slingers stop at range.
- Once a gate breaks, the lane pours through to the Heartstone and attacks heroes on the way.
- Thinking is cheaper far from the player (the plan item from 8.3): enemies more than 60 m away re-think every 0.5 s instead of every tick.

**Performance target (measured, not guessed):**
- The step-3 crowd benchmark in this container is 101 fighters at 43 ms of frame work in software rendering; a phone GPU is much faster.
- Run `tools/shots/crowd.cjs` with 105 fighters (5 heroes + 100 enemies) on Stonegate Hold, and use `lodScale(2)` to mimic a phone screen.
- If it is too slow, keep the alive cap at 60 on phones: the wave still totals 100, they just keep streaming in.
- Report frame times for 40, 60 and 100 alive.
- Bodies of the dead sink into the ground after 4 s, so they don't pile up.

**Pictures:** wave 10 coming down the valley from the wall; a brute at a gate; a warlord.

---

## Step 9.5: The Harmonist (the all-element bender)

**Goal:** the fifth hero, who looks and plays like all four elements in one.

**Look:**
- A new captain model, made by recolouring at load in `captain.ts` `finishElement`; no new GLB is needed.
- His armour wears **all four colours**, each placed where it reads best:
  - Earth green on the legs and boots;
  - Fire red on the chest and shoulder guards;
  - Water blue on the arms and gauntlets;
  - Air orange and pale yellow on the robe and sash;
  - gold trim tying them together.
- The emblem on his chest is a circle split into four quarters, one per element. It glows in the colour of his current stance.
- His fists show the current stance's element: flames, a water skin, a rock shell or wind wisps. This reuses `fist-visuals.ts` / `updateFists`, keyed on his stance instead of his faction.

**How he plays: four stances, a few moves each:**
- The **Swap** button (R, LB, or a swipe on the phone's element button, as in 8.6) turns him to the next stance in a fixed circle: Fire → Water → Earth → Air → Fire.
- Swapping is instant, and the emblem and fists change colour, with a short burst of that element round him.
- His punch combo takes the current stance's element: its look, its knockback and its effects.
- The element button uses that stance's move. Each stance has **two moves**, and a quick double-tap of the element button picks the second.

| Stance | Move 1 (tap) | Move 2 (double-tap) |
| --- | --- | --- |
| Fire | Fire Volley | Flamethrower (hold) |
| Water | Water Whip | Ice Daggers |
| Earth | Boulder Toss | Earth Wave |
| Air | Air Cannon | Tornado |

**Balance:**
- All his moves cost **25% more Energy** than the single-element heroes' and hit **15% softer**, so the specialists stay worth playing.
- His strength is choice: the right element for each moment.
- **Stance flow bonus:** using a move within 2 s of swapping costs no extra, which rewards weaving through the elements.

**Pure rules (`src/game/harmonist.ts`, tested):**
- `nextStance`;
- `stanceMoves`;
- `moveCost` (with the flow bonus);
- `damageScale`;
- `stanceColor`;
- `pickBotStance`: the bot Harmonist picks the stance that counters the nearest enemy group. Fire against packed crowds, Earth against brutes, Water when hurt (it slows them), Air when surrounded.

**Pictures:** the Harmonist from the front and the back, all four stances side by side, a stance swap mid-burst.

---

## Step 9.6: Harmony Storm (the super mode)

**Goal:** the Harmonist's earned power moment: flying in a bubble of wind with rock, fire and water whirling round him, picking enemies off with each element.

**Charging it:**
- The **Storm meter** fills: a kill 5%, an assist 2%, a revive 5%, and a move that hits 3 or more enemies at once 3%.
- About 20 kills fill it. The meter is kept between waves.
- When it is full, his hero card glows and the element button shows the storm icon.
- Holding the element button for 0.6 s starts the storm.
- A bot Harmonist starts it when 10+ enemies are within 20 m, or when the Heartstone is under 40%.

**Going in (1.2 s):**
- He rises off the ground in a spiral of leaves and dust, the four elements gathering round him.
- The camera pulls back a little.
- One deep chord sounds, on the music's own scale.
- There's a slow motion of 0.3 s (not with Reduce Motion).
- Every enemy within 8 m is knocked down by the shock.

**In the storm (15 s, or until he lets go):**
- **Flight:** free flight like the existing flight (2.7), but faster (×1.4) and with no stamina limit. He stays 3-8 m above the ground.
- **The bubble:**
  - a clear sphere of moving air about 2.5 m across round him, drawn with the existing screen ripple from Air (`HeatHazeShader` `uRip`) plus a faint swirling shell;
  - grass flattens in a ring under him (`waveGrass`), and dust and leaves are pulled round the bubble.
- **The orbit:** 12 pieces circle him on three tilted rings, four of each:
  - **rocks** (scanned rock, `rockMaterial`) on a slow outer ring;
  - **fireballs** (the existing fireball flame and embers, a flickering light) on the middle ring;
  - **water orbs** (the 6.2 water look, wobbling) on the inner ring.
  - Air is the bubble itself.
  - They spin faster as he flies faster.
  - Drawn as one instanced mesh per element, so it's cheap.
- **Shooting:**
  - **Punch** fires the next piece in the orbit at the enemy nearest his aim, in turn: rock, fire, water, rock, and so on. Each flies as that element's shot:
    - a rock bursts in chunks and dust and knocks down;
    - fire bursts and burns;
    - water splashes, soaks and slows.
  - A fired piece regrows in its ring after 1.5 s.
  - Holding Punch fires every 0.15 s (a stream).
  - The **element button** throws an **air blast**: the bubble pulses out and throws back everyone within 10 m (the Air Cannon at ×2 size).
- **Defence:** he takes 50% damage, can't be staggered or knocked down, and still dies if his health runs out.

**Going out:**
- After 15 s, or if he holds the element button again to end it early, he drops with a **landing slam**: every orbiting piece crashes down round him at once, in a ring of craters, fire, splashes and dust.
- The camera shake follows the 6.3 rule (it fades with distance).
- The meter empties.

**Pure rules (`src/game/storm.ts`, tested):**
- `stormGain(event)`;
- `canStart(meter)`;
- `orbitPoint(ring, i, t, speed)`;
- `nextShot(cursor)`;
- `regrow(dt)`;
- `stormDamage`;
- `slamRing`;
- `botWantsStorm(nearEnemies, heartShare)`.

**Sound:** a low roaring wind loop with crackle, stone grind and water rush mixed in by distance; each shot's own cast sound (`element-sfx.ts` cues already exist); the slam uses `finisher` plus each element's land sound.

**Pictures:** start, mid-storm with the bubble and orbit, a shot of each element leaving, the landing slam. Also a phone-sized frame-time check while the storm is up with 60 enemies.

---

## Step 9.7: Polish and balance

- **Music:** `score.ts` moods per wave (calm in the break, battle in the wave, heavier drums on warlord waves, a rising theme in Harmony Storm). There's a stinger for each wave cleared and for the Heartstone under 25%.
- **Announcer lines** (text banners plus a gong): "Wave 5. A warlord leads them.", "The east gate is breaking!", "The Heartstone is under attack!" and "Wave 10. Their whole army."
- **Score and records:**
  - best wave and best kills per hero, kept in the account (`eb_account`);
  - a "Stonegate Hold: held" trophy in `progress.ts`;
  - an **Endless** setting after wave 10 for a high score.
- **Balance pass:** play all ten waves with each hero at each Enemy skill and log win rates and time per wave from scripted runs.
  - Target: Samurai skill is won about 60% of the time by a decent player.
  - The Harmonist's storm should come 2-3 times a match.
- **Phone check:** three-button controls (8.6) work for every Harmonist action:
  - swipe on the element button swaps stance;
  - double-tap uses the second move;
  - hold starts the storm;
  - Punch shoots in the storm.

---

## Order and size

| Step | What | Depends on | Size |
| --- | --- | --- | --- |
| 9.1 | Stonegate Hold map + map system `sites` + three gates | 8.7 maps | Large |
| 9.2 | Last Stand rules, waves, revive, setup, end screen | 9.1 (any map works for testing) | Large |
| 9.3 | Five heroes, ally brains, downed / revive, hero HUD | 9.2 | Medium |
| 9.4 | Hollow Legion types, looks, AI, 100-enemy benchmark | 9.2, step 3 crowd level | Large |
| 9.5 | The Harmonist: look, stances, moves | 8.5 moves | Medium |
| 9.6 | Harmony Storm | 9.5 | Large |
| 9.7 | Music, announcer, records, balance | everything | Medium |

9.1 and 9.5 don't touch the same files, so two chats can build them at the same time. 9.2 → 9.3 → 9.4 go in order.

## Questions for Tim (each has a default, so work never stops)

1. **Did you mean a zombies-style last stand (waves of human raiders), or creepy monsters?** "Call of Cthulhu" could mean either.
   - Default: the Hollow Legion are masked human raiders.
   - If you want monsters, they can become shadowy spirit creatures (smoke bodies, glowing eyes, no faces) with the same rules.
2. **The fourth element:** your message said "Earth, air, fire, wind". I read it as Fire, Water, Earth and Air, plus the Harmonist.
3. **Can the player only be the Harmonist, or any of the five?** Default: any of the five; the Harmonist is the default pick.
4. **Win or endless?** Default: 10 waves to win, with Endless as an option after.
5. **100 enemies:** default is 100 in the final wave, with at most 60 alive at once on phones (they keep streaming in) and 95 on desktop. The full number on a phone depends on the 9.4 benchmark.
6. **Names:** Last Stand, Stonegate Hold, the Harmonist, Harmony Storm, the Hollow Legion and the Heartstone are placeholders.
