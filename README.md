Developer notes for Claude Code are in `CLAUDE.md`. The current roadmap and next step are in `HANDOFF.md`.

# Elemental Bastions

A single-player field battle. Four bastions stand on one map — Earth, Fire, Air, and Water. You take one captain. The other three are held by rival captains. Break their cores. If yours falls, the march is over.

The fight is a third-person skirmish between benders: run, dash, punch with your element, and bend it. Soldiers from every bastion march, brawl, and siege. Earth soaks damage and builds tougher walls. Fire leaves a burn. Air knocks people back and moves fastest. Water slows a foe’s steps.

There is no server, no accounts, and no online multiplayer. The game is a static Three.js page.

## Run

```bash
npm install
npm run dev
```

Open http://127.0.0.1:47321

Build the static site into `dist/`:

```bash
npm run build
```

`vite.config.ts` sets `base: './'` unless `PAGES_BASE` is set, so script and style URLs in a local build stay relative. Drop that `dist/` on a host root and the page loads. The published game is GitHub Pages at https://timothy192001.github.io/elemental-bastions/ — a push to `main` builds with `PAGES_BASE=/elemental-bastions` and deploys `dist/` (see `.github/workflows/pages.yml`). To serve a local build:

```bash
npm start
```

That runs `server.mjs` and serves `dist/` on port 47321. `npm test` checks the combat rules in `src/game/sim.test.ts` and the rig maths in `src/game/rig.test.ts`.

## Controls

Desktop

- Click a bastion, or press 1–4
- Click the field to look (Esc releases the mouse)
Every mode has the same buttons, moves, movement and camera: those of Trial 2.

| | Keyboard and mouse | Controller | Phone |
| --- | --- | --- | --- |
| Run, sprint | WASD, Shift | left stick (all the way, or click it) | left stick |
| Look | mouse | right stick | drag the right side |
| Punch | click | X | Punch |
| Jump, higher, flip | Space, Space, Space | A, A, A | Jump, three times |
| Ride your element | hold Space in the air | hold A | hold Jump |
| Block | hold K or the right mouse button | hold RT | hold Block |
| Dodge | V | B | Dodge |
| The set's five moves | 1 2 3 4 5 (or Q E R F T) | hold LB, LT or RB and press a button | the five round buttons |
| Charge a move | hold its key | hold its button | hold its button |
| Switch Set (next page) | Tab | click the right stick | the gold Set button |
| Straight to set 1 to 4 | Z X C G | | |
| Lock on | H or the middle button; comma and period switch | D-pad up; flick the right stick | tap a foe; flick |
| Heavy (Combat Depth, Duel) | L or U | D-pad left | swipe up on Punch |
| Surge (Combat Depth, Duel) | B | D-pad down | Surge |
| Next element (Harmonist) | Y (Shift + Y back) | D-pad right | tap the element |
| Harmony Storm (Harmonist) | N | View / Share | Storm |
| Pause | P or Esc | Menu / Options | the pause button |

(PlayStation: A = Cross, B = Circle, X = Square, Y = Triangle, LB / RB = L1 / R1, LT / RT = L2 / R2. "?" in a match lists every move with its button.)

