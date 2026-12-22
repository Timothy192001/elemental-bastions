Drop character-forge's export here: character .glb files, packs of movements (.glb) and animation-manifest.json.
Folders inside are fine. Build again and the game uses them; nothing else has to be changed.

What the files should be like: docs/forge-drop-in.md
To see what the game would make of them:  npm run forge:check

What is here now: character-forge's bending library (the 100 clips in 6 packs, 9 more in packs/extras.glb, and 5
fighters; "stone" is the hooded V68), from its branch claude/peaceful-clarke-s6n51l at commit 54a76bb, 22 December
2026. Its packs and manifest are not in that repository, only what makes them. They were built with

    python3 bending/source/clips.py build --to <a folder>

and copied as they are, and fighters/ is that repository's own bending/fighters. For a newer one: delete everything
here but the two .txt files, and copy the new folders in.
