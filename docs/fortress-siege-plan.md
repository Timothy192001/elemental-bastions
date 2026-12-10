# Fortress Siege: the plan (MASTER_PLAN Phase 10)

Written 10 Dec 2026 from Tim's request:

> "another game mode called siege where you and your small army of elemental characters that you kind of design
> and build enter one of those fortresses and make it very huge and like a giant castle with walls and lots of
> soldiers guarding it, and it'll be like layers that'll be like trenches and small forts heading towards it, and
> you have to kind of fight your way through this giant army."

This file is the full plan. `MASTER_PLAN.md` Phase 10 lists the steps in one line each and points here. Each
step below says what to build, which files, which numbers, the tests, the pictures to take, and how to know
it is done. **Two Claude Code chats build it at the same time** (see "Two chats" at the end): chat A (the
first chat, the map, the rules and the AI) and chat B (the second chat, the army builder and the fortress art).

---

## The idea in one paragraph

You lead a small war band that you build yourself (up to 4 squads of elemental soldiers: which element, which
class, their armour colours, their banner and their names) against **the Hollow Citadel**, the Hollow Legion's
great fortress. The map is a long valley. Your camp is at the south end; the citadel fills the north end. In
between are **layers of defences**: first a trench line with a wooden palisade and two small watch forts, then a
zig-zag trench line with a stone star fort (the redoubt) and catapult batteries, then a dry moat and the outer
curtain wall with its gatehouse, the outer bailey (barracks, yards), the inner wall, and the great keep where the
**Hollow Shogun** guards the **Hollow Throne**. Each layer is a fight: take its objective and your camp moves up
(a forward spawn), the survivors fall back to the next layer, and the next layer's garrison wakes up. Every
element helps break in differently: Fire burns wood (palisades, gates), Earth raises ramps against walls, Water
freezes a bridge over the moat, Air lifts a fighter onto the wall walk. Win by breaking the Hollow Throne.
Lose if your war band's reinforcements (tickets) run out or the time runs out.

## Names (Tim can change them)

| Thing | Name | Code id |
| --- | --- | --- |
| The mode | **Fortress Siege** | `assault` (the id `siege` is already the old Bastion Siege mode) |
| The map | **The Hollow Citadel** | `hollow-citadel` |
| Your army | **War band**, built in the **Army Builder** | `warband.ts`, `army-builder.ts` |
| The fortress's master | **The Hollow Shogun** (a Legion warlord, bigger and stronger) | `legion: 'shogun'` |
| What you break to win | **The Hollow Throne** (the enemy core, at the keep) | the enemy `Core` |
| The layers | Outer Works, Redoubt Line, the Curtain Wall, the Outer Bailey, the Inner Ward | `FORT_LINES` |

## The map, from the south (your camp) to the north (the keep)

The field is a square (the terrain code needs that), but play runs south to north. Numbers are metres;
`z` grows to the north, `x` to the east. `worldHalf` 250, `fieldLimit` 236. The war band's camp is at
z = -215, the keep's centre at z = +175: about 390 m of fighting, nearly 4 times the Last Stand arena.

```
 z
+236 ─────────────────────── field edge (cliffs behind the keep) ───────────────────────
         ┌──────────────── INNER WALL (20 m) ─────────────────┐
+175     │              ███ GREAT KEEP ███   Hollow Throne      │   5. Inner Ward (raised 6 m)
         │        tower                       tower           │
+118     └──────────────┤ inner gatehouse ├───────────────────┘
          barracks   stables     yard     armoury   barracks       4. Outer Bailey
+ 40 ┌─T────────T────────T─────┤ GATEHOUSE ├─────T────────T────────T─┐  3. CURTAIN WALL (16 m),
     │ weak section             (barbican)            weak section  │     towers 22 m
+ 28 ~~~~~~~~~~~~~~~~~~~~~~~~ flooded moat, 10 m wide, waist deep ~~~~~~~~~~~~~~~~~~~~~~~~~~~~
                                                                   (wall ends at x = ±160,
- 20        battery ▲                                 ▲ battery     cliffs beyond)
- 60   ╲╱╲╱╲╱╲╱╲╱╲╱  ◆ REDOUBT (star fort) ◆  ╲╱╲╱╲╱╲╱╲╱╲╱    2. Redoubt Line: zig-zag trench
                      gate faces south                             crossings at x = ±95 and the
                                                                   redoubt's own gate
-150  ═══╪═══════ palisade ═══════╪══════ palisade ═══════╪═══   1. Outer Works: trench + palisade,
        ▣ watch fort (west)     crossing      watch fort (east) ▣    3 crossings (x = -120, 0, +120)
-215                     ⚑ YOUR CAMP (the war band spawns here)
-236 ─────────────────────── field edge ────────────────────────────────────────────────
     x = -236                                                                       x = +236
```

Layer by layer:

0. **Your camp** (z ≈ -215): tents, the war table, banners in your war band's colours. You and your squads
   spawn here. Nothing enemy within 50 m (safe ground).
1. **Outer Works** (z ≈ -150):
   - A trench 4 m wide and 1.8 m deep across the whole valley (x -230 … +230), with a wooden palisade (stakes,
     2.6 m) on its north lip.
   - Three **crossings** (plank bridges with gaps in the palisade, 8 m wide) at x = -120, 0 and +120.
   - Two **watch forts** (square wooden forts, 22 m across, 5 m walls, a tower in one corner, one gate facing
     south) at x = -150 and x = +150, z = -125.
   - **Objective:** take both watch forts (capture zones like Conquest posts, 9 m radius). Taking one makes it a
     forward spawn.
   - Garrison: about 24 defenders: raiders in the trench, slingers on the palisade and the fort towers, a
     lieutenant (warlord kind) in each fort.
2. **Redoubt Line** (z ≈ -60):
   - A zig-zag trench (teeth 30 m long, 4 m wide, 2.2 m deep) across the valley.
   - The **redoubt**: a stone star fort (4 points, 48 m across, 6 m walls, a gate facing south) in the middle.
   - Two **catapult batteries** (sandbag rings with a catapult; they lob like Earth's tower shots) at
     x = ±110, z = -20.
   - Crossings at x = ±95, plus the redoubt's own gate.
   - **Objective:** capture the redoubt's courtyard. The batteries keep firing until their crews die (each
     battery is a structure with health, like a tower).
   - Garrison: about 32: spear walls (new kind, below) at the crossings, slingers on the redoubt walls,
     brutes, one lieutenant.