- **Every bender bends only their own element.** Earth: Earth and Stone. Water: Water and Ice. Fire: fists, kicks, Blaze and Lightning. Air: gusts, kicks, Storm and Sky. Only the Harmonist has all four, one at a time.
- **Charged moves.** Tap a move's button and it goes off at once. Hold it and your fighter takes a stance, the element gathers and a bar climbs to 100%; let go and the move goes off up to 2.6 times as big and 2.2 times as hard (Earth the most), with a shock round you. A stun, a jump, Block or another move loses the charge. Walls, rides, shields and follow-ups are not charged. The throws from your city's walls (R and F in Defend) charge the same way
- **Your own move sets.** The five buttons always show the set you are on (`1/3` beside them), Switch Set goes on to the next and round again. Settings → **Moves**: tap one of the five buttons, then the move you want there; add, remove and reorder sets (up to six a bender). Each bender keeps its own, on this device; Reset to Default brings back the first ones
- **Signature moves**, three for each element, big, slow and dear (Settings → **Moves** puts them on any button; a new player has them on the last set). What comes from above or below goes over walls and through guards, so walk out of it
  - Earth: **Stone Jaws** (two slabs of bedrock slam shut on the foe), **Falling Mountain** (a boulder torn out of the ground, borne overhead and hurled), **Magma Rift** (the ground melts under them, and burns whoever stays)
  - Water: **Serpent Tide** (a river coils up round you, rears and dives), **Hail of Lances** (blades of ice fall from a freezing cloud, one by one), **Maelstrom** (a whirlpool drags them in and goes up as a geyser)
  - Fire: **Twin Dragons** (two streams of flame swing round either side of a wall and meet), **Ball Lightning** (drifts after the foe, strikes at whoever is near, and bursts), **Fire Whirl** (a ring of fire closes in and stands up into a burning whirlwind)
  - Air: **Downburst** (a column of cold air drops and drives a wall of dust outward), **Sky Prison** (lifted in a sphere of wind, then flung away), **Thunderclap** (the air drawn between your palms, then clapped out in a cone)
- **Character designer** (menu, pause menu, or the button in Settings): turn and zoom your fighter, and dress each element's: robes, battlegear or samurai armor (each a body of its own from character-forge); cloth wraps, forged bracers or samurai kote; war mask, headband, pauldrons, cloak, sash. You wear it in every mode (not yet in Online 1v1, which draws simpler figures)
- **Moves cost stamina**, which comes back between them. A button shows its cooldown, or that you cannot afford it. Press a move's button again while the blow goes out to flow into a second one
- **Aim**: a move goes at whoever you are locked on to, else at whoever is in front of you; at a gate, a tower or a core when nobody is
- **The jump has three stages**: a jump, a boost that carries you higher, then a flip the way you push (front, back, left or right). After the boost or the flip, Punch dives into your element's **Ground Pound**
- **Earth's pillar**: Earth's boost is a stone pillar that throws you up. It is at most 4.5 m high, one a jump and one standing at a time, with 4 s before the next. The readout beside your stamina says when it is ready, and why a press did nothing
- **Walls** stand in front of you and stop what flies at you. Press the wall's button again and it goes at them. In Fortress Siege, by a castle wall or the moat, it makes a siege tool instead: Earth a ramp, Air an updraft, Water an ice bridge
- **Block** takes most of a blow from the front, and your stamina pays for it; just before a hit it parries. With none left it breaks. **Auto block** (Settings, on for phones) blocks for you while you do nothing else
- Run at a low broken wall and you vault it. With nobody about, a sprint opens up into longer strides
- **Harmony Storm** (the Harmonist): kills fill the Storm meter. Then you rise into a bubble of wind for 18 s with rocks, fireballs and water orbs round you. Punch fires them, Jump climbs, and you come down with a crash
- Scroll the wheel to step the camera in or out

Fighting (the new fighting is played in **Combat Depth** and **Duel**; the other modes keep it simpler. "?" and then **Fighting** lists it for your device, with a Dojo drill each: Play → Duel → Dojo)

