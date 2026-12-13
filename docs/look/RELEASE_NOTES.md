# Look and movement release (branch `look-and-move`)

The 100-step look and movement plan (`ELEMENTAL_BASTIONS_MASTER_PLAN.md`, progress in `PROGRESS.md`). Pictures sit in
`docs/look/`; every "before" is the baseline taken on main before the work started (`docs/look/baseline/`).

## What changed

### Light (Phase B, Steps 7-18)
- Sharper sun shadows that no longer crawl while you run; soft blob shadows on Low, faint contact shadows on Medium / High.
- Warmer bounce light off the ground, more fill at dawn and dusk so fighters in shade still read on a phone.
- Each city tints the light round it; your eyes adjust going inside the walls.
- A colour grade per time of day and weather; height fog that never hides anything within 40 m; sun shafts on Medium.
- New weather: **Mist** (Clear / Rain / Mist / Random in the match setup).
- Before / after: `docs/look/phaseB/` beside `docs/look/baseline/`.

### Characters and the crowd (Phase C, Steps 19-31)
- Skin, lacquer, cloth and leather each catch the light their own way; a rim light tinted by the time of day.
- Fire scorches, water soaks, earth dusts the armour; they fade over time.
- Faces react (effort, wince, shout); eyes and head turn to the nearest foe.
- Captains fade into crowd soldiers instead of popping; the crowd varies in height and colour, runs at matched speed.
- Officers and squad leaders carry tall banners in their side's colour.
- Lacquer plates show worn, lighter rims at their edges and seams (baked into vertex colours at load).
- Pictures: `docs/look/phaseC/captains.jpg`, `docs/look/phaseC/crowd-vs-baseline.jpg`.

### Movement and fights (Steps 32-55)
- Quicker starts and stops, a softer stick on phones, a sprint you can feel.
- **Fight stance / lock-on** (Tab, middle click, R3; on a phone it locks by itself in a fight): circle the foe, backpedal,
  switch targets with Z / X or a flick; the camera keeps you both in frame.
- **Vault** over low walls at a run, **slide** from a sprint (dodge while sprinting), harder **wall impacts**, landings
  that change with the fall, dodges that read in fight stance, flight that banks and tumbles when the meter runs out.
- The phone camera follows gently (Settings > Controls > Camera follow).
- Bots circle, strafe and (on Shogun) slide like you.
- Big hits squash the body for a moment and throw a puff of the attacker's element; knockdowns leave a drag mark.
- See yourself through walls: a soft dithered hole opens in any wall, roof or tree between the camera and you.
- Strips: `docs/look/moves/`.

### Effects (Phase D, Steps 56-64)
- Particles fade softly into the ground; flipbook smoke and flame; water and ice in the new light; earth dust takes the
  ground's colour; air you can see as ripples and grass waves; fire lights that never pop; ground marks that fit the slope.
- Water orbs catch the sun as round soft glints.
- Audit of all 40 moves: `docs/look/EFFECTS.md`. Release pictures: `docs/look/effects-rc/`.

### Maps (Phases E-G, Steps 65-84)
- The Four Bastions: new ground, grass fields, trees, bushes and rocks, roads with stone lanterns, weathered walls and
  gates, roofs, yards, plaza lanterns, chimney smoke, hazed mountain ridges, birds. `docs/look/bastions-final/`.
- More kinds of tree: gold ginkgos among the maples, tall cedars among the pines, bamboo clumps round the field;
  ferns round tree feet; crowns choose needles or broad leaves per tree.
- Drifting cloud shadows on the ground (Medium / High, on maps that ask for them).
- The Ruined Plain and the Hollow Citadel share the new ground and plants.
- The match setup's Map row shows a picture of each map; a loading card while a new map builds; `?map=<id>` links.

### New map: Kagami Caldera (Phase H, Steps 85-96)
- A crater lake with four causeways to the Mirror Shrine and its giant cedar; Ashmark's steaming basalt, Stoneward's
  Thousand Steps, Galehorn's Sky Arch, Tidecrest and the Spillway Falls; a sea of clouds past the rim. Conquest.
- Each side of the caldera has its own trees: red and scorched maples (some bare) by Ashmark, gold by Stoneward,
  pale maples and blue-green pines by Galehorn, green by Tidecrest.
- Pictures: `docs/look/phaseH/`, `docs/look/lowpass/`, `docs/maps/caldera/`, release set `docs/look/release/`.

### Under the hood
- Switching maps no longer leaks GPU memory (Step 97).
- Nothing compiles a shader in the middle of a match: every new look is built at load and every tier change is a value.

## Release pictures
- Every map on Low / Medium / High, desktop and phone: `docs/look/rc/`; maps against the old look:
  `docs/look/release/maps-vs-baseline-medium-desktop.jpg`.
- Captains close up with worn edges and element marks: `docs/look/release/captains-close-marks.jpg`.
- Movement strips: `docs/look/moves/`; a 100-a-side battle on a phone: `docs/look/release/battle-100-*`.
- The game still runs offline after one visit (`tools/shots/offline.cjs`).

## How to try each
- Lock-on: start a match, walk up to a foe, press Tab (or just fight on a phone). Backpedal with the stick pulled back.
- Slide: sprint (Shift or push the stick all the way), then dodge. Vault: run at a low ruin wall on the Ruined Plain.
- Mist: match setup, Weather row. Kagami Caldera: match setup, Map row (or `?map=kagami-caldera`).

## Known limits
- Mantle up ledges (Step 43) is not in the game: there is no climbable ledge geometry yet.
- No new strafe / shove / cheer clips for the crowd; the far trees are thinned cards, not baked impostors; no tree
  levels of detail (67.3).
- The caldera's north rim has no wind of its own (the world has one wind).
- The Hollow Citadel's own art (Step 80) is left to the Fortress Siege work; it shares the new ground, plants and sky.
- Up close (4 m) a crowd soldier's baked colours look patchy; in play the hand-over from a full captain is past 34 m.
- Load times grew 9-13% per map (software WebGL; within the plan's 20% limit). A 100-a-side battle ran with no errors.
- Numbers are measured with software WebGL in a cloud machine: they compare builds, not phones.

## What to test on a real phone
- One match on Medium: is it smooth, does the light look better? (Step 18)
- 50-a-side Conquest: can you always find yourself and tell the teams apart? (Step 31)
- Fight a captain up close: does the lock-on help? Try a vault and a slide. (Step 55)
- Use each element's Art and signature move: do they look good and stay smooth? (Step 64)
- One match on each map: do the trees, grass and cities look better? (Step 82)
- Kagami Caldera: run to the Mirror Shrine across a causeway. (Step 96)
- A 100-a-side match on Medium: is it smooth? (Step 98)
