# Dropping character-forge exports into the game

Put what `character-forge` exports into **`public/models/forge/`**, publish as usual, done. No code changes, no list to
edit: the build looks into the folder (and its subfolders) and tells the game what is there. Take files out again and
the game goes back to what it has: every one of the 100 animations has a stand-in, so nothing is ever missing.

What is there now is character-forge's whole bending library, copied as it was built (`README.txt` in the folder says
from which commit and how to make a newer one):

```
public/models/forge/
  animation-manifest.json      what each clip is: its effect frames, windows, travel (see below)
  packs/locomotion.glb         clips without a body: 100 in six files (locomotion, defence, earth_stone, water_ice,
                               fire_bending, air_bending)
  packs/extras.glb             13 more that fill no place among the 100 (see "Beside the 100")
  fighters/stone.glb           V68, the hooded stone bender; and earth, water, fire, air
  fighters/fire_battlegear.glb, fire_samurai.glb ...   the same five in the designer's two other outfits
  fighters/fighters.json       who bends what, and what they wear
  gear/fire_gear.glb ...       gauntlets and accessories for each of the five
```

File and folder names are free. A character file may carry clips itself, and everything may sit in one GLB. Two files may
have the same name in different folders (`packs/fire.glb`, `fighters/fire.glb`): the paths in the manifest tell them
apart.

Check an export before publishing (says which of the 100 roles it fills and what is wrong, in plain lines):

```bash
npm run forge:check
```

It reads the files the way the game does, and also an export that is not dropped in yet
(`npm run forge:check -- ../character-forge/exports`). It measures the clips too: travel that differs from the manifest,
loops that do not close, feet under the floor, a figure that skates. `-- --for fire` shows another character's table,
`-- --json` is for scripts. It ends with an error only when something would not play at all.

To try an export on one phone or computer without publishing anything: in Trial 2's row **Your character** pick its files
(characters, packs and the manifest), all at once or one folder after the other: new packs take the place of the packs
picked before, new characters of the characters, and a single pack only of the one with its name. They stay on that
device until **Remove**.

## Outfits for the character designer

A character file made as an outfit is what the player wears who picks it. Without one (or while it cannot be fetched) the
game builds battlegear or samurai armor over the character's own clothes. Name it after the element or the character, then the outfit: `fighters/fire_battlegear.glb`,
`fighters/earth_samurai.glb`, `fighters/V68_samurai.glb`. In the manifest it is a character like any other (`id`
`fire_samurai`, `file`, `bends`), or needs no entry. It must be a whole body on the shared skeleton. Nobody wears it of
itself: only the player who picks that outfit in the designer, who then gets this body instead of the built plates.
An outfit picked during a match (pause menu) is put on as soon as its file is in.

**Gauntlets and accessories** are one file a character: `gear/fire_gear.glb` (`<who>_gear.glb`, any folder). Every item is
in it once for each outfit, as meshes on the character's own skeleton, bound where the character is. A mesh says what it is
in its extras (`item`, `outfit`) or its name: `Samurai_Kote_Plates` = outfit (`Robe`, `Battlegear`, `Samurai`), item, part.
Items: `Forged`, `Kote`, `Wraps`, `Menpo`, `Headband`, `Pauldrons`, `Cape`. What is missing, or does not fit the skeleton, the
game builds itself, and so the war sash, which is not among them. "None" is the forearm of the wraps in the sleeve's colour:
the characters have no arm under their bracers.

Outfits and gear are fetched only once somebody has chosen them; a phone keeps only those that are worn.

## The files

- **GLB** (glTF binary), +Y up, the figure facing the front (+Z in the file, -Y in Blender), feet on the floor, 30
  frames a second. No Draco, no KTX2; meshopt is fine.
- **Skeleton:** the shared one (`root`, `pelvis`, `spine_01`-`spine_03`, `neck_01`, `Head`, and per side `_l` / `_r`
  `clavicle`, `upperarm`, `lowerarm`, `hand`, `thigh`, `calf`, `foot`, `ball`, fingers `thumb_01_l` ... ). Every
  character has the same bones resting the same way, whatever its size: a clip made on one plays on all.
- **Loose cloth** (may be missing): `skirt_front_l`, `skirt_back_l` on the thigh, `hem_front_l`, `hem_back_l` on the calf,
  `sleeve_l` on the upper arm, `cuff_l` on the lower arm, the same with `_r`, and `hood` on the head. Clips may turn them;
  the game counts from the way each rests, so a clip without them leaves the cloth as it was cut. On top of that skirts
  and sash ends swing with how the fighter really runs, stops and turns (half as much as on a robe without these bones).
