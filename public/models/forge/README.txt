Drop character-forge's export here: character .glb files, packs of movements (.glb) and animation-manifest.json.
Folders inside are fine. Build again and the game uses them; nothing else has to be changed.

What the files should be like: docs/forge-drop-in.md
To see what the game would make of them:  npm run forge:check

What is here now: character-forge's bending library (100 clips in 6 packs, 5 fighters; "stone" is the hooded V68),
built on 22 December 2026 from its branch claude/peaceful-clarke-s6n51l at commit 29aea8f with

    python3 bending/source/clips.py build --to <a folder>

and copied as it is. For a newer one: delete everything here but the two .txt files, and copy the new folder in.
