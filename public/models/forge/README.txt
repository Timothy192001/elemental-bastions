Drop character-forge's export here: character .glb files, packs of movements (.glb) and animation-manifest.json.
Folders inside are fine. Build again and the game uses them; nothing else has to be changed.

What the files should be like: docs/forge-drop-in.md
To see what the game would make of them:  npm run forge:check

What is here now: character-forge's bending library (the 100 clips in 6 packs, 43 more beside them (Fire's and
Air's further moves and kicks in their own packs, the flips and the ground pound in packs/acrobatics.glb, the rest in
packs/extras.glb), and 5 fighters; "stone" is the hooded V68), from its main at commit acfa3c0, 23 December 2026. Every
clip also moves the 13 bones of the loose cloth (skirt, hem, sleeves, hood). That repository keeps the finished files, so they were copied as they are:

    bending/fighters/                  -> fighters/
    bending/packs/                     -> packs/
    bending/animation-manifest.json    -> animation-manifest.json

For a newer one: delete everything here but the two .txt files, and copy those three in again. Its single file V68.glb
(bending/game/) is the same stone fighter and the same clips in one piece; it is not needed beside these.
