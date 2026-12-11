# Baseline look (Step 3)

Contact sheets: `docs/look/baseline/<map>-<low|medium|high>-<desktop|phone>.jpg`, taken on the branch's first build
(main 22d11f7 plus the test hooks only) with `tools/shots/look.cjs baseline <q> <map>`, gold hour, clear weather,
Earth player. Software WebGL in a container, so frame rates in these runs mean nothing; only the look counts.
Every later look step compares against these pictures and `LOOK.md`.

## The Four Bastions

- Good: each city reads at a glance by colour and shape (green and gold Earth, black and red Fire, sandstone and blue
  Air, white and blue Water); gates, banners and emblems are clear from 30 m.
- Good: the Fire city's avenue (braziers, lava gutters, red houses) is the best-looking place in the game.
- Good: the lava pool's cracked glowing crust and the gold-hour sky.
- Weak: the walls are flat repeated textures with no weathering, moss or ground contact; they meet the ground in a
  hard line.
- Weak: trees are smooth stacked blobs and the coloured bush / mushroom shapes look like toys next to the captains;
  the far tree line is a row of the same lollipop shapes.
- Weak: the grass is thin yellow cards that read as straw; up close they are big flat blades.
- Weak: the ground between grass is plain brown with a soft painted map; no small stones or paths at a distance.
- Weak: the wide and overview shots wash out into a beige haze, the far cities lose their colour.
- Weak: the ice spikes by the Water city are plain white cones.
- Low, Medium and High look almost the same in still pictures: High mostly adds sharper shadows (the crowd shot) and
  a little ambient occlusion. Low keeps the fog, the grass and the lava shader.

## The Ruined Plain (Last Stand)

- Good: the square ruined fortress reads clearly; the Heartstone's green beam is a strong landmark.
- Good: the great Earth city on the hill to the north gives the arena a backdrop.
- Weak: the wall runs are the same block with the same crenels repeated; caved sections look cut, not fallen.
- Weak: the mountains behind are flat, smooth, untextured cut-outs, the weakest thing in every view.
- Weak: the plain inside is a flat green-brown with scattered tufts; the collapsed houses are hard to read from a
  distance.
- Weak: the Heartstone's world label ("Heartstone") floats in a serif font that does not match the HUD.
- Weak: the crowd soldiers read as dark stick figures past ~30 m; elements are only told apart by the rings.

## The Hollow Citadel (Fortress Siege, the Long Road)

- Good: the border tower, the ford stockade and the walled village each read as their own place; banners in the camp
  give colour.
- Good: smoke columns over the village show there is a fight ahead.
- Weak: the smoke columns are hard grey bent strips with banding; they look like brush strokes, not smoke.
- Weak: the valley cliffs are a smooth red-brown wall with one texture stretched along them; no rock detail up close.
- Weak: the valley floor is mostly bare olive ground; very little grass or detail between the bases.
- Weak: the wide shot is almost all haze; the road is hard to follow from above.
- Weak: the camp tents are plain white wedges with no cloth folds or ropes.
- Weak: the stone lantern at the ford stands alone in empty ground.

## Across all maps

- The captains look good close up; the soldiers in the crowd are the weakest characters.
- Shadows are soft and short at gold hour; contact shadows under props are missing at every tier.
- Phone pictures show the same look as desktop at a lower pixel ratio; nothing breaks at 844x390.