- **What is refused**, with one plain line, while everything else plays on: a character without `root` or one of the 22
  body bones (fingers may be missing: then the hands stay stiff), bones whose own axes point another way than the shared
  skeleton's, more than 1.5 million triangles or 160 MB. A pack that cannot be read loses only itself. Aim for 60,000
  triangles and 25 MB for a character; GitHub takes no file over 100 MB.
- **Pictures** up to 2048 pixels are as sharp as the game can show. A phone gets each one at half its size (1024 at
  most): the hooded V68's 24 pictures take 37 MB of its memory that way instead of 146.
- **Root motion** goes on the bone `root`; the game takes it out of the pose and moves the fighter by it. Travel of the
  armature itself is not read.

## animation-manifest.json

```json
{
  "version": 1,
  "fps": 30,
  "frame_base": 1,
  "characters": [
    { "id": "v68", "name": "V68", "file": "characters/V68.glb", "bends": ["earth", "stone", "water", "ice"] }
  ],
  "clips": [
    {
      "name": "Bend_E02_StoneWall_v03",
      "role": "earth.wall",
      "file": "packs/earth_stone.glb",
      "seconds": 1.6,
      "loop": false,
      "root_motion": { "forward": 0, "left": 0, "up": 0, "yaw_deg": 0 },
      "fx": [{ "frame": 14, "name": "stomp" }, { "frame": 22, "name": "wall" }, { "frame": 38, "name": "release" }],
      "hit": [22, 30],
      "cancel": [38, 49],
      "combo": [30, 44],
      "stamina": 22,
      "cooldown": 4
    }
  ]
}
```

- `name` is the exact animation name in the GLB. **It is the only thing that must be there.**
- `role` is one of the 100 ids below. Without it the game reads the role from the name (`Water_Whip_2`,
  `Evade_Dash_Left`, `Bend_E02_StoneWall_v03`), so clear names work too.