3. **The Curtain Wall** (z ≈ +40):
   - A flooded moat (10 m wide, waist deep: you wade through at half speed and can't dodge) at z = +28.
   - The curtain wall: 16 m high, 4 m thick, with a wall walk and merlons. It runs x -160 … +160 and is closed
     off by cliffs beyond.
   - Round towers (22 m high) and a **gatehouse** (25 m) (barbican: two big towers, a portcullis and a gate
     with health) at x = 0.
   - A drawbridge over the moat in front of the gate. It is down; it can be raised in a later version.
   - Two **weak sections** (cracked, patched stone) at x = ±80 that can be broken through.
   - **Objective:** get inside: break the gate, break a weak section, or climb over (ladders, an Earth ramp,
     an Air lift). Then hold the courtyard inside the gate for 10 s.
   - Garrison: about 40: slingers along the wall walk (the height matters: they see far and are hard to reach),
     catapults on two towers, spear walls behind the gate, brutes.
4. **The Outer Bailey** (z +45 … +115):
   - The yards inside the curtain wall: barracks (long halls), stables, an armoury and a training yard.
   - Lanes between them, so the fight is close and crowded.
   - Garrison: about 30 that fall back from the wall, plus the barracks' own.
   - **Objective:** none of its own (it is the way to the inner gate), but the **armoury** (a capture zone)
     gives your war band +15 tickets.
5. **The Inner Ward** (z +118 … +236, raised 6 m on a rock):
   - The inner wall (20 m) and the inner gatehouse, reached by a ramp road.
   - Behind them the **great keep**: 48 m square, 36 m tall, four corner turrets, its door on the south side.
   - The **Hollow Throne** stands in front of the keep door (on its steps, so the fight is outside, where the
     camera works).
   - **Objective:** break the inner gate, then the Hollow Throne (30000 health; it only takes damage while the
     Hollow Shogun is down or out of its 25 m ring).
   - The Hollow Shogun: a full captain in the Legion look, 2x a warlord's health, War Slam plus a new move.

Behind the keep the ground rises into cliffs, and past the edges of the field the valley walls are steep. The
map's `backdrop` is the far land and mountains (as on the Ruined Plain). There is no earth capital: the citadel
itself is the landmark you see from your camp.

## The Long Road (Tim, 10 Dec evening: many small bases before the big one)

> "continue the plan for a [fortress] siege, maybe make it like a bunch of like just little small bases up to the
> big base. I want this to be really, really big, but still good graphics"

The citadel stays as it is (lines 1-5 above become the **last** five lines). South of it the valley grows into
**the Long Road**: about 600 m more of winding road, with **five small bases** you take one after another before you
ever see the trenches. Camp to keep grows from 390 m to about **1 km**. Each small base is its own little fight:
its own wall or fence, a gate, a tower, a garrison of 12-30, one capture zone (two for the twin forts), and it
becomes your forward spawn when it falls. Its survivors run back up the road to the next base.

```
 z
+186   ███ the Hollow Citadel (lines 6-10: Outer Works, Redoubt, Curtain Wall, Bailey, Inner Ward) ███
-150   ═══ Outer Works trench ═══
-260   5. LEGION VANGUARD CAMP   tents in a palisade ring, a signal tower, a horse pen (raider kind)
-360   4. THE WALLED VILLAGE     a hamlet of 10-14 houses in a stone-and-timber wall, a gate at each end
-470   3. TWIN HILL FORTS        two earth-ring forts on hills either side of the road: take both
-580   2. THE FORD STOCKADE      a stream across the valley (wade, or the bridge), a wooden stockade on the far bank
-680   1. THE BORDER TOWER       a stone watchtower in a fenced yard where the road enters the valley
-760   ⚑ YOUR CAMP
```

- **The valley:** 360-420 m wide, walled by cliffs the whole way (so the road is the only way north) and
  winding gently so you never see more than one or two bases ahead. Woods and boulders between the bases
  give cover; the road is the fast way.
- **Map size:** `worldHalf` 800 (1.6 km square; the land outside the valley is the cliffs and the backdrop).
- **Lines:** 10 in all (5 small bases + the citadel's 5). The HUD shows "The Long Road 3/5" until the
  citadel, then the citadel's pips. Forward spawns: every base you hold; you may pick any held base on
  respawn (nearest to the fight by default).
- **Tickets:** 250 at the start (more ground); +15 a small base, +20 a citadel line, +15 the armoury.
- **Time limit:** 40 minutes (Tim can change it).
- **Graphics on a big map (the hard part):** the ground is drawn in chunks with levels of detail (2 m cells
  near you, coarser far off, no seams), only one or two bases ahead are awake (garrisons beyond sleep and are
  not drawn as crowds), far bases are drawn as cheap merged meshes, the fog and backdrop hide the far end,
  shadows stay within 60 m. Phone budget as 10.13: p90 under 33 ms on the throttled trace.

New steps (numbers after 10.14; they come before 10.7 in chat A's order, as they change what 10.7 garrisons):

### 10.15 Big ground [A]

- **What:** `world.ts` ground in 64 m chunks; each chunk has levels at 2 / 4 / 8 / 16 m cells by distance
  from the camera (skirts hide the cracks between levels); out-of-view chunks are culled. Ground paint at
  2048 px on desktop / 1024 on phones for big maps. `camera.far` and fog for a 1.6 km map. `surfaceAt` stays
  right near the camera (marks, decals and rings only live within 45 m, where chunks are full detail).
  Bastions, the Ruined Plain and today's citadel look the same as before.
- **Files:** `world.ts`, `terrain.ts` (helpers), new `ground-lod.ts` (pure level picking, tested).
- **Budget:** on a 1.6 km map, ground triangles drawn under 200 k; no hitch when chunks switch level.

### 10.16 The Long Road layout [A]

- **What:** `outposts.ts` (pure): the five small bases as `FortFeature`s (the same kinds the citadel uses:
  `palisade`, `wall`, `gatehouse`, `tower`, `building`, `zone`, `spawn`, plus new `stream`, `hill`, `tent`,
  `road`), the winding road, the valley cliffs; joined into `fortressFeatures`; ground shapes (the stream cut,
  the hills, the road bed) through `fortressGround`. The map `HOLLOW_CITADEL` grows to `worldHalf` 800 with
  the camp at z = -760.
- **Tests:** the grid walker from the camp through every base's gate to the Throne; the cliffs seal the valley;
  bases don't overlap the road or each other; every base has a zone, a spawn and a garrison spot.
- **Picture:** the plan picture again (`tools/maps/fortress-plan.ts`).

### 10.17 Ten lines [A]

- **What:** `assault.ts` reads the lines from the features (no more fixed 5): line names, pips grouped (the
  Long Road, then the citadel), spawn choice among held bases, the ticket numbers above, 40 minutes; garrisons
  sleep beyond the next line (no thinking, no drawing) and wake as you near; the stand-in garrison for the new
  bases (10.7 then puts the horde there too).
- **Tests:** line order through all ten, tickets, spawn choice, sleeping garrisons never fight.

### 10.18 Small base art [B] — after 10.16 is on main

- **What:** `fortress-visuals.ts` draws the new features: the border tower (stone), the ford stockade (logs,
  a plank bridge, the stream's water surface), the hill forts (earth rings with stakes), the walled village
  (houses reusing the city house kit or new farmhouses, a timber-and-stone wall), the vanguard camp (tents,
  a palisade ring, a signal tower with a fire), the road (packed earth, ruts), woods along the valley.
  Every base has a merged far version for when it is far away (10.15's budget).
- **Pictures:** each base from the road as you come up to it, and one long view down the valley from the camp.
- **Built (chat B, 10 Dec):** `outposts-visuals.ts` (called from `buildFortress`), a chunk per base with a merged
  far level, culled past `FORT_ART.roadCull` 560 m; the road paint and the woods were already chat A's (world.ts,
  nature.ts). Pictures `docs/master-plan/10.18-*.jpg`.

## The war band (your army)

- **Size:** you (your hero, as in Last Stand) plus up to **4 squads of up to 6 soldiers**: 24 at once on a
  computer, 16 on a phone (`WARBAND.cap`). Reinforcements come from your **tickets** (150 to start).
- **What you choose per squad** (the Army Builder, step 10.3):
  - **Element** (Fire, Water, Earth, Air): their bending, look and siege power.
  - **Class** (Samurai, Vanguard, Shinobi, Taishō; MASTER_PLAN 5.4).
  - **Size** (2-6).
  - **Armour colours**: two dyes from a palette, applied as a tint on the crowd and the lent captains, the
    way the Legion look is done.
  - **Banner** (one of 8 crests) and a **name** ("Red Lanterns").
  - **Order** at the start (Follow me / Hold / Push the line).
- **Command points** keep it fair: 30 points to spend.
  - Samurai 1, Shinobi 1, Vanguard 2, Taishō 3 a soldier (at most one Taishō per squad).
  - One **champion** per squad for 4 extra points: a named full captain who leads it.
  - More points come with the player's rank (Account levels): +2 a rank, up to 40.
- **Saved** on the device (`eb_warband`): up to 3 war band designs, one picked in the match setup.
- **In the match:**
  - Squads move as wedges (`squad.ts`).
  - Three orders: **Follow me**, **Hold here**, **Charge the objective**. Keyboard 1-3, the pad's D-pad right,
    and one phone button that cycles them.
  - A squad that loses its last soldier comes back from the nearest spawn after 20 s and costs tickets.

## The garrison (the enemy army)

- The **Hollow Legion** (MASTER_PLAN 9.4 look and kinds) holds the citadel: raiders, slingers, brutes,
  lieutenants (warlord kind).
- New kinds:
  - **Spear wall**: 4-6 spearmen in a line with shields. They face one way, block hits from the front and push
    anyone who walks into them. Break them from the side, with a big Art or a knockdown.
  - **Archer on the wall**: a slinger that stands on a wall walk, 10-18 m up. Only shots, Air lifts, ladders or
    ramps reach it.
  - **Catapult crew**: works a battery or tower catapult. The catapult stops when its crew dies.
- **Layers wake in order** (`garrison.ts`): only the line you are fighting and the next one are alive. When a
  line's objective falls, its survivors fall back to the next line (they run, then turn and fight) and the line
  after the next wakes up. This keeps the alive count under the phone cap (60 enemies + 16 of yours).
- **Reinforcements:** each line has a reserve that steps out of its forts, barracks or the keep while the line
  holds (spawn points inside them), so you can't just wait.

## The horde (Tim, 10 Dec: hundreds of foot soldiers, a few benders)

> "I want it to be like this giant siege where you fight hundreds of enemies on your way into the building and
> there can be enemies that are just kind of like foot soldiers where they have swords and bows, like samurai.
> They don't have elemental powers, but then a few of them do. That way you can just mow through the easier ones."

This changes the garrison above: it is now **two tiers**, and the counts go up by about 4x.

- **The horde** (`horde.ts`, `horde-visuals.ts`; built by chat B on `claude/siegeb-horde`): ashigaru
  **swordsmen** (katana) and **archers** (yumi), in the Legion's iron and bone, each in a jingasa (the flat
  war hat), with **no bending and no violet glow**. They are not `Fighter`s: no brain, no captain, no move kit.
  One flat set of arrays is stepped in one pass (420 soldiers against a war band of 24: about 0.3 ms a tick in
  node) and drawn by the crowd (four extra draws for every sword, bow, hat and arrow on the field).
  - Health 32 (swords) / 22 (bows) against the player's ~23 a hit: one or two hits each.
  - **They take turns:** only 4 swordsmen (3 Recruit, 5 Shogun) swing at one foe at a time; the rest wait on a
    ring 3.4-5.2 m out. So you are surrounded, not stun-locked.
  - **Archers** keep 11-32 m off and loose lobbed arrows that lead a moving target. At most 6 fly at one foe
    at once, so a hundred bows make a rain of arrows, not a wall of damage.
  - **Morale:** each death frightens the horde within 9 m. A soldier whose fear passes its own nerve (rolled
    0.8-2.6) breaks and runs for 2.5-4.5 s, then comes back. No more than 15% of the living run at once.
  - Line orders `hold` / `charge` / `fall` (`orderLine`), regiments laid out in ranks (`rankSpots`), the dead
    lie 4 s and sink (bodies.ts timing), a seeded roll so a run repeats.
  - Caps: 220 alive on a phone, 420 on a computer (`HORDE.cap`).
- **The elite**: about 1 defender in 25 (`HORDE.benders`, `splitHorde`; at least one in any line of 20) is a
  real bender: a Hollow Legion `Fighter` (raider / slinger / brute / lieutenant) exactly as planned above. They
  keep the violet glow, so they stand out in the grey crowd.
- **New counts** (horde + elite; only two lines are awake at once, so the phone cap holds):

  | Line | Before | Now |
  | --- | --- | --- |
  | 1 Outer Works | ~24 | ~90 (85 horde, 4 benders incl. the 2 lieutenants) |
  | 2 Redoubt Line | ~32 | ~120 (+ the batteries' crews) |
  | 3 Curtain Wall | ~40 | ~150 (archers on the wall walk; spear walls and brutes stay elite) |
  | 4 Outer Bailey | ~30 | ~120 (fallen-back survivors + the barracks) |
  | 5 Inner Ward | the Shogun | ~60 + the Hollow Shogun |

- **Pictures:** `docs/master-plan/10.h-ranks.jpg`, `10.h-ranks-close.jpg`, `10.h-archers.jpg`, `10.h-charge.jpg`,
  `10.h-melee.jpg`, `10.h-above.jpg`, `10.h-mowed.jpg` (from `tools/horde-lab/` with
  `tools/shots/horde.cjs`: about 350 soldiers and 14 benders against a stand-in player).
- **Wiring** (chat A, in 10.7; see the request at the end):
  1. `game.ts` keeps one `Horde` (`newHorde(hordeCap(phone), skill)`) and one `HordeVisuals(scene, this.crowd)`.
     Call `prepare()` in the warm-up when the remembered mode is Fortress Siege, and `warm(...)` after
     `crowd.warm`.
  2. Each tick: build the `HordeFoe` list from the war band and the player (reuse the objects), call
     `stepHorde(h, dt, foes, { ground: heightAt, collide })`. `collide` pushes a point out of
     `nearCircles` / the fortress colliders. Then send each `h.hits[0 .. h.hitCount)` to `hurtFighter`:
     `slash` from (x, z), so guards and parries work; `arrow` as a shot. Arrows cannot be parried but can be
     blocked.
  3. Every blow the player or the war band lands also goes to the horde:
     - combo cuts → `hitArc(h, x, z, yaw, reach, minDot, damage, knock, cleave)`;
     - Arts, slams and the pound → `hitArea`;
     - shots and techniques → `hitLine` (with `pierce`).
     Kills feed the kill count, Storm meter and combat text like any kill.
  4. Targeting: `nearestHorde(h, x, z, r)` for the player's aim assist and for war band bots that have no
     `Fighter` foe near.
  5. Drawing: `hordeVis.draw(h, surfaceAt)` between `crowd.begin` and `crowd.end`.
  6. Garrison (10.7): `garrison.ts` gives each line its regiments (`splitHorde` + `rankSpots` at its trench
     slots and yards; archers along the wall walks with the walk height as their ground) and its few
     `Fighter` elites. Wake = `orderLine(line, 'hold')` and spawn. Fall back = `orderLine(line, 'fall', x, z)`.
- **Phone cost to check in 10.13:** the crowd draws each near soldier at ~4,600 triangles, so 350 on screen is
  ~1.5 M triangles on a desktop. On a phone, keep the horde mostly past `ARMY.farFrom` (~1,800 triangles) or
  lower `ARMY.farFrom` for Fortress Siege. `crowd.ts` `CAPACITY` (320 a band per element) is shared with the
  Legion's own crowd soldiers. The horde uses two elements (`HORDE_LOOK.els`), so up to 640 near.
- `crowd.ts` gained one addition, agreed here: the bake also stores three "grip" frames a baked frame (right
  fist, left fist, head top; `GRIPS`, `grips(id)`, `gripAt(id, clip, t, which)`). Nothing else in it changed.

## Siege powers (what each element does to the fortress)

| Element | Siege power | How |
| --- | --- | --- |
| Fire | Burns wood | Fire hits do 3x damage to wooden things (palisade sections, wooden fort walls, gates, the drawbridge, ladders). A burnt palisade section falls and opens a gap. |
| Earth | Stone ramp | The Earth Pillar / Bulwark used against a wall raises a ramp up to the wall walk (lasts 30 s). Earth hits do 2x to stone gates and weak sections. |
| Water | Ice bridge | Water's Ice Prison / ice spear aimed at the moat freezes a bridge across it (20 s), so the war band crosses at full speed instead of wading. Water puts out burning things (yours and theirs). |
| Air | Updraft | The Updraft used next to a wall throws its user (and squadmates within 3 m) up onto the wall walk. |
| Everyone | Ladders and the ram | Squads carry **ladders** to a wall (a ladder takes 6 s to raise, then fighters climb it). Your camp has a **battering ram** that a squad pushes to a gate (each hit does a lot to gates; the ram can be burnt). |

---

## The steps

Each step: **What**, **Files**, **Numbers**, **Tests**, **Pictures**, **Done when**. Steps marked **[A]** are
for chat A, **[B]** for chat B. Build in order inside each chat. Where a step of one chat needs a step of the
other, it says so.

### 10.1 The fortress layout (pure) and the map data [A] — first, everything else builds on it

- **What:**
  - `fortress.ts`, pure and seeded like `arena.ts`. It turns a `FortressDef` (the numbers above) into the
    list of **features** every other part uses:
    - `trench`: a polyline, a width and a depth;
    - `palisade`: a polyline, its height, and gaps;
    - `crossing`: a point, a width and a heading;
    - `fort` / `redoubt`: centre, size, wall height, gate side, points;
    - `wall`: a polyline of sections, each tagged `normal`, `weak`, `gate` or `tower`;
    - `tower`, `gatehouse`, `moat`, `bridge`, `building` (barracks, stables, armoury), `keep`, `battery`;
    - `zone`: the objectives (capture circles);
    - `spawn`: yours and the garrison's;
    - `walk`: wall walks, as raised lines where archers stand.
  - `fortressColliders(features)` makes the blocking circles (the same kind of circles as ruins and cities).
  - `FORT_LINES` puts the layers in order, with each line's objective, spawns and garrison spots.
  - The map `HOLLOW_CITADEL` in `map-defs.ts` gets `fortress: FortressDef` and `modes: ['assault']`.
    Its `bases` are only hidden core spots, as on the arena.
- **Files:** `src/game/fortress.ts`, `src/game/fortress.test.ts`, `src/game/map-defs.ts`, `src/game/maps.ts`
  (`mapProblem` checks for a fortress map), `tools/maps/fortress-plan.ts` (draws the layout from above as an
  SVG).
- **Tests:**
  - the palisade spans the valley (no way past it but its crossings, or a burnt run);
  - the curtain and inner walls are sealed except their gates and weak sections;
  - a walker on a coarse grid gets from the camp to the Hollow Throne only through crossings, gates and weak
    sections;
  - no feature overlaps another, and nothing stands in a crossing or a gate;
  - the lines are in order south to north;
  - every objective zone is reachable;
  - the layout is the same for the same seed.
- **Pictures:** `docs/master-plan/10.1-plan.png` (the plan from above, labelled).
- **Done when:** the tests pass and Tim has seen the plan picture.

### 10.2 The ground: trenches, moat, the castle rock [A]

- **What:**
  - `terrain.ts` learns **cuts** and **mounds** from the map:
    - trenches and the moat are cut into the ground along their polylines (flat floor, steep sides,
      `surfaceAt` matches);
    - the inner ward stands on a raised rock (+6 m, with a ramp road to the inner gate);
    - the valley sides rise into cliffs past x = ±160 at the curtain wall, and behind the keep.
  - The painted ground gets dirt in trenches, mud at their floor and stone under the castle.
  - `heightAt` stays fast: cuts are looked up through a coarse grid.
- **Files:** `terrain.ts`, `terrain.test.ts`, `world.ts` (painting).
- **Numbers:** trench depth 1.8 / 2.2 m, moat 1.1 m of water, rock +6 m, cliffs +25 m.
- **Tests:**
  - a trench's floor is its depth below the lips;
  - the ground is the same as before on every other map (the `tools/maps/snapshot.ts` fingerprint is unchanged
    for `bastions` and `ruined-plain`);
  - the ramp road climbs no steeper than 30°.
- **Pictures:** `10.2-trench.jpg`, `10.2-moat.jpg`, `10.2-valley.jpg`.

### 10.3 The war band rules and the Army Builder [B] — can start at once, needs nothing from A

- **What:**
  - `warband.ts` (pure):
    - the `Warband` type (name, banner, up to 4 squads; each squad: element, class, size, dyes, crest, name,
      champion yes / no, start order);
    - `WARBAND` numbers (points 30, costs per class, champion 4, rank bonus +2 up to 40, caps 24 / 16 alive);
    - `warbandCost`, `warbandProblem` (over budget, two Taishō in a squad, empty war band…),
      `normalizeWarband`, `defaultWarband(element)`;
    - `encodeWarband` / `decodeWarband` (share codes, like the account's `EB1-` codes; `EBW1-`);
    - the dye palette (12 colours, safe against each other in the Okabe-Ito check from `palette.ts`).
  - `army-builder.ts`: the Army Builder panel, `ebv-` CSS. It opens from the match setup when the mode is
    Fortress Siege ("War band: Red Lanterns · Edit").
    - A row per squad: element chips, class chips, a size stepper, two dye swatches, a crest picker and a name
      field.
    - Points left at the top; Save / Use / Share code.
    - It must fit 844×390 and 1280×800 without scrolling the page (the squad list may scroll inside).
    - Controller and keyboard focus (`.ebg-focus`), capture-phase Escape, restores input on close (the rules
      in CLAUDE.md for overlays).
  - A **preview**: one small 3D turntable of the squad's soldier in its dyes, using the crowd tint uniform from
    the Legion look (`legion-look.ts` pattern). If that is too heavy on phones, use 2D swatches on a
    silhouette instead and say so.
  - Storage `eb_warband` (try/catch) with up to 3 designs.
- **Files:** `src/game/warband.ts`, `src/game/warband.test.ts`, `src/game/army-builder.ts`, `src/style.css`
  only if needed (prefer injected `ebv-` CSS), `tools/shots/army-builder.cjs` (pictures at both sizes).
- **Do not edit** `game.ts`, `setup-panel.ts` or `modes.ts`. Export `openArmyBuilder(onDone)` and
  `getWarband()`; chat A wires them in (10.6).
- **Tests:** costs, every limit, normalize on junk input, encode/decode round trip, a bad code refused, the
  default war band is valid for every element and rank.
- **Pictures:** `docs/master-plan/10.3-builder-phone.jpg`, `10.3-builder-desktop.jpg`.

- **Built (10 Dec, chat B, branch `claude/siegeb-armybuilder`):** as above, with these choices:
  - **Class and Taishō:** the class is the squad's rank and file (Samurai / Vanguard / Shinobi). The Taishō is a
    toggle: one officer in the squad (3 points instead of his soldier cost), so "at most one Taishō a squad"
    holds by shape.
  - **Points:** +2 a rank gives 30 / 32 / 34 / 36 / 38 over the five ranks (the cap of 40 stays).
  - **Preview:** the 2D figure (dyes, crest, element dot, a banner pole for the Taishō, a gold crown for the
    champion), as the plan allowed. A 3D turntable can come with 10.4's art.
  - **The default war band:** four squads, one of each element, led by your account crest's element: a
    6-strong squad with a champion, 4 Vanguard, 5 Shinobi, and 5 with a Taishō. 29-30 points at the first rank;
    higher ranks get bigger squads.
  - **`fieldShares(warband, cap)`** shares the alive cap (24 / 16) round the squads, for 10.6's spawning.
  - **Pictures:** `docs/master-plan/10.3-builder-phone.jpg`, `10.3-builder-desktop.jpg`, `-phone-over`,
    `-phone-dyes`, `-phone-share`. Check: `tools/shots/army-builder.cjs` (fits at both sizes, no keys leak,
    the over-budget block, the share code round trip, Use stores the design).

### 10.4 Fortress art 1: the castle [B] — after 10.1 is merged to main

- **What:** `fortress-visuals.ts` draws the castle features from `fortress.ts` (never from its own numbers):
  - the curtain wall with merlons and a wall walk (`walk` features), round towers with conical slate roofs, the
    barbican gatehouse (two drum towers, portcullis, a wooden gate as its own mesh so it can break), the
    drawbridge over the moat, weak sections with visible cracks and patched stone;
  - the inner wall and inner gatehouse; the great keep with four turrets, arrow slits, banners and braziers;
    the Hollow Throne (a dark iron seat on a stepped plinth, violet glow).
  - Look: the Hollow Legion's colours: iron-dark stone, bone-white trim, violet glow in windows and braziers.
    Reuse the granite and plaster looks of `ruin-visuals.ts` / `city-look.ts` where they fit.
  - **Phone budget:** the whole castle in under 30 draw calls (merge per material, instanced merlons and
    stones); a far version (one merged low mesh) past 150 m from the camera; no new lights (braziers glow by
    emissive only).
- **Files:** `src/game/fortress-visuals.ts`, `tools/shots/fortress-shots.cjs`.
- **Wiring:** `world.ts` calls `buildFortress(scene, features)` when the map has a fortress (a 3-line change
  in `world.ts`, agreed with chat A; chat B makes it).
- **Pictures:** `10.4-castle-far.jpg` (from the camp), `10.4-gatehouse.jpg`, `10.4-keep.jpg`, `10.4-wall-walk.jpg`.
- **Done when:** the castle looks like a giant fortress from the camp, `perfInfo()` shows the draw calls in
  budget, and `tier-switch.cjs` still compiles 0 new programs.

- **Built (chat B, 10 Dec):** `fortress-visuals.ts` as above, plus the bailey's three buildings and the moat's water
  (a flat dark strip 0.5 m under the lips; not `surfaces.ts`, which is tied to the lagoon). The castle is five
  chunks, each a `THREE.LOD` (near: textured stone, plain parts, glow; far past 150 m: one merged mesh + glow):
  11 draw calls from the camp, 26 at most with every chunk near (`tools/fortress-lab/`, `LAB=1
  tools/shots/fortress-shots.cjs`). `buildFortress` returns `breakables` (`gate`, `inner-gate`, `weak-west`,
  `weak-east`, `throne`: groups to hide or swap in 10.9). The world.ts hook is in (`buildFortress` after the ruins).
  Not drawn: the cliff faces (10.2 paints them) and anything south of the moat (10.5).

### 10.5 Fortress art 2: the outer works [B] — after 10.4

- **What:**
  - trench sides lined with planks and sandbags, and duckboards on trench floors;
  - the palisade (sharpened stakes, instanced, each section its own breakable group);
  - plank crossings; the watch forts (wooden walls, a corner tower, a gate) and the redoubt (stone star fort,
    low walls, gun steps);
  - the batteries (sandbag rings, a catapult model that swings when it fires);
  - your camp (tents, the war table, banner poles in your war band's dyes and crest);
  - scattered siege litter: broken carts, spent stones, burnt stakes.
- **Phone budget:** all outer works under 25 draw calls.
- **Pictures:** `10.5-outer-works.jpg`, `10.5-watch-fort.jpg`, `10.5-redoubt.jpg`, `10.5-camp.jpg`.

- **Built (chat B, 10 Dec):** `outworks-visuals.ts`, called from `buildFortress` in the castle's chunks (cells
  `works-<col>-<row>` and `camp`, LODs, not drawn past 330 m). The palisade's stakes are merged per run rather than
  instanced (one draw call a run either way; a run is still its own group, `breakables['palisade-N']`). The
  catapult's arm is its own mesh: `buildFortress(...).fire(id)` swings it (0.4 s throw, winched back by 4.2 s).
  Camp banners: one canvas texture painted from `getWarband()` (crests from `army-builder.ts` `crestSvg`),
  checked every 2 s while drawn. Pictures `10.5-outer-works.jpg`, `-crossing`, `-watch-fort`, `-redoubt`,
  `-battery`, `-camp`.

### 10.6 The mode: Fortress Siege [A] — after 10.1, uses 10.3's exports when merged

- **What:**
  - `assault.ts` (pure): the match state.
    - Lines and their objectives (capture zones, gates and breaches, the Throne).
    - Tickets (150; -1 a death; +20 a captured line; +15 the armoury).
    - Forward spawns.
    - Time limit 25 min.
    - `assaultStatus` (win / lose / on), `assaultLine` (the objective text: "Take the watch forts 1/2").
  - `modes.ts` gets the mode `assault`: win `'throne'`, respawn `'spawns'`, systems: cores (the Throne only),
    posts off (its own zones), tickets on. Only on maps with a fortress.
  - `game.ts`: start a Fortress Siege match on the Hollow Citadel, spawn the war band from `getWarband()`
    (squads keep their element, class and dyes), and wire the Army Builder into the setup panel.
  - HUD:
    - tickets at the top centre (the `ebk-` ticket HUD);
    - the objective line;
    - a line progress bar (5 pips);
    - the capture ring when you stand in a zone.
  - End screen: lines taken, time, tickets left, squads lost.
- **Files:** `src/game/assault.ts`, `src/game/assault.test.ts`, `src/game/modes.ts`, `src/game/game.ts`,
  `src/game/setup-panel.ts`.
- **Tests:** ticket maths, line order (you can't take line 3 before line 2), spawns move up, win / lose /
  time, the mode only offered on fortress maps.

### 10.7 The garrison [A] — after 10.6

- **What:**
  - `garrison.ts` (pure): where each line's defenders stand (trench slots, palisade steps, wall walks, fort
    towers, gate yards), their kinds and counts per enemy skill, the reserve per line and its spawn pace, when a
    line wakes (`wakeLines`), the fall back (`fallbackSpot`).
  - New kinds in `legion.ts`: `spear` (shield wall: blocks from the front, pushes), `archer` (a slinger bound to
    a wall walk at height), `crew` (works a catapult).
  - `game.ts`:
    - defenders hold their posts until a foe comes within 25 m, then fight;
    - archers stand on walks (their `mv.y` is the walk height; they never step off);
    - catapults are tower-like structures (`towers.ts` lob) that need a living crew;
    - lines wake and fall back;
    - the phone cap (60 enemies alive).
- **Tests:** counts per line and skill, wake order, fallback spots are behind the next line, the cap is never
  passed, a spear wall blocks from the front only.
- **Script:** `tools/shots/garrison.cjs` (per line: alive, kinds, who is where; the cap over a whole match).

### 10.8 Moving through the fortress [A] — after 10.7

- **What:**
  - `fortWay(x, z, tx, tz)` (pure, like `arenaWay`): the next point on the way through crossings, the redoubt
    gate, the drawbridge and gates, breaches and placed ladders / ramps / ice bridges.
  - Walking down into and up out of trenches (their sides are slopes, not walls).
  - Wall walks: a fighter on a walk stays at its height and can only leave at stairs (each tower has a stair
    down inside the wall) or by jumping (a big fall: the landing roll).
  - Bots (yours and theirs) use all of it.
- **Tests:** a route from the camp to the Throne from 24 starting points; no route crosses a wall except at a
  gate, a breach or a ladder; trench in and out.

### 10.9 Breaking in: gates, breaches, ladders, the ram, element siege powers [A rules, B looks] — after 10.8

- **A:**
  - `siege-tools.ts` (pure): gate and weak-section health and damage by element (Fire 3x on wood, Earth 2x on
    stone); ladder raising (6 s) and climbing; the ram (pushed by 3+ of a squad, a hit every 2 s); Earth ramp,
    ice bridge and Air updraft rules (where they may be made, how long they last).
  - Wired into `game.ts`: breaches open the wall's colliders; ladders, ramps and bridges add walk ways.
  - Bots use them: a squad sent to a weak section brings a ladder or uses its element's power.
- **B:**
  - the looks: a gate splintering in three stages, a weak section collapsing into a rubble ramp, a ladder
    model and its raising, the ram (a roofed cart with a log), the ramp (`earth-visuals.ts` rock), the ice
    bridge (`waterMaterial('ice')`), the updraft (`air-visuals.ts` spiral and leaves);
  - sounds through `audio.ts` (wood creak, stone grind, the ram's boom).
  - *Built (chat B, 10 Dec):* the gate, weak sections, palisade runs and Throne in four stages, `buildFortress(...).setBreak(id, share)` (HANDOFF). Still to do: ladder, ram, ramp, ice bridge, updraft, sounds.
- **Tests (A):** every power only where it is allowed, durations, damage multipliers, a gate opens only once
  broken.

### 10.10 Commanding your war band [A rules, B controls] — after 10.6

- **A:** the squad orders in `squad.ts` (Follow me: stay within 12 m of the player; Hold: keep the spot;
  Charge: go to the current objective), the order per squad on the brain, the order sent to all squads or the
  one nearest your aim.
- **B:** the controls and HUD: keys 1-3, the pad's D-pad right cycling, a phone button that cycles the order
  (a small banner icon in the squad's dye), squad markers over each squad (crest and a count), the war band
  panel in the pause menu (each squad's size and order).
- **Tests (A):** each order's target point; orders survive a squad being wiped and coming back.

### 10.11 The Hollow Shogun and the Hollow Throne [A] — after 10.7

- **What:**
  - the boss: legion kind `shogun` (full captain, Legion look plus a horned helm and a violet cape, 2x a
    warlord's health, Shogun skill);
  - War Slam plus **Hollow Call**: at half health he calls 6 brutes from the keep, once;
  - the Throne only takes damage while he is down or more than 25 m away;
  - a boss bar (`warlord-bar.ts` with his name) and announcer lines.
- **Tests:** the Throne's damage rule, the call happens once, his numbers.

### 10.12 Presentation [B] — after 10.6

- **What:**
  - an **intro flyover**: the camera from the camp, over the lines, to the keep, 8 s, skippable; once a match;
    never with Reduce Motion;
  - **announcer lines** per line ("The watch forts have fallen. On to the redoubt!") through the existing
    `announce`;
  - **music**: a march for the advance (taiko and shime in a steady beat), the storm-style full ensemble at the
    walls, the final mood at the keep (`score.ts` moods, chat A agrees the names);
  - the end screen and **records** (best time per war band, lines taken) and two trophies ("Through the
    gate", "The Throne is broken").
- **Files:** `assault-calls.ts` (pure lines), `music.ts` / `score.ts` (a new mood), `progress.ts`,
  `account.ts`.

- **Built (chat B, 10 Dec), the pure half:** `assault-calls.ts` (flyover path and timing, line / ticket / Throne
  calls told apart by zone ids, `assaultMood`), `score.ts` moods `'march'` and `'walls'` (the keep keeps
  `'final'`), `account.ts` records per war band (`Account.assault`, `assaultBestLine`), `progress.ts` trophies
  `assault_gate` / `assault_throne` (event `assault_end`). Tests: `assault-calls.test.ts`, `score.test.ts`,
  `account.test.ts`. The game side (calling them from `updateIntro`, `stepAssaultMode`, `pulseMusic`, `showEnd`)
  is in `game.ts`, so chat A wires it (see HANDOFF).

### 10.13 Phone speed [A] — after 10.7 and 10.4

- **What:**
  - layer streaming checked (only two lines alive);
  - the castle's far mesh;
  - shadows only within 60 m;
  - the warm-up compiles the fortress and the war band's dye programs (`warmCaptains` and `compileIntoScene`,
    as in the phone-speed pass);
  - `trace.cjs` with `MAP=hollow-citadel MODE=assault`, wave by wave.
- **Budget:** p90 frame under 33 ms on the 4x-throttled phone trace; 0 programs compiled after Start
  (`boot.cjs START=1`).

### 10.14 Balance runs [A] — last

- **What:** a `assault-balance.cjs` like `stand-balance.cjs` (a hero bot stands in for the player). It prints
  lines taken, minutes per line, tickets left and how the run ended, for each enemy skill.
- **Targets:**
  - Recruit: wins most runs in about 15 minutes;
  - Samurai: about half of the runs get through the curtain wall;
  - Shogun: hard, but the outer works always fall.
- Tune `garrison.ts` and `assault.ts` numbers only.

---

## Questions for Tim (defaults used until he answers)

1. Mode name **Fortress Siege**, and the old mode stays **Bastion Siege**? (Default yes.)
2. Your side is always the elemental war band and the enemy always the Hollow Legion? Or should you also be able
   to besiege an elemental nation's castle? (Default: the Hollow Legion. A nation's castle is a later idea.)
3. 4 squads of up to 6 (24) on a computer, 16 on a phone. Bigger? (Default as written: phones can't carry much
   more next to the garrison.)
4. Time limit 25 minutes? (Default yes.)
5. Should the Army Builder also let you pick each soldier's face / hair, or is per-squad enough? (Default
   per-squad: many faces cost a captain model each.)

---

## Two chats

Tim runs two Claude Code chats on this repository at once. To stay out of each other's way:

| | Chat A (this chat) | Chat B (the second chat) |
| --- | --- | --- |
| Steps | 10.1, 10.2, 10.6, 10.15, 10.16, 10.17, 10.7, 10.8, 10.9 rules, 10.10 rules, 10.11, 10.13, 10.14 | 10.3, 10.4, 10.5, 10.18, 10.9 looks, 10.10 controls, 10.12 |
| Owns files | `fortress.ts`, `outposts.ts`, `ground-lod.ts`, `world.ts` (but the 10.4 hook), `terrain.ts`, `assault.ts`, `garrison.ts`, `siege-tools.ts`, `modes.ts`, `game.ts`, `setup-panel.ts`, `legion.ts`, `squad.ts`, `map-defs.ts`, `maps.ts` | `warband.ts`, `army-builder.ts`, `fortress-visuals.ts`, `assault-calls.ts`, the art in `*-visuals.ts`, `music.ts` / `score.ts` for the new mood |
| Branch | `claude/siege-<step>` | `claude/siegeb-<step>` |

- **Never edit the other chat's files.** If you need a change there, write it in `docs/fortress-siege-plan.md`
  under "Requests between chats" (below), commit it, and carry on with something else.
- **`game.ts` is chat A's.** Chat B exports functions; chat A calls them. The only exception is the agreed
  3-line `world.ts` hook in 10.4.
- **Each step is one branch.** When a step is done, its chat reports to Tim with pictures. Tim says "merge"
  and the chat merges to `main` (fast-forward after `git rebase origin/main`; run tsc, tests and build after the
  rebase). The other chat rebases onto `main` before its next step.
- **Shared files** (`CLAUDE.md`, `HANDOFF.md`, `MASTER_PLAN.md`, `public/sw.js`, `package.json` test list): keep
  edits small and in your own lines (your own HANDOFF entry, your own CLAUDE.md file-map rows), so a rebase
  merges cleanly. Bump `sw.js` `VERSION` only when merging to `main`.
- The same rules as always: `npx tsc --noEmit`, `npm test`, `npm run build` green; no deploys; ask Tim before
  merging to `main`.

### Requests between chats

(Add a dated line: who asks, what, which file. The other chat answers by doing it and ticking it.)

- [ ] A → B (10 Dec): the feature list from `fortress.ts` (10.1) is the only source for the castle's shapes;
  when the art needs a number that is not there (a merlon size, a roof pitch), keep it in `fortress-visuals.ts`;
  when it needs a new feature (a stair, a banner spot), ask here.
- [ ] B → A (10 Dec, Tim's horde request): wire the horde in 10.7 as "The horde" → "Wiring" says
  (`horde.ts` / `horde-visuals.ts`, on branch `claude/siegeb-horde` until Tim says merge). The garrison counts in
  "The horde" replace the ones in "The garrison". `game.ts` and `garrison.ts` stay yours; ask here if the horde
  needs anything (a field, a hook, a different tick order).
- [ ] B → A (10 Dec): 10.3 is ready on `claude/siegeb-armybuilder`. For 10.6:
  - **Setup panel:** add a row in Fortress Siege showing `warbandLabel()`; clicking it opens
    `openArmyBuilder((w) => refresh the row)`.
  - **Match start:** spawn from `getWarband()`. `fieldShares(w, phone ? WARBAND.cap.phone : WARBAND.cap.desktop)`
    gives each squad's alive count. A squad keeps its `element`, `cls`, `taisho` (one Taishō), `champion` (a lent
    full captain with the squad's name), `order`, and the dyes `DYES[s.dyes[0 | 1]].hex` for the tint (10.4/10.10
    art).
- [ ] A → B (10 Dec): 10.2 cuts the moat into the ground (`FORT.moat`: 10 m wide, 12 m out from the curtain,
  water 1.1 m deep; the ground is cut 1.6 m). The water surface itself (a `surfaces.ts` water material laid at
  the cut's water line, `heightAt` + 1.1 at the moat's middle) belongs to 10.4's `fortress-visuals.ts`.
- [ ] A → B (10 Dec): trees, bushes and rocks from `nature.ts` still grow inside the castle (on the rock,
  in the bailey, in the trenches). 10.4 should keep plants off every `footprint()` of the features (or ask A
  for a `plantFree(x, z)` rule in `fortress.ts`).
- [ ] A → B (10 Dec, 10.6 done on `claude/siege-10.6`): the war band now fights in Fortress Siege. Each squad's
  fighters carry `Fighter.skin` (the armour element; `faction` is the player's bastion) and the squad index in
  `game.ts` `bandOf`. Not done yet, for your art steps: the squads' dyes and crests on the crowd soldiers
  (10.4 / 10.10) and the champion's name over the head (10.12). The defenders are a stand-in Legion garrison
  (`ASSAULT.garrison` in `assault.ts`) until 10.7 wires the horde.
