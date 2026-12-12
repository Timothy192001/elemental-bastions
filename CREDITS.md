# Credits

Every outside asset in the game, where it came from and its licence. The machine-readable record is
`tools/assets/sources.json` (one entry per asset, with the exact files it covers); `src/game/credits.test.ts` fails if a
file under `public/models`, `public/textures` or `public/fx` has no entry there. The in-game Credits screen (menu,
top right) reads `public/credits.json`, built from it by `node tools/assets/build-credits.mjs`.
Licence notes kept next to the files: `public/textures/LICENSE.txt`, `public/models/rigged/UAL-License.txt`.

Allowed: CC0, and CC BY with a credit line here and on the Credits screen. Never NC, ND, "no licence stated", game
rips, or Mixamo files redistributed as standalone animations. Code licences: `THIRD_PARTY_LICENSES.md`.

## CC0 (public domain, no credit needed; listed anyway)

| Asset | Author | Source | Fetched | Used for |
|---|---|---|---|---|
| Sparse Grass (texture) | Amal Kumar | [Poly Haven](https://polyhaven.com/a/sparse_grass) | 2026-12-06 | Ground |
| Forest Ground 04 (texture) | Rob Tuytel, Rico Cilliers | [Poly Haven](https://polyhaven.com/a/forest_ground_04) | 2026-12-06 | Ground dirt |
| Rock Face (texture) | Greg Zaal, Dario Barresi | [Poly Haven](https://polyhaven.com/a/rock_face) | 2026-12-06 | Slopes, Earth effects, rocks |
| Japanese Stone Wall (texture) | Rico Cilliers, Charlotte Baglioni, Dario Barresi | [Poly Haven](https://polyhaven.com/a/japanese_stone_wall) | 2026-12-06 | City, ruin, fortress and backdrop walls |
| Rock 07, Rock 09 (models) | Jenelle van Heerden | [Poly Haven](https://polyhaven.com/a/rock_07) | 2026-12-06 | Boulders and field stones |
| Universal Animation Library 1 + 2 (Standard) | Quaternius | [itch.io](https://quaternius.itch.io/universal-animation-library-2) | 2026-12-05 | The captains' 65-bone skeleton and clips (`captain_anims.glb` also holds 35 Kata_* clips made for this game) |
| Universal Base Characters (Standard) | Quaternius | [itch.io](https://quaternius.itch.io/universal-base-characters) | 2026-12-06 | Captain face, eyes, brows and hair |
| Cliff Side (texture) | James Ray Cock, Jenelle van Heerden, Dario Barresi | [Poly Haven](https://polyhaven.com/a/cliff_side) | 2026-12-11 | Ready for valley cliffs; not used in the game yet |
| Wooden Lantern 01 (model) | James Ray Cock | [Poly Haven](https://polyhaven.com/a/wooden_lantern_01) | 2026-12-11 | Ready for lantern clutter; not used in the game yet |
| Castle Wall Slates (texture) | Rob Tuytel | [Poly Haven](https://polyhaven.com/a/castle_wall_slates) | 2026-12-11 | Far capital stone (Stage 2) |
| Grey Roof Tiles (texture) | Rob Tuytel | [Poly Haven](https://polyhaven.com/a/grey_roof_tiles) | 2026-12-11 | Far capital roofs (Stage 2) |
| Plastered Wall 03 (texture) | Rob Tuytel | [Poly Haven](https://polyhaven.com/a/plastered_wall_03) | 2026-12-11 | Far capital plaster (Stage 2) |
| Rock Boulder Cracked (texture) | Dario Barresi, Dimitrios Savva | [Poly Haven](https://polyhaven.com/a/rock_boulder_cracked) | 2026-12-11 | Mountain rock (Stage 4) |
| Universal Animation Library 2 (Standard): LayToIdle clip | Quaternius | [itch.io](https://quaternius.itch.io/universal-animation-library-2) | 2026-12-12 | The get-up after a knockdown, `models/rigged/captain_extra.glb` (Stage 7) |
| Smoke Particles (sprites) | Kenney | [kenney.nl](https://kenney.nl/assets/smoke-particles) | 2026-12-12 | Smoke frames of the particle flipbook, `fx/flipbook.webp` (Stage 8) |
| Particle Pack (sprites) | Kenney | [kenney.nl](https://kenney.nl/assets/particle-pack) | 2026-12-12 | Flame frames and smoke break-up of the same flipbook (Stage 8) |

## Needs credit (CC BY)

None yet.

## AI-assisted

Dedicated to CC0 by their publisher, made with AI help (3D Assets lists the model "Claude Fable 5.1"). Whether
AI-made art can carry copyright at all is a legal grey area; CC0 gives up whatever rights exist.

| Asset | Author | Source | Fetched | Used for |
|---|---|---|---|---|
| Keep Stone Base, Keep Tier 1, 2, 3, Keep Top Tier (models, pack "Feudal Japan Castle Town") | 3dassets | [3D Assets](https://3dassets.dev/assets/feudal-japan-castle-town-keep-tier-1-c73731cf) | 2026-12-11 | Stacked into the far capital's castle keep, `models/japan/castle_keep.glb` (Stage 3) |
| Corner Turret (Sumi-yagura) (model, same pack) | 3dassets | [3D Assets](https://3dassets.dev/assets/feudal-japan-castle-town-corner-turret-02dc2796) | 2026-12-11 | The keep's four corner turrets, `models/japan/castle_turret.glb` (Stage 3) |

## Made for this game, source to confirm

| Asset | Note |
|---|---|
| Samurai captain sculpts (`models/*_Male_01_samurai.glb`, the bodies inside `models/rigged/*.glb`) | In the first commit (Dec 5 2026) with no source or licence recorded. **Tim: please confirm where these came from.** |

## Code licences

See `THIRD_PARTY_LICENSES.md`.
