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
- WASD or arrows to run, Shift to sprint
- Tab or middle click to lock on to the foe nearest the middle of the view (again to let go); X / B switch to the next foe left / right (Z opens the move wheel). Locked on, you face your foe and circle them, and the camera keeps you both in view. On a phone, tap a foe to lock on and flick sideways on the look side to switch; on a controller, click and flick the right stick. Settings → Controls → Fight stance: Auto (locks on in a close fight by itself, the phone default), Lock-on only, Off.
- Click or J to punch. There are no swords: everyone fights bare-handed and bends. Keep punching for a four-hit combo that is different for each element, with the element on your fists: Earth grows a rock shell over each fist (jab, cross, hook, then a stomp-punch that slams the ground all around you); Fire's fists burn and each punch throws a cone of flame (jab, cross, front kick, then a spinning kick that burns longer); Air's forearms swirl with wind and each punch is a gust (jab, cross, open palm, then a flying kick that throws you into the air); Water wraps each fist in water and each punch flings a splash (palm, hook, cross, then a low spinning sweep that sends a wave and slows longer). A dodge or a dash cuts the combo short.
- Q to dash: a burst forward, or backward if you hold S (or the stick back). You keep facing forward either way. Your element pushes you: it bursts out behind you on a forward dash and in front of you on a backward one (Fire jets of flame, Water a jet of water, Earth a slab of rock bursting out of the ground, Air a gust). One dash in the air, then wait for it to come back. Jump during a dash to carry the speed.
- Run at a low broken wall or rubble heap (knee to chest high) and you vault over it by yourself. Dodge while sprinting for the **Element Charge**: you burst through foes wrapped in your element (Earth a boulder, Fire a comet, Water a wave, Air a gust), throwing them aside and knocking their attack out of their hands (every 2.4 s). You shout "Charge!" as you go and your soldiers nearby answer and charge with you; when your health runs low you call "Help me!" and they come to you. Soldiers shout too as they push, take posts, break gates and fall (Settings → Sound → Battle chatter: Off, Some, Lots).
- Space to jump; press it again in the air to double jump. You flip the way you push: forward (or no push) a front flip, back a backflip, left or right a side flip. Keep Jump held up there to ride your element
- Hold Space in the air to bend-fly: Fire rides jets, Air glides, Water rides a water spout, Earth launches off a pillar and surfs a rock slab (the Flight bar shows what is left; it refills on the ground)
- Hold Punch to charge your element and let go to bend it (longer charge = bigger). What you hold when you let go picks the move:
  - Fire: fireball / forward: a fan of three / back: ring of flame / in the air: meteor
  - Water: water blast / forward: piercing jet / back: tidal wave / in the air: ice spear
  - Earth: rips a rock from the ground and throws it / forward: rolling boulder / back: stone wall / in the air: rock drop
  - Air: air blast / forward: wind blade / back: escape gust / in the air: air slam (air is nearly invisible: watch the air bend round it, the grass flatten and the dust and leaves fly)
  Soldiers on every side bend too, weaker and less often.