- **Light** punches and kicks: tap or hold **Punch** and up to five chain into a combo, each element with its own mix of hands and feet and a finisher at the end; every blow throws that element, and a counter shows your hits in a row
- **Heavy**: slow and hard, shrugs off light hits; hold to charge. After 1-3 lights it is an ender: Rising (launch), Breaker (smashes guard) or your element's own
- **Parry**: start a Block just before a hit; very late is a Perfect parry (slow-down, free counter)
- **Dodge** right as a blow arrives for a Perfect dodge. Dodge while being hit: **Shed Step** (three pips) leaves a husk and blinks you clear
- **Balance**: the thin bar under health. Full = Broken: a red diamond shows, punch it for an **Ending Strike**
- **Surge**: one segment = Surge Strike, three = your Ultimate; hold with three for Awakening, at low health for Last Breath. Held as a move begins, that move is free and hits harder
- **Elements**: a hit leaves a coloured ring; another element on it causes a reaction (STEAM, FREEZE ...). Water beats Fire, Fire beats Air, Air beats Earth, Earth beats Water
- **Tells and perils**: a star glints before a foe strikes (gold = cannot be blocked). A red ring under a foe is a peril: sidestep a thrust, jump a sweep
- **Challenge**: hold Block still beside a lone captain (or tap Challenge on a phone) for a standoff. Hold Punch and let go the moment they move
- **Duel** (Ruined Plain): one rival, rounds, and the Dojo practice dummy
- **Trial** (Drowned Field): the Duel with lifelike faces on the samurai armour, in a rope ring on a sunlit field of flooded craters
- **Trial 2** (Tide Meadow): bender against bender, both with the same moves

## What a match is

Each corner is a different ground: rocky earth, volcanic fire, high pale air, and icy water, with roads into an open center. Every bastion has a core and 40 troops for the whole match.

