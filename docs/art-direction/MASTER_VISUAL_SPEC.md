# Elemental Bastions • Art direction

**Read the fighter first, the route second, the city third.** At six-inch scale, the player must see the lead hand against the ground, the open gate through the crowd and one unmistakable crown above the wall. Use raking light, broad planes of color and real material wear. Review at native phone size before zooming in.

Use [the look bible](../look/LOOK.md) for the world and [the phone sheet](../elements/phone.jpg) for combat density. Use [the tokens](../../src/art/faction-tokens.ts) for new work. They describe targets for builders. Importing them changes no scene or layout.

## Start a build

From a sibling module in `src/art/`, use the faction ID from the save. Keep the mapping in `src/bases/core/types.ts` (`FACTION_TO_ELEMENT`) at the gameplay boundary.

```ts
import { FACTION_TOKENS, PHONE_HUD, type FactionId } from './faction-tokens.ts'

export function artFor(id: FactionId, time: 'day' | 'night') {
  const faction = FACTION_TOKENS[id]
  const { albedo, ...pbr } = faction.materials.primaryStone
  return { stone: { color: albedo, ...pbr }, look: faction[time], hud: faction.hud, phone: PHONE_HUD }
}
```

**Terminology.** Use Flame, Tide, Stone and Gale. Call people heroes, fighters or captains and their moves elemental arts. Exclude all three franchise terms enforced by `faction-tokens.test.ts` from copy, identifiers, comments and filenames. Use original art and check [asset provenance](../LICENSES.md) before introducing any model.

## Four cities, four silhouettes

Read the first five swatches left to right as `materials.primaryStone.albedo`, `trim.albedo`, `metal.albedo`, `ground.albedo` and `glow.emissive`. Apply `details.banner` to cloth and `details.weathering` through a local mask.

| ID | Stone | Trim | Metal | Ground | Emission | Banner | Weathering |
|---|---|---|---|---|---|---|---|
| flame | #343135 | #8c0c17 | #3b3a3d | #4b4542 | #ff3a08 | #8c0c17 | #2a2526 |
| tide | #b3c3cd | #66747f | #5a6672 | #8d9ba5 | #1f7dff | #1b4a7c | #edf3f8 |
| stone | #857d70 | #a9714b | #9c7448 | #8f887a | #ff8a34 | #2f6e2b | #59632c |
| gale | #fbf4e8 | #d39c6c | #e6bd72 | #ece4d6 | #ffdca0 | #2a9093 | #86805a |

- **Flame — pressure and heat.** Crown the forge with a broken fork of basalt stacks. Frame a pointed gate with octagonal towers. Let crimson silk hang in broad strips between black iron grates. Cut a few ember seams through the dark mass, brightest at the hearth. Soot rises above vents. Ash falls as cinders climb.
- **Tide — cold stillness over moving water.** Fan unequal ice blades above one bell-roofed citadel. Keep a gap of sky between tips. Echo the low basket arch in the canal bridges. Wet slate takes a narrow glint, frost softens its upper edges and sapphire cloth anchors the pale masonry. Keep mist below the parapet and aurora behind the crown.
- **Stone — weight and shelter.** Stack broad planted terraces under one immense corbel arch. Preserve the hole through it. Use square towers, block merlons, ochre sandstone lintels and terracotta hip roofs over chiseled granite. Collect moss in damp joints. Catch the low sun on bronze bosses and drifting dust.
- **Gale — height and air.** Lift an open, cone-roofed pavilion above a thin sky bridge. Leave daylight between pale limestone piers. Repeat round arches and cedar beams below. Gild the edges of teal wind banners with brass thread. Let vanes, seeds and pennants agree on wind direction. Keep cloud below the bridge.

**Palette sources.** Under `src/bases/city-factions/`, follow `flame/theme.ts` (`FLAME_THEME`), `tide/config.ts` (`TIDE_PALETTE`), `stone/theme.ts` (`STONE`) and `gale/theme.ts` (`GALE_PALETTES.gale`). Under `src/bases/city-details/`, use `theme-kits/presets.ts` for Flame pavers and Gale growth, and `walls-gates-towers/themes.ts` (`FORTRESS_THEMES`) for Stone cloth. Preserve the geometry of a captured city. Change its flags and inlays to show ownership.

