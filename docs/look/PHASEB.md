# Phase B notes: light, sky and the image (look plan Steps 7–18)

Pictures are from fixed builds served with `vite preview` and taken with `tools/shots/look.cjs` (software WebGL:
compare pictures and milliseconds between builds, never with a phone).

## Step 7: sun and shadows
- The sun already rakes low at every time of day (gold 17°, dawn 9°, dusk 5°), so 7.1 needed no change.
- Shadow box 64 m (56 m on a phone) placed 12 m ahead of the view and snapped to whole texels (`sun-shadow.ts`).
  Pictures `step7/`; running strips `strip-before/` and `step7/strip-*`: no crawl.
- Low: blob shadows under every fighter (`blob-shadows.ts`).

## Step 8: sky light and ground bounce
- The lower half of the sky-made light map is now the warm ground bounce colour (`sky.ts` `bounceColor`), so
  shaded armour and skin pick up warm light from below, not grey. Checked in `sky.test.ts` for every sky.
- Pictures `step8-look-<time>` (before) and `step8-s8-<time>` (after), Medium, captain in grass, the Fire city
  inside, captain in shade. The Fire city's inside reads at every time of day in both builds (not near-black).
  The old `captain-shade` spot was inside a wall (black frame); it now stands in the Earth wall's shadow.
- No draw calls added (the light map is rebuilt at match start and on a sky change, as before).

## Step 9: reflections
- 9.1: the sky-made light map is rebuilt whenever the time of day or the weather changes (`applyTimeOfDay` →
  `buildSkyEnvironment`).
- 9.2: per-city light colour by tinting the sky fill / ground bounce near the Fire (warm) and Water (cool)
  cities (`local-light.ts`). Chosen over blending two prefiltered maps: same effect, no second map, no shader change.
- 9.3: close-up `captain-close` (dusk): the lacquer catches the light along its edges; skin and cloth stay matte.

## Step 10: tone curve and exposure
- Compared ACES (today), AgX and Neutral on four spots (`step10-aces`, `step10-agx`, `step10-neutral`).
  AgX flattens the golden field and greys the lava glow; Neutral is more saturated but darker and its glows
  are flatter. **Picked: ACES** (`exposure.ts` `TONE.pick`). The others stay as the hidden setting
  `eb_settings.toneCurve` ('agx' / 'neutral') and the hook `toneCurve(id)`.
- Eye adaptation: inside a city's walls the exposure eases up to 12% over about half a second, back down
  outside, clamped to ±20% of the time of day's exposure (`exposure.ts`, tested for no pumping).

## Step 11: colour grade
- The grade is a table per time of day (`grade.ts` `GRADES`): gold warm highlights with teal-leaning shadows,
  dawn pink-gold and blue, dusk cool with warm highlights. Rain dulls and cools it, mist softens it.
- An optional 16³ lookup table in the same grade pass (`uLutK` 0 = skipped) for per-map grades later (Step 83).

## Step 12: fog and haze
- Lit materials' far haze leans to the sun's colour looking toward the sun and to blue-grey away from it,
  using the sun light three already passes them (no new uniform, no new shader key).
- Nothing within 40 m is fogged: distance fog starts at 45 m or more in every sky and weather (rain used to bring
  dawn's down to 30 m), and the valley mist at 40 m is under 25% (tested in `atmosphere.test.ts`).

## Step 13: sun shafts
- `tools/shots/pass-cost.cjs sunShafts medium` (looking at the sun, an army on the field, the pass on / off in
  turn): about 0.7 ms on Medium (median of 8 pairs; single blocks are noisy). Under the 1 ms bar, so Medium keeps
  the pass; no light cards needed.

## Step 14: glow
- Low (no bloom) draws a soft additive halo round each brazier flame (`bases.ts` `HALO`); it is in the scene on
  every tier with nothing to draw, so dropping to Low compiles nothing.

## Step 16: contact shadows
- Medium / High: a smaller, fainter contact shadow under every fighter, crowd and horde soldier (the same one
  draw as Low's blobs). City walls and houses get baked darker vertex colour at their foot (`city-geo.ts`
  `GROUND_AO`), so no pass is added.

## Step 17: weather
- Rain: cooler grade; fog start floored at 45 m.
- New **Mist** weather (setup row Clear / Rain / Mist / Random; Random gives mist 20% of the time): softer sun,
  more fill, paler sky, the distance closer in, and large soft cards drifting low round the camera (one draw,
  none within 9 m). Play is unchanged.

## Step 18: light phase check (12 Dec)
- `docs/look/phaseB/<map>-<tier>-<view>.jpg` against `docs/look/baseline/` for the Bastions, the Ruined Plain and the
  Hollow Citadel on Low / Medium / High, desktop and phone (all taken on the current branch build; the Caldera was
  born after the baseline, its sheets are in `docs/look/phaseH/`).
- What changed, side by side: the same framing and time of day, a little softer mist round the captain; the big
  white lens glare at the Water gate is gone; the crowd and the captain now sit on contact shadows on Medium / High;
  the dusk-gold grade is kept warm without burning the white Water city. No spot got darker or lost detail; no page
  errors on any sheet.
- Busy fight per tier: see `BUSY.md` (Bastions at Step 64, the other maps at Step 98's run).
