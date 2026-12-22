# Putting your V68 character in the game

Trial 2 (Stone and Tide) wears your own character as soon as it finds the file. Until then the game's samurai do the
same twelve moves, so nothing is ever broken or missing.

## Two ways to put it in

**Try it on one phone or computer (nothing is published).** Open Trial 2, find the row **Your character**, tap it and
pick your `V68.glb`. The game checks the file, wears it at once and keeps it on that device, also with no internet.
**Remove** takes it away again. Clearing the browser's site data removes it too.

**Put it in the game for everyone.** Save the file as `public/models/V68.glb` (this exact name, capital V) and publish
as usual. No code changes. Phones pick up a new or changed file the next time they open the game. Delete the file and
publish again to go back to the samurai. A file picked on a device wins over the published one on that device.

If a file cannot be used, the row says why in one line, and the samurai play on.

## Exporting from Blender

File > Export > glTF 2.0, then:

- **Format:** glTF Binary (`.glb`), so pictures and animation are all in the one file.
- **Transform:** +Y Up on. The character looks toward the front view (-Y), feet on the floor, in its T-pose.
- **Compression (Draco):** off. (Meshopt is fine.) **Pictures:** PNG, JPEG or WebP, not KTX2.
- **Skinning:** on, one armature. The bones keep the shared names: `pelvis`, `spine_01` to `spine_03`, `neck_01`,
  `Head`, and for each side (`_l`, `_r`) `clavicle`, `upperarm`, `lowerarm`, `hand`, `thigh`, `calf`, `foot`, `ball`,
  plus the fingers. Extra bones for the robe or the hood are welcome.
- **Animation:** on, 30 frames a second, every move as its own action (or its own NLA track). Keep the kit's names, such
  as `Bend_E01_Splitstone_v01` or `BendWS_W01_WaterJet_v02`. A prefix like `Armature|` does no harm.

Aim for about 60,000 triangles and 25 MB or less; phones struggle past 150,000 triangles or 45 MB.

## What the game sorts out by itself

- **Moves that are missing** are played with the samurai's version of the move. A file with no animation at all works
  too. The row lists which moves were filled in.
- Walking, running, jumping, being hit and falling always come from the game.
- A character that is far too big or small (centimetres), or lies on its back, is scaled and stood up.
- Legs that would poke through a skirt or a robe in a deep stance are drawn behind the cloth. (Legs that stick out past
  its edge still show: that is for the cloth's weights in Blender.)
- Lamps, cameras and loose props in the file are left out. Travel of the whole armature is ignored: the game moves
  the fighter.

## If something looks wrong

- *"The skeleton has bones missing (...)"*: the armature was renamed. Give the bones the names above, export again.
- *"The file is cut short ..."*: the copy or download stopped half way. Copy it again.
- The body slides or a move strikes at the wrong moment: the action was exported at another frame rate. Use 30.
- For people working on the code: the loader is `src/game/bending-body.ts`, the file check `src/game/bending-glb.ts`,
  and `tools/shots/body-lab.cjs` takes pictures of every move on any file (`V68=/path/to/file.glb BODIES=v68`).