After you pick a bastion you choose the match: the map (The Four Bastions; The Ruined Plain, Last Stand only: a fallen Stoneward fortress, four broken walls round the Heartstone, under a great earth city on the hills to the north; The Hollow Citadel, Fortress Siege only: a kilometre of road and forts up to a giant castle; or Kagami Caldera, Siege and Conquest: a crater lake at dawn with the Mirror Shrine on its island, a causeway from each city and four terraces round the bowl; new maps are added in `src/game/map-defs.ts`, see `docs/adding-a-map.md`), the mode (Bastion Siege, Conquest, or **Last Stand**: your side holds the Heartstone, your city's core, through ten waves of up to 100 enemies; a fallen hero is only down until a teammate stands beside them for 3 seconds) and the teams. **Free-for-all**: all four bastions fight each other. **2 v 2**: you and an ally you choose from your two neighbours against the other two. **1 v 3**: you alone against the other three, who fight together. Your last choices are remembered.

Knock every enemy bastion out to win: break its core, or wear down its troops until none are left. If your core is destroyed, you lose. If you fall, you return to your core after a few seconds while it stands. Your core does not.

You can lead. Punch a rival or a core and nearby soldiers of your bastion take up that target. Each base's gate towers shoot anyone who is not theirs. Walls block the path. Earth walls and the Earth core are harder to break. Lava burns anyone who is not Fire. Ice slows anyone who is not Water.

### Army size

In the match setup, the **Army** row picks how many fighters each side fields: **Standard** (5 soldiers a bastion), **25**, **50** or **100 a side**. Every soldier is a bender of one of the four classes. Bigger armies open with more soldiers, refill faster and (in Conquest) start with more tickets, since many more fall. The soldiers nearest you are drawn in full detail; the rest are drawn as a crowd from the same models, so even 400 fighters stay smooth.

### Getting hit

Ordinary punches make you flinch. A big hit (a combo's last hit, a charged bend, a huge shove) **staggers** you: you flinch and stand stopped for about a second, then cannot be staggered again for 1.6 s. The screen edge flashes red, a red arc points to where the hit came from, and the health bar holds the chunk you lost for a moment before it drains. Under 35% health the edge pulses red like a heartbeat, faster as you get lower, and the world loses its colour. The same stagger works on your foes.

## Online 1v1

Duels between two players, best of three. Each bender has their own element's moves, on the same keys as in the game, and the same three-stage jump. A small room server (`server/`) decides everything; the page (`src/net/`) sends key presses and draws what comes back. The duel is drawn as a simple flat picture for now, not in the 3D arena.

- **Quick match**: pairs you with the next player in the queue. After 10 seconds alone you fight an AI opponent.
- **Invite a friend**: makes a room with a code and a link (`?duel=CODE`).
- A lost connection comes back by itself: the fight pauses, and each player has 20 seconds of absence per match before they lose it.

**No server, no button.** The published game shows "Online 1v1" only once a duel server is up and its address is set (step 3 below).

### Try it on your computer

```bash
npm run server   # the duel server, port 47322
```

```bash
npm run dev      # the game; open it in two tabs
```

Tests: `npm run test:net` (also part of `npm test`) plays whole matches between real WebSocket clients. `npm run typecheck:server` checks the server's types.

### Put the server online

GitHub Pages only serves files, so the duel server needs its own host. Choose one.

**1a. Any Node host (22.6 or newer), such as Fly, Render, Railway or a VPS**

- Build command: `npm ci --omit=dev`
- Start command: `npm run server`
- Health check: `GET /health`

| Variable | Meaning |
| --- | --- |
| `PORT` | Port to listen on (47322; most hosts set it for you) |
| `HOST` | Address to listen on (`0.0.0.0`) |
| `ORIGINS` | Pages that may connect, separated by commas, e.g. `https://timothy192001.github.io`. Empty: any page |

The game is served over https, so the address must be `wss://`; hosts like these add that for you, on your own VPS put a proxy such as Caddy in front. Run **one** instance: rooms live in its memory, so a restart ends the duels being played.

**1b. PartyKit**

```bash
cd server && npx partykit deploy
```

The same rooms and queue run there through `party.ts` and `party-lobby.ts`. `ORIGINS` is not read on PartyKit.

**2. Check it**: point a local page at it before publishing.

```bash
VITE_DUEL_SERVER=wss://duel.example.com npm run dev
```

**3. Switch it on**: put the address in `LIVE_SERVER` in `src/net/config.ts` (or set `VITE_DUEL_SERVER` when building) and publish the game as usual.

## Folder layout

```
index.html              Page shell and HUD
package.json            Scripts and dependencies
package-lock.json       Locked install
vite.config.ts          Dev server, port 47321, relative build base
tsconfig.json           Typecheck settings
server.mjs              Optional static server for dist/
public/models/          Optional captain models (see below)
src/main.ts             Boots the game
src/style.css           Menu, HUD, and phone controls
src/game/game.ts        Match loop, camera, combat, building
src/game/world.ts       Map, bases, cores, props
src/game/samurai.ts     Low-poly figures, the GLB loader, and the GLB rig hookup
src/game/rig.ts         Invented skeleton, skin weights, and walk/strike poses for the GLBs
src/game/rig.test.ts    Rig checks (plain node, no three.js)
src/game/elements.ts    The four bastions, stats, and costs
src/game/input.ts       Keyboard, mouse, and the on-screen stick
src/game/sim.ts         Damage, steering, and placement rules
src/game/sim.test.ts    Rule checks
src/game/audio.ts       Small synthesized sounds
```

`npm run dev` and `npm run build` do not need a `.git` directory. `node_modules/` and `dist/` are generated and are not part of the source.

## Captain models

Soldiers are original low-poly samurai: crescent helm, mask, paired swords, colored by element. They are not rigged. While they run they bob and lean, and a strike twists the body and the blade.

The four captain GLBs in `public/models/` are static meshes with no skeleton. When the player's GLB loads, `samurai.ts` gives it one at runtime. `rig.ts` places seven joints (hips, two thighs, two shins, two arms) and works out skin weights for every vertex from where it sits, then `samurai.ts` builds a `SkinnedMesh` from that. The captain gets a real leg-swing walk cycle, counter-swinging arms, and an overhead chop with the sword arm. The katana is part of the mesh and stays on the hip. If a GLB is missing or fails to load, the low-poly figure stays.

The loader requests `./models/<file>` from the page, so a built site looks for those files next to `index.html` in `models/`. Vite copies `public/models/` into `dist/models/` on build. `Wind_Male_01_samurai.glb` is the Air captain. Soldiers stay on the light figures so a phone does not have to download four large models. The hit and burn flash tints the GLB too, since each worn model has its own material.
