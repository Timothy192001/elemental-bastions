# Realism baseline (Stage 0)

The "before" pictures for the realism upgrade are the look plan's baseline sheets in
`docs/look/baseline/<map>-<low|medium|high>-<desktop|phone>.jpg` (18 sheets: 3 maps x 3 tiers x desktop and phone,
taken with `tools/shots/look.cjs` from the fixed spots in `tools/shots/spots/look-*.json`).

They were taken on main 22d11f7. This branch starts from main 4ac4f4f; between the two only test hooks
(`lookInfo`, `passNames`), the offline cache version and one menu blurb changed (`git diff 22d11f7 4ac4f4f -- src`),
nothing that is drawn. So the pictures still show exactly what main looks like, and they are not copied here (4.2 MB).

Each stage's "after" sheets go in `docs/realism/<stage>/` and are compared against those.
