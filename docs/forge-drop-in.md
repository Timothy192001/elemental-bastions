# Dropping character-forge exports into the game

Put what `character-forge` exports into **`public/models/forge/`**, publish as usual, done. No code changes, no list to
edit: the build looks into the folder (and its subfolders) and tells the game what is there. Take files out again and
the game goes back to what it has: every one of the 100 animations has a stand-in, so nothing is ever missing.

```
public/models/forge/
  animation-manifest.json      what each clip is: its role, effect frames, windows (see below)
  characters/V68.glb           a character (any name; one file each)
  characters/fire.glb          ... more of them
  packs/locomotion.glb         clips without a body: any number of files, any names
  packs/earth_stone.glb
```

Folder names are free. A character file may carry clips itself, and everything may sit in one GLB.

Check an export before publishing (says which of the 100 roles it fills and what is wrong, in plain lines):

```bash
npm run forge:check
```

## The files

- **GLB** (glTF binary), +Y up, the figure facing the front (+Z in the file, -Y in Blender), feet on the floor, 30
  frames a second. No Draco, no KTX2; meshopt is fine.
- **Skeleton:** the shared one (`root`, `pelvis`, `spine_01`-`spine_03`, `neck_01`, `Head`, and per side `_l` / `_r`
  `clavicle`, `upperarm`, `lowerarm`, `hand`, `thigh`, `calf`, `foot`, `ball`, fingers `thumb_01_l` ... ). Every
  character has the same bones resting the same way, whatever its size: a clip made on one plays on all.
- **Root motion** goes on `root` (or the armature); the game takes it out of the pose and moves the fighter by it.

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
- Spelling is forgiving: `fx_spawn_frame`, `effect_frames`, `events`, `hitbox_window`, `cancel_window`, `combo_window`,
  `duration`, `root_motion_delta`, `stamina_cost` and camelCase all work, and `clips` may be an object keyed by name.

## The 100 roles

| Group | Roles |
| --- | --- |
| Locomotion & footwork (22) | `idle.earth` `idle.stone` `idle.water` `idle.fire` `idle.air` · `walk.f` `walk.b` `walk.l` `walk.r` · `jog.f` `jog.b` `jog.l` `jog.r` · `sprint` `start` `stop` · `pivot.90` `pivot.180` (to the left) · `jump` `apex` `land.soft` `land.roll` |
| Dodges, blocks, recoveries (20) | `dodge.spin` · `dash.f` `dash.b` `dash.l` `dash.r` · `duck` `backflip` · `guard.earth` `guard.water` `guard.fire` `guard.air` · `hit.front` `hit.back` `hit.left` `hit.right` · `knockback` `knockdown` `kipup` · `breakfree` `recover` |
| Earth & stone (22) | `earth.splitstone` `earth.wall` `earth.slab` `earth.slab.charged` · `earth.gauntlets` (rock on) `earth.gauntlets.uppercut` `earth.gauntlets.hook` `earth.gauntlets.hammer` · `stone.block` `stone.spikes` `stone.spikes.line` · `stone.ride.mount` `stone.ride.surf` `stone.ride.leanL` `stone.ride.leanR` `stone.ride.dismount` · `earth.stomp` `earth.boulder` `earth.fissure` `earth.pillar` `earth.shield` `earth.finisher` |
| Water & ice (18) | `water.jet` `water.jet.sweep` · `ice.wall` · `ice.spikes` `ice.spikes.barrage` · `water.tide.sphere` `water.tide.surge` · `water.whip.1` `water.whip.2` `water.whip.3` `water.whip.4` · `ice.nova` `water.surf` `water.ring` `water.heal` `water.mist` `ice.prison` `water.finisher` |
| Fire & air (18) | `fire.jab.l` `fire.jab.r` `fire.kick` `fire.arc.l` `fire.arc.r` `fire.dash` `fire.ball` `fire.lightning` `fire.finisher` · `air.push` `air.cyclone` `air.scooter` `air.leap` `air.slam` `air.blade` `air.vacuum` `air.deflect` `air.emote` |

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

## The second press

In Trial 2 the same button pressed again, while the blow goes out, flows on into a second move. Eleven roles are used
for these. Each needs one mark: its blow (any name; the first effect frame counts). Without the clip a stand-in plays.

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

`dust` · `grit` · `crack ground` · `flame` · `spark` · `splash` · `frost` · `mist` · `gust` · `leaves` · `swish` (sound) ·
`step` (sound) · `shake` (camera) · `hit stop`

Say where and how much in the same name: `big dust`, `flame hand r`, `small splash left hand`.

```json
{ "name": "Hard_Stop", "role": "stop", "fx": [{ "frame": 5, "name": "big dust" }, { "frame": 5, "name": "step" }] }
```

## How heavy a move feels

`"shake": 0.5` (camera shake at the blow, 0 to 1) and `"hit_stop": 0.06` (seconds the picture holds still) on a clip make
its move heavier or lighter than usual. `stamina` and `cooldown` do the same for its price. The game keeps all four within
sane bounds (cost at most double, never free). The usual numbers are in `src/game/motion-hooks.ts`.