### Material pass

1. At 10 m, separate stone, timber, cloth and metal by highlight width. Use token scalars directly on untextured standard materials. Existing kits paint occlusion, roughness and metalness into RGB channels. Preserve their map multipliers to avoid applying the finish twice. Decode albedo and emission from sRGB once. Treat normal and packed maps as data.
2. These flat-surface values approximate the painted kits. Tide slate at 0.32 roughness catches a wet highlight above the canal. Keep the canal's own 0.07 water finish. Flame iron at 0.90 metalness allows for oxide. Keep Stone's kiln at 1.6 emission and Gale's brass at 0.85 metalness. Gale lamp cloth uses only 0.65 emission to preserve fold detail on pale walls.
3. Light bevels, darken contact seams, break up repeats at road junctions. Reuse `surfaceTextures` in `src/art/surface-textures.ts` for ashlar, flagstone, timber and forged surfaces. Leave the central approach quiet enough to see footfalls.
4. Mask emission to active seams, crystal cores, kilns and lamp panes. Keep ordinary cloth, walls and floors dark in the emission pass. At the smithy, align sparks to the hammer blow using `city-expansion/forge-detail/` under `src/bases/`. Preserve the approach to the anvil and the gear silhouettes.

## Build the skyline

Start from `src/bases/city-expansion/fortification-tiers/specs.ts`. Keep `FORT_STYLES` for the shape family and `FORT_DIMS` for every playable walk, footprint, gate and tower. Tier 1 shows timber, 2 masonry, 3 galleries and banners, 4 a double wall, 5 a monumental gate. Keep the route and collision surfaces fixed at each tier.

For new visual geometry use `proportions`. Let **H** be grade to wall walk, excluding merlons. Size the landmark to its highest solid point. Exclude smoke, flags and FX. Treat secondary and prop heights as ceilings.

| Faction | Wall H / thickness | Tower platform height / full width | Roof rise / half span | Window H/W | Door H/W | Merlon / gap | Landmark / H | Secondary / H | Prop / H |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Flame | 2.5 | 2.1 | 1.2 | 3 | 2.2 | 1.5 | 3.4 | 1.65 | 0.24 |
| Tide | 2.4 | 1.9 | 0.8 | 2.4 | 1.9 | 1.2 | 3.2 | 1.55 | 0.22 |
| Stone | 2.25 | 1.65 | 0.45 | 1.5 | 1.7 | 2 | 2.8 | 1.4 | 0.25 |
| Gale | 2.65 | 2.35 | 0.65 | 2 | 2.1 | 0.9 | 3.6 | 1.7 | 0.2 |

These art ratios extend the tier references to give each skyline a different weight. For Stone at tier 2, H = 5.4 m gives a 2.4 m wall thickness, a 15.12 m arch, secondary roofs up to 7.56 m and props up to 1.35 m. For a 3 m battlement repeat, a 2:1 split gives 2 m of stone and 1 m of air.

Check a flat black silhouette from the spawn and gate approach. Hide small trim and particles. The crown must identify the faction with no color. Preserve a visible gap between the crown and its nearest rival roof. In `src/art/key-art.ts`, keep the defining shape inside the central 304 units that survive the portrait crop.

## Lighting and air

| Use | Source | Direction and balance |
|---|---|---|
| Portrait or outfit review | `look.lighting.key`, `fill`, `rim` | In camera space, +Z faces the viewer. Key upper left, fill low right, rim behind the far shoulder. Intensities 2 / 0.7 / 0.9 by day, 60% at night. |
| City or combat | `look.lighting.sun`, `hemisphere`, `envIntensity` | Sun provides the key, sky and ground provide fill. Use the existing fighter rim for separation. Keep the portrait lights out of this pass. |
| Output | `look.lighting.exposure` | Use ACES once in the output pass. Preserve `TONE.pick`, `eyeTarget` and `easeExposure` in `src/game/exposure.ts`. Let eyes adapt on entry. |