- Frames count from `frame_base` (1 = Blender's way: frame 1 is the start of the clip).
- `fx`: when the effect leaves the body. The game starts its rocks, water and blows on exactly these frames. Names it
  knows are in the table; others keep their place in the order.
- `hit`, `cancel`, `combo`: first and last frame. `stamina` is out of 100, `cooldown` in seconds.
- `"needed_by_game": false` marks a clip that is in the file beside the ones made for the game: it plays only where no
  other clip does. The forge's `BendWS_...` takes count that way by themselves when there is a `Bend_...` clip as well.
- Spelling is forgiving: `fx_spawn_frame`, `effect_frames`, `events`, `hitbox_window`, `cancel_window`, `combo_window`,
  `duration`, `root_motion_delta`, `stamina_cost` and camelCase all work, and `clips` may be an object keyed by name.

**Without a manifest** the game goes by the names of the files and clips and by what else lies there: a
`NAME.clips.json` beside a GLB (as `export_game_glb.py` writes it), one `.json` for each clip (as in
`animations/water_stone/metadata`), effect frames in the animations' `extras`. All of them may be there at once; the
manifest has the first word.

**Who wears what.** `bends` says what a character bends (`element` does as well; without either, the file's name:
`Fire_Samurai.glb` bends fire).

- **Trial 2:** a fire or an air bender wears the fighter of that element. Earth and water: the player wears a character called V68 when there is one, else the one of their element, else one that
  says nothing about elements; the foe wears the one of its element. For earth the *stone* bender comes first: in the
  bending library that is the hooded V68. Where there is no character the game's samurai play the packs' clips.
- **Trial:** its four people have outfits made for them, so they only give way to a character with clothes of its own.
  A character whose `parts` (in its manifest) are no more than a body and a `Suit` keeps waiting; the clips play on the
  Trial's people all the same. V68 and the stone bender belong to Trial 2.
- **Every other mode** (Duel, Last Stand, Bastion Siege, Conquest, Combat Depth, Fortress Siege): once an export is
  there, its fighters are the captains and the soldiers, each of its own element, moved by the clips. An element without
  a fighter keeps the game's own samurai.

**What wins** when something is there twice: files picked on the device, then this folder, then the older place
`public/models/V68.glb`; a clip with a `role` before one whose name was read; then the newer version (`_v03` before
`_v02`).

## The 100 roles

| Group | Roles |
| --- | --- |
| Locomotion & footwork (22) | `idle.earth` `idle.stone` `idle.water` `idle.fire` `idle.air` · `walk.f` `walk.b` `walk.l` `walk.r` · `jog.f` `jog.b` `jog.l` `jog.r` · `sprint` `start` `stop` · `pivot.90` `pivot.180` (to the left) · `jump` `apex` `land.soft` `land.roll` |
| Dodges, blocks, recoveries (20) | `dodge.spin` · `dash.f` `dash.b` `dash.l` `dash.r` · `duck` `backflip` · `guard.earth` `guard.water` `guard.fire` `guard.air` · `hit.front` `hit.back` `hit.left` `hit.right` · `knockback` `knockdown` `kipup` · `breakfree` `recover` |
| Earth & stone (22) | `earth.splitstone` `earth.wall` `earth.slab` `earth.slab.charged` · `earth.gauntlets` (rock on) `earth.gauntlets.uppercut` `earth.gauntlets.hook` `earth.gauntlets.hammer` · `stone.block` `stone.spikes` `stone.spikes.line` · `stone.ride.mount` `stone.ride.surf` `stone.ride.leanL` `stone.ride.leanR` `stone.ride.dismount` · `earth.stomp` `earth.boulder` `earth.fissure` `earth.pillar` `earth.shield` `earth.finisher` |
| Water & ice (18) | `water.jet` `water.jet.sweep` · `ice.wall` · `ice.spikes` `ice.spikes.barrage` · `water.tide.sphere` `water.tide.surge` · `water.whip.1` `water.whip.2` `water.whip.3` `water.whip.4` · `ice.nova` `water.surf` `water.ring` `water.heal` `water.mist` `ice.prison` `water.finisher` |
| Fire & air (18) | `fire.jab.l` `fire.jab.r` `fire.kick` `fire.arc.l` `fire.arc.r` `fire.dash` `fire.ball` `fire.lightning` `fire.finisher` · `air.push` `air.cyclone` `air.scooter` `air.leap` `air.slam` `air.blade` `air.vacuum` `air.deflect` `air.emote` |

**Beside the 100** the game knows 35 more clips, by their names:

| Clip | Where it plays | Marks |
| --- | --- | --- |
| `Water_Rising_Column` | a water bender's second jump, up a column of water | `column` · `top` |
| `Match_Intro` | both fighters while Trial 2 counts 3-2-1 | |
| `Break_Free_Dash` | Break-Free with the stick held to a side (mirrored for the right) | `crack` · `burst` · `land` |
| `Stone_Aerial_Kick` | the Stone move Flying Kick | `leap` · `kick` · `land` |
| `Water_Spout` | the Water move Water Spout | `gather` · `swirl` · `spout` · `off` |

| `Fire_Roundhouse_Kick` → `Fire_Spinning_Heel_Kick`, `Fire_Axe_Kick`, `Fire_Whip_Lash`, `Fire_Wall` → `Fire_Shield_Disperse`, `Fire_Combustion_Blast`, `Fire_Jet_Hover`, `Fire_Combo_Barrage` | Trial 2's Fire moves (after the arrow: pressed again); the kicks also in the combos and kicks of the other modes | the effect on each blow, `takeoff` / `pivot`, `land`, `off` |
| `Fire_Tornado_Kick`, `Fire_Low_Sweep_Kick`, `Fire_Lightning_Charged` | after the Jet Dash, the Flame Spin Kick and Lightning, pressed again | the same |
| `Air_Crescent_Kick` → `Air_Back_Snap_Kick`, `Air_Butterfly_Kick` → `Air_Tornado_Sweep_Kick`, `Air_Flying_Double_Kick`, `Air_Cyclone_Shield`, `Air_Glider_Hover`, `Air_Wind_Tunnel`, `Air_Hurricane_Finisher` | Trial 2's Air moves | the same |
| `Air_Blade_Volley`, `Air_Updraft_Launch`, `Air_Spiral_Counter` | after the Wind Blade, the Vacuum Pull and the Deflect Vortex, pressed again | the same |
| `DoubleJump_FrontFlip`, `_BackFlip`, `_SideFlip_Left`, `_SideFlip_Right` | known by name; the game does not play them yet | |
| `GroundPound_Drop`, `GroundPound_Impact` | known by name; the game does not play them yet | `plunge` · `impact` |

Without one of them the bow, the plain Break-Free or a stand-in plays. Any other clip without a role is left alone, and the checker says so.

## Effect names the moves know

| Move | Marks, in order |
| --- | --- |
| `earth.splitstone` | `wedge` (rock comes up) · `split` (it tears and drives out) |
| `earth.wall` | `stomp` · `wall` (rises) |
| `earth.slab` | `slab` (torn out) · `launch` |
| `earth.gauntlets` … | `gloves` · `uppercut` · `hook` · `hammer` · `off` |
| `stone.block` | `block` · `push` · `off` |
| `stone.spikes` | `spikes` · `wave2` |
| `stone.ride.*` | `ride` (slab under the feet) · `land` |
| `dodge.spin` | `slip` (untouchable from here) · `recover` (to here) |
| `water.jet` | `gather` · `jet` · `off` |
| `ice.wall` | `gather` · `waterWall` · `freeze` |
| `ice.spikes` | `gather` · `right` · `left` · `right` |
| `water.tide.*` | `sphere` (gathers overhead) · `rush` (thrown forward) |
| `breakfree` | `crack` · `burst` |
| Flying Kick | `leap` · `kick` (the foot lands) · `land` |
| Water Spout | `gather` · `swirl` · `spout` (it comes up under the foe) · `off` |

## The second press

In Trial 2 the same button pressed again, while the blow goes out, flows on into a second move. Eleven roles are used
for these. Each needs one mark: its blow. Any name will do: a name that says what the move does counts first, else the
effect that goes off while the clip's `hit` window is open, else its first effect. A clip that winds up for a long time
is cut into further on, since the first blow has wound the body up already. Without the clip a stand-in plays.

| First press | Second press | Role | Its blow |
| --- | --- | --- | --- |
| Splitstone | Ground Fissure | `earth.fissure` | the ground tears |
| Stone Wall | Rock Shield Push | `earth.shield` | the push |
| Slab Shot | Boulder Hurl | `earth.boulder` | it leaves the hands |
| Rock Gauntlets (after the uppercut) | Gauntlet Hook | `earth.gauntlets.hook` | the fist lands |
| Earth Block | Pillar Launch | `earth.pillar` | the pillar comes up |
| Mountain Spikes | Spike Line | `stone.spikes.line` | the first spikes |
| Stone Ride | Seismic Stomp | `earth.stomp` | the foot comes down |
| Water Jet | Jet Sweep | `water.jet.sweep` | the water starts |
| Ice Wall | Frost Nova | `ice.nova` | the ice breaks out |
| Ice Spikes | Ice Barrage | `ice.spikes.barrage` | the first line |
| Tidal Rush | Tsunami | `water.finisher` | the wave goes |

`combo` on the first move's clip says when the second press counts; without it, from just after the blow to the end.

## Effects on any clip

These names work on **every** clip, also on a walk, a stop or a landing. The game sets them off on exactly the marked
frame, at the feet or at the hands:

`dust` · `grit` · `crack ground` · `flame` · `spark` · `splash` · `column` (of water) · `frost` · `mist` · `gust` ·
`leaves` · `swish` (sound) · `step` (sound) · `shake` (camera) · `hit stop`

Say where and how much in the same name: `big dust`, `flame hand r`, `small splash left hand`.

```json
{ "name": "Hard_Stop", "role": "stop", "fx": [{ "frame": 5, "name": "big dust" }, { "frame": 5, "name": "step" }] }
```

## How heavy a move feels

`"shake": 0.5` (camera shake at the blow, 0 to 1) and `"hit_stop": 0.06` (seconds the picture holds still) on a clip make
its move heavier or lighter than usual. `stamina` and `cooldown` do the same for its price. The game keeps all four within
sane bounds (cost at most double, never free). The usual numbers are in `src/game/motion-hooks.ts`.

## For people working on the code

| File | What it does |
| --- | --- |
| `tools/forge/vite-forge.ts` | lists the folder into `models/forge/index.json` (dev server and build): sizes, a hash for each file, clip names, the manifests |
| `src/game/motion-files.ts` | what a file is, which are characters and which packs, files picked on this device |
| `src/game/motion-manifest.ts` | reads manifests and sidecars in any spelling, holds them against the real clips, clips to roles (names: `motion-roles.ts`) |
| `src/game/motion-kit.ts` | what one body can play of it, and the line in the setup row |
| `src/game/motion-loader.ts` | loads it while the game runs: bodies, packs one by one in the background, plan books |
| `tools/forge/check.ts` | `npm run forge:check` |
| `tools/forge/sample.ts` | writes a made-up export, once with a tidy and once with a messy manifest, to try all of this with |

`public/sw.js` keeps the files on the phone by their hash: a changed file is fetched again, the others are not.
