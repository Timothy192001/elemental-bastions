# Putting your V68 character in the game

Since 22 December the game ships with character-forge's own V68 (its hooded stone bender) and four elemental fighters, in
`public/models/forge/`. This page is about putting in one other or newer character file: Trial 2 wears it as soon as it
finds it, on either side. Without any of them the game's samurai do the same fourteen moves, so nothing is ever broken or
missing. For a whole export (several characters, packs of movements, the manifest) see
[forge-drop-in.md](forge-drop-in.md).

## Two ways to put it in

**Try it on one phone or computer (nothing is published).** Open Trial 2, find the row **Your character**, tap it and
pick your `V68.glb`, together with its packs of movements and `animation-manifest.json` if you have them (select them
all at once). The game checks the files, wears the character at once and keeps everything on that device, also with no
internet. One file picked later replaces only its own kind: a new body keeps the packs, a pack of the same name takes
the old one's place. **Remove** takes it all away again. Clearing the browser's site data removes it too.

**Put it in the game for everyone.** Save the file as `public/models/forge/characters/V68.glb`, or as before as
`public/models/V68.glb` (this exact name, capital V), and publish as usual. No code changes. Phones pick up a new or
changed file the next time they open the game. Delete the file and publish again to go back to the samurai. A file
picked on a device wins over the published one on that device.

Before publishing, `npm run forge:check` says what the game will make of it.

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
- Walking, running, jumping, being hit and falling come from the game, unless the file or a pack beside it has them.
- A character that is far too big or small (centimetres), or lies on its back, is scaled and stood up.
- Legs that would poke through a skirt or a robe in a deep stance are drawn behind the cloth. (Legs that stick out past
  its edge still show: that is for the cloth's weights in Blender.)
- Lamps, cameras and loose props in the file are left out. Travel of the whole armature is ignored: the game moves
  the fighter.

## If something looks wrong

- *"The skeleton has bones missing (...)"*: the armature was renamed. Give the bones the names above, export again.
- *"... turned another way ..."*: the names are right, but the bones' own axes are not the shared skeleton's (another
  program, or another setting for the bone axes on import). Bind the character to the forge's skeleton and export again.
- *"The file is cut short ..."*: the copy or download stopped half way. Copy it again.
- The body slides or a move strikes at the wrong moment: the action was exported at another frame rate. Use 30.
- For people working on the code: the body is made in `src/game/bending-body.ts`, the file check is
  `src/game/bending-glb.ts`, finding and keeping files `src/game/motion-loader.ts` and `motion-files.ts`,
  and `tools/shots/body-lab.cjs` takes pictures of every move on any file (`V68=/path/to/file.glb BODIES=v68`).