- Direction vectors point from the subject **toward** the source. Place the light at target + direction × distance. Only the world sun casts a shadow. Preserve texel snapping in `src/game/sun-shadow.ts` and contact blobs on Low. Check moving feet and arch shadows for crawl.
- **Day** follows `FACTION_SKIES` in `src/game/faction-sky.ts`, including Flame dusk and Tide twilight. The faction battlefield preset keeps city approaches continuous across the gate. Use it in preference to the standalone `STONE_ATMOSPHERE` preview. **Night** follows `SKIES.night` in `src/game/sky.ts` for equal visibility. The moon reuses the sun slot. Preserve its neutral light, hemisphere intensity 4 and exposure 1.5 so shaded faces stay legible. The portrait rim colors come from `FACTION_THEMES` in `src/bases/city-details/lighting-atmosphere/presets.ts`.
- Read `sky.zenith`, `horizon` and `ground` as display RGB rounded to bytes. Ground includes `bounceColor` at 80% of the hemisphere swatch before arena tint. Keep the sun disk aligned with the light. Follow `applyTimeOfDay` in `src/game/game.ts` and `setSky` in `src/game/sky-dome.ts` for cloud layers and reflections.
- Apply `fog.color`, `near` and `far` in metres before map scaling. Keep the first 40 m clear by day. At night use 8–70 m. Retain valley mist via `ATMOSPHERE` in `src/game/atmosphere.ts`. Leave weather overrides to `weatherLook` and wetness to `WET` in `src/game/weather.ts`. If the city atmosphere owns exponential fog, retain its density preset. Choose one fog system before compiling materials.

## V68 Athlete

Keep the hooded robe, athletic shoulders, tapered waist, limb lengths, hands and stance of the shipped V68. Check `public/models/forge/README.txt` and `src/bases/hero/starter.ts` (`STARTER_OUTFITS`). The starter reads as a mobile fighter in cloth. Keep plate and bulky shoulder guards off. Use the saved fabric, metal, sash, mantle and crest choices from `src/bases/city-expansion/hero-outfit-wardrobe/outfitCatalog.ts`.

- Preserve the bind pose, bone names, axes, skin weights and single armature in [the V68 guide](../v68-drop-in.md). Feet on floor, +Y up, 30 fps actions. Keep the motion library compatible.
- Preserve facial identity, skin texture, normal relief and a small sky reflection in each eye. Keep warmth in shade and the hood shadow above readable eyes. Follow `sculptHero` in `src/game/hero-face.ts` and `finishSkin`, `finishEyes`, `lightFace` in `src/game/hero-skin.ts`. Let brows and lids carry effort and impact.
- Broad matte folds carry the pose. Put sheen on worn edges and hardware. Use `src/game/cloth-swing.ts` and `cloth-bones.ts` for bounded follow-through. Scrub sprint, low guard, high kick and landing from both sides. Reject thigh breakthrough, a floating hem or a sash hiding the striking hand.

## Phone layout contract

Use `PHONE_HUD.layouts.landscape` and `.portrait`. All coordinates are CSS px from the viewport's top left. A zone includes its full hit area. Divide it into equal cells with an **8 px gap**. Keep at least **44 × 44 px** per target, including icon-only controls. Reserve 8 px between zones. Hide and disable inactive controls on state changes.

| Zone | 844 × 390 • x, y, w, h | Grid | 390 × 844 • x, y, w, h | Grid |
|---|---|---|---|---|
| status | 48, 10, 376, 44 | 1 × 1 | 13, 48, 152, 44 | 1 × 1 |
| utilities | 466, 10, 330, 148 | 4 × 1 | 173, 48, 204, 148 | 4 × 1 |
| factions | 48, 62, 104, 200 | 1 × 4 | 13, 316, 364, 44 | 4 × 1 |
| baseMenu | 48, 270, 376, 96 | 3 × 2 | 13, 368, 364, 96 | 3 × 2 |
| movement | 160, 118, 144, 144 | 1 × 1 | 13, 664, 136, 136 | 1 × 1 |
| actions | 466, 174, 330, 192 | 4 × 3 | 173, 488, 204, 320 | 3 × 4 |