- Hard hits (like Air's Gale) knock fighters down for a moment; a cut that is blocked bounces back and staggers the attacker
- Hold K to block (most of a hit from the front is soaked; you move slower). Press K just before a hit lands to parry: no damage, the attacker staggers, and your next strike comes sooner
- C to dodge: a roll on the ground (you cannot be hit early in it), a short dash in the air. With no direction held you roll backwards.
- **Two element buttons**, each with its own list of moves (they share the Energy bar shown in the Art row; it refills after a moment):
  - **Attack button** (E or the right mouse button; R steps through its list): **Element Shot** (tap for a quick shot; hold to charge it up to 1.4 s for a much bigger, slower hit that costs more Energy and splashes round where it lands), **Jab** (a cheap, very fast short shot that stuns for a moment), the **signature move**, then the two **techniques**
  - **Skill button** (F; T steps through its list): **Bending Wall**, a **control** move, a **utility** move, then your **Art**
  - Bending Wall (press again while it stands and it goes off at them): Earth raises a stone wall in front of you that stops everything from that side (it stays where you raised it, 4.5 s); Fire puts up a wall of flame that turns with you, cuts most of a hit and burns anyone who walks through; Water raises a curved wall of water that soaks up a hit and shoves and slows anyone who touches it; Air spins a round shield of wind all round you that turns some of every hit and pushes foes away
  - Control moves: Fire **Lightning** (a slow wind-up, then a bolt that hits hard and stuns for a second, far away), Water **Ice Prison** (freezes the foe in front in ice for nearly two seconds), Earth **Earth Pillar** (a column of rock bursts up under the foe and throws them in the air), Air **Updraft** (lifts everyone in front of you off their feet)
  - Utility moves: Fire **Jet Dash** (rocket forward on fire jets, shoving and burning whoever you hit), Water **Healing Water** (heals 30% of your health over two seconds), Earth **Stone Armour** (rocks cover you: half damage, a little slower, 6 s), Air **Air Scooter** (ride a ball of air, much faster, 4 s)
  - Enemy and allied fighters use the skill button too: watch for a wall going up, sparks gathering for Lightning (step aside; it fires where they faced), ice forming, or a soldier healing. A bot's freeze or stun on you is shorter than yours on them
  - Arts: Earth raises a short wall (Bulwark), Fire bursts and burns (Cinder Burst), Air shoves (Gale), Water slows (Undertow). A ring (or for Gale a cone) glows on the ground for a moment first, so foes can step out of it or block
- **Harmony Storm** (the Harmonist only): your kills fill the Storm meter (about 20 fill it; bringing a teammate back counts too). When it glows, press **G** (right stick click on a controller, the round **Storm** button on a phone): a shock throws down everyone near, and you rise into a bubble of wind with rocks, fireballs and water orbs circling you. For 15 s you fly (Jump climbs), Punch fires the next piece at the foe nearest your aim (hold it for a stream: rock, fire, water, ...; each grows back), either element button throws an air blast that hurls everyone within 10 m away, and you take half damage and cannot be knocked down. When it ends, or you press G again, you drop and every piece left crashes down round you
- **Ground pound**: double jump, then punch. You dive and your fist hits the ground: Air blasts a gust out all round (throws foes far), Earth cracks the ground and rocks burst up (throws them highest), Fire sends a ring of blazing fire round you (burns), Water bursts in splashing waves (reaches furthest and slows)
- Signature moves:
- Techniques (each with its own karate move):
  - Fire: **Fire Wheel** (an axe kick sends a standing wheel of fire rolling along the ground through everyone in its path) and **Fire Volley** (five quick punches, a fireball off every fist, each bending toward the foe in front)
  - Water: **Ice Daggers** (a wide sweep of both arms flings a fan of seven ice daggers that slow) and **Geyser** (the ground bubbles under the foe in front for half a second, then a column of water blasts them into the air)
  - Earth: **Boulder Toss** (tear a boulder out of the ground, raise it and heave it; it bursts where it lands) and **Earth Wave** (fists into the ground; a wave of rock slabs rolls out ahead and throws down everyone it passes under)
  - Air: **Wind Blade** (a knife-hand slash sends a fast, nearly invisible crescent of air that cuts through a line of foes) and **Air Cannon** (cup a ball of air at the hip and thrust it out; it bursts and throws everyone round it away)
  - Enemy and allied fighters use their element's techniques too, so watch for a bubbling patch of ground, a wheel of fire or a boulder lifting out of the earth
- Scroll the wheel to step the camera in or out

Fighting (the new fighting is played in the **Combat Depth** and **Duel** modes; the other modes keep the classic fighting so you can compare. The same on every device; How to play → **Fighting** lists your device's buttons, and each line has a Dojo drill: Play → Duel → Dojo)

- **Light** J or click (X; tap Punch on a phone): up to four chain into a combo
- **Heavy** L or U (RT; swipe up on Punch, or the Heavy button with full phone controls): slow and hard, shrugs off light hits; hold to charge. After 1-3 lights it is an ender: Rising (launch), Breaker (smashes guard) or your element's own
- **Block / parry** hold K (LT): start it just before a hit to parry, very late for a Perfect parry (slow-down, free counter)
- **Dodge** C (B): dodge right as a blow arrives for a Perfect dodge. Dodge while being hit: **Shed Step** (three pips) leaves a husk and blinks you clear
- **Balance** the thin bar under health. Empty = Broken: a red diamond shows, punch it for an **Ending Strike**
- **Surge** V (LB and RB together; the round Surge button): one segment = Surge Strike, three = your Ultimate; hold with three for Awakening, at low health for Last Breath
- **Elements** a hit leaves a coloured ring; another element on it causes a reaction (STEAM, FREEZE ...). Water beats Fire, Fire beats Air, Air beats Earth, Earth beats Water
- **Tells and perils** a star glints before a foe strikes (gold = cannot be blocked). A red ring under a foe is a peril: sidestep a thrust, jump a sweep
- **Challenge** hold block still beside a lone captain (or tap Challenge on a phone): a standoff. Hold Punch and let go the moment he moves
- **Duel** mode (Ruined Plain): one rival, rounds, and the Dojo practice dummy
- **Trial** mode (Drowned Field, a trial look): the Duel with lifelike faces on the samurai armour, each element moving its own way, in a rope ring on a sunlit field of flooded craters
- **Trial 2** mode (Tide Meadow): a bending duel between any two of Earth, Water, Fire and Air: eighteen moves on one button each, some in a second stance on the same buttons (Water / Ice, Blaze / Lightning, Storm / Sky: Tab, or click the right stick, or tap that tab again on a phone). Press a move's button again to flow into a second one, a standing wall's to send it at them; hold Block (K or right mouse) for your element's guard; double jump and punch for a Ground Pound; hold Jump in the air to ride

Controller (Xbox, PlayStation or any standard pad; plug it in or pair it, then press a button)

- Left stick runs (push it all the way, or click it, to sprint). Right stick looks
- A jumps (hold in the air to fly). B dodges (hold to roll). X or RT punches (hold to charge a bend)
- Y (Triangle) uses your attack move (hold it to charge the shot or for the flamethrower); D-pad left / right change the attack move (LB still steps through them too). D-pad up uses your skill move; D-pad down changes it. The moves on each show bottom right while you play a controller, and the whole controller card shows on the pause screen. RB dashes (pull the stick back to dash backward). LT (L2) blocks: your element's wall rises in front of you (tap it just before a hit to parry). Double jump and press X for the ground pound Hold D-pad left for the move wheel instead (a tap still steps back): point either stick at any move and let go; or tap Share / View to open it, LB / RB step round, A picks, B closes.
- The Menu / Options button pauses
- In menus the D-pad or left stick moves between buttons, A presses, B goes back. The controller rumbles on big hits (turn it off with Vibration in Settings)
- PlayStation names: A = Cross, B = Circle, X = Square, Y = Triangle, LB / RB = L1 / R1, LT / RT = L2 / R2

Phone

- The left stick runs. Drag the right side of the screen to look. The stick appears under your thumb
- Three buttons on the bottom right (Simple phone controls, on by default):
  - **Punch**: tap for the 4-hit combo, hold to charge a bend
  - **Attack button** (above Punch): tap to use the chosen move, hold to charge the Element Shot; swipe up or down on it to change move (Element Shot → Jab → signature → technique 1 → technique 2)
  - **Skill button** (left of the attack button): tap to use it; swipe up or down to change move (Bending Wall → control → utility → Art)
  - Double jump, then tap Punch for the ground pound
  - **Jump**: tap to jump (twice to double jump, hold in the air to fly); swipe left or right to dodge that way (keep holding to roll); swipe up to dash (with the stick pulled back, dash backward); swipe down and hold to block (just before a hit to parry). Little arrows on the buttons show the swipes
- **Block**: the round button left of Jump (hold it; press it just before a hit to parry). **Auto block** (Settings → Controls, on for phones) blocks blows from the front for you while you are not attacking
- **Moves**: hold the round button on the left edge, slide toward any element move and let go to put it on its button (a quick tap leaves the wheel open to tap a move). On a keyboard, Z opens it. On a controller, hold D-pad left, point either stick at a move and let go (tap D-pad left to leave it open: LB / RB step round, A picks, B closes)
- Turn off "Simple phone controls" in Settings → Controls to get every button back: Dodge, Jump, Block (hold), and Punch along the bottom right, with the skill button, Swap, Dash and the attack button above them (the attack button above Punch; swipe on the skill button to change its move). Pull the stick back while pressing Dash to dash backward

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

Duels between two players, best of three, with the bending of all four elements. A small room server (`server/`) decides everything; the page (`src/net/`) sends key presses and draws what comes back. The duel is drawn as a simple flat picture for now, not in the 3D arena.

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