- **Safe frame.** Take the larger of each `PHONE_HUD.safeArea` value and its `insetFloor` once. In top/right/bottom/left order the floors are 10/48/24/48 and 48/13/36/13. For example, use `max(48px, env(safe-area-inset-left))` on landscape left. Recompute from the safe edges on rotation. If space contracts, consume spare margins and cell width first. Move overflow commands into a scrollable sheet before shrinking targets.
- **Gale / Your Base fix.** In the short-height rule of `src/hub/hub.ts`, replace the absolute `.ebhub-els` bottom offset of 54 px. The wrapping `.ebhub-foot` gains buttons from `src/bases/integration/stage2/in-game.ts`, `city-details/in-game.ts` and `stage5/stage5.ts`. Reserve separate grid areas for the radio group and the six footer commands. Place `[data-do="base"]` first in the 3 × 2 grid. At 844 × 390 Gale occupies y = 218–262 and Your Base starts at 270. At 390 × 844 the faction row ends at 360 and the menu starts at 368. Reset absolute positioning and margins. Override the 4 px portrait gap in `src/art/artwork.css`. Keep each radio's portrait inside its hit box.
- **In play.** Keep vitals upper left, utility buttons upper right in one 44 px row with the radar in the remaining space, movement left and attacks lower right. Route camera drags around active hit boxes. Check `#hud`, `#touch`, `#stick`, `#lookpad` and `#pad` in `index.html`, `src/style.css` and the injected rules in `src/game/phone-hud.ts`. In the hub, reserve the right side for mode and play controls.
- **Finish.** Use opaque `hud.panel` and `hud.text` from `--ink` and `--parchment`. Use solid `--gold` for the border so it holds against both snow and ash. `hud.accent` follows `FACTION_COLORS[id].accent` as the hub does. Keep `FACTION_INFO` picker swatches and the artwork's crest hues in their existing roles. Pair every color signal with a shape or label. Reuse `crestSvg`, `stampSvg`, `abilitySvg` and `portraitSvg` in `src/art/`. Match the upper-left highlight and bronze bevel in `buildings.ts` and `svg.ts`.

## Phone budgets and PR gate

Measure each system separately. The following numbers describe different scopes.

| Scope | Review limit or reference |
|---|---|
| District composer | `src/bases/city-details/district-composer/budget.ts` • `CITY_LIMITS` Low 45 calls / 45k triangles, Medium 50 / 95k. Check `measureCityBudget`. |
| Standalone city skins | Gale about 30 calls, Tide about 60 before shadows per kit READMEs. Share seeded 256 px phone maps where supported. Reserve 512 px variants for fuller detail. |
| Air and forge | City lighting kit ≤14 calls and 60k triangles. Low uses two fire lights and 90 motes. Faction weather ≤3 calls, `WEATHER_BUDGET.low` 260 particles. Forge `FX_MOST.low` 170. |
| Hero export | Aim for 60k triangles and ≤25 MB per V68 guide. |
| Frame cost | Follow `CLAUDE.md` and `src/game/perf.ts`. Touch Auto tops out at Medium. Warm programs before play. Keep light count fixed, vary uniforms and pool effects. Require zero new programs across Auto tier switches. |

### Before merging

- [ ] Compare the same seed, camera and tier across four factions, day and night. Include gate, skyline, forge and moving combat shots. Verify the silhouettes in grayscale.
- [ ] Check the V68 face under the hood, feet on slopes and cloth through deep poses. Confirm starter gear and saved colors survive.
- [ ] Capture 844 × 390 and 390 × 844 with all six footer commands mounted. Inspect client rectangles after fonts load and after rotation. Tap Gale and Your Base independently. Check all edges with nonzero safe insets, then smoke-test 1280 × 800.
- [ ] Verify text contrast ≥4.5:1 on the actual backing. Confirm 44 px targets, clear gaps, focus visibility and uninterrupted stick and camera gestures.
- [ ] Report draw calls, triangles, map sizes and shader counts. Compare against [busy-fight captures](../look/BUSY.md) and test frame pacing on a phone.
- [ ] Run typecheck, build, `node --experimental-strip-types --disable-warning=ExperimentalWarning src/art/faction-tokens.test.ts` and `npm test`. The standalone check covers declared geometry. Verify the mounted UI separately.
