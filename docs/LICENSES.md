# Licences

What Elemental Bastions is made of, who made it and on what terms. Checked on 23 December 2026 against `main` at
`e14ecd1`. This is a record, not legal advice.

**In short:** every package allows commercial use, and none is copyleft. Every asset with a recorded source is CC0 or as
free as that, but for the CMU motion data, which asks to be named. **Four model files have no recorded source** (below);
the store builds leave them out.

## Open questions (settle before selling)

| # | What | Why it matters | To do |
| --- | --- | --- | --- |
| 1 | `public/models/Earth_`, `Fire_`, `Water_`, `Wind_Male_01_samurai.glb` | No CREDITS file, commit or note says who made them. Each is one sculpted, textured mesh named only "Mesh". The game asks for them only when its other characters fail to load. | Tim: where did they come from (a pack, a generator and which plan, an artist)? Write it here with the terms, or delete the files. |
| 2 | `public/models/rigged/{Earth,Fire,Water,Wind}.glb`, `public/models/trial/*.glb`, `tools/rigging/base/Fire.base.glb` | The first of these were built from the sculpts in 1. HANDOFF.md says that only the swords are left of the old sculpt; the game hides them, but the mesh (1,178 triangles without a name) and its textures are still in the files. **These files are in the store builds.** | The same answer settles these. If there is none: build them again without the nameless mesh. |
| 3 | The game itself | The repository is public and has no licence file, so nobody else may use it, but anybody can read it and its history. | Decide: make it private before launch, or add a licence or an "all rights reserved" notice. |
| 4 | `character-forge` and Fogline | Tim's own projects. Their credits are taken from the text files copied with the assets; those repositories were not looked at. | Keep their source lists with the release papers. |

## What must be shown to players

- **three.js** (MIT) and the **meshoptimizer** decoder in it (MIT): the notices must go with every copy.
- **CMU Graphics Lab Motion Capture Database**: the sentence in `public/models/rigged/UAL-License.txt`.

`THIRD-PARTY-NOTICES.txt`, which the store builds write into the game's folder, holds all of it and every credit below.
The game has no credits page that players can open yet; one that shows this file would be better, and is the usual place.

## Packages of the game (`package-lock.json`, all 77)

| Package | Version | Licence | Used for |
| --- | --- | --- | --- |
| `@tweenjs/tween.js` | 23.1.3 | MIT | Build tool |
| `@types/estree` | 1.0.11 | MIT | Types only |
| `@types/node` | 22.20.8 | MIT | Types only |
| `@types/stats.js` | 0.17.4 | MIT | Types only |
| `@types/three` | 0.170.0 | MIT | Types only |
| `@types/webxr` | 0.5.24 | MIT | Types only |
| `@types/ws` | 8.18.2 | MIT | Types only |
| `@webgpu/types` | 0.1.74 | BSD-3-Clause | Types only |
| `esbuild` | 0.25.12 | MIT | Build tool |
| `fdir` | 6.5.0 | MIT | Build tool |
| `fflate` | 0.8.3 | MIT | Build tool |
| `fsevents` | 2.3.3 | MIT | Build tool |
| `meshoptimizer` | 0.18.1 | MIT | Build tool |
| `nanoid` | 3.3.20 | MIT | Build tool |
| `picocolors` | 1.1.1 | ISC | Build tool |
| `picomatch` | 4.0.7 | MIT | Build tool |
| `postcss` | 8.5.34 | MIT | Build tool |
| `rollup` | 4.70.0 | MIT | Build tool |
| `source-map-js` | 1.3.0 | BSD-3-Clause | Build tool |
| `three` | 0.170.0 | MIT | **In the game** (the 3D engine, with its add-ons) |
| `tinyglobby` | 0.2.17 | MIT | Build tool |
| `typescript` | 5.9.3 | Apache-2.0 | Checks the types |
| `undici-types` | 6.21.0 | MIT | Build tool |
| `vite` | 6.4.6 | MIT | Builds the game |
| `ws` | 8.23.4 | MIT | Only on an online duel server (`server/`); not in the game |
| `@esbuild/*` (26 platform builds) | 0.25.12 | MIT | Build tool; only the one for your computer is installed |
| `@rollup/*` (26 platform builds) | 4.70.0 | MIT | Build tool; only the one for your computer is installed |

`three/addons` used by the game: GLTFLoader, meshopt decoder, RoomEnvironment, BufferGeometryUtils, SkeletonUtils, and
the passes EffectComposer, Render, Output, Shader, SMAA, GTAO and UnrealBloom (that is three.js's own class name; no
Unreal Engine code or asset is in it).

## Packages of the app wrapper (`storefront/capacitor/package-lock.json`, all 95)

In the apps: `@capacitor/core`, `ios`, `android`, `splash-screen` (MIT). `ios` and `android` bring native libraries
through Swift packages and Gradle (AndroidX and Apache Cordova: Apache 2.0); list those from the finished build. All the
others only run on your computer.

| Licence | Packages | Which |
| --- | --- | --- |
| MIT | 72 | `@capacitor/android` 8.7.2, `@capacitor/cli` 8.7.2, `@capacitor/core` 8.7.2, `@capacitor/ios` 8.7.2, `@capacitor/splash-screen` 8.0.3, `@ionic/cli-framework-output` 2.2.8, `@ionic/utils-array` 2.1.6, `@ionic/utils-fs` 3.1.7, `@ionic/utils-object` 2.1.6, `@ionic/utils-process` 2.1.12, `@ionic/utils-stream` 3.1.7, `@ionic/utils-subprocess` 3.0.1, `@ionic/utils-terminal` 2.3.5, `@types/fs-extra` 8.1.5, `@types/node` 26.6.12, `@types/slice-ansi` 4.0.0, `@xmldom/xmldom` 0.9.12, `ansi-regex` 5.0.1, `ansi-styles` 4.3.0, `astral-regex` 2.0.0, `balanced-match` 4.0.4, `base64-js` 1.5.1, `bplist-creator` 0.1.0, `bplist-parser` 0.3.1, `bplist-parser` 0.3.2, `brace-expansion` 5.1.6, `buffer-crc32` 0.2.13, `color-convert` 2.0.1, `color-name` 1.1.4, `commander` 12.1.0, `cross-spawn` 7.1.2, `debug` 4.4.3, `define-lazy-prop` 2.0.0, `emoji-regex` 8.0.0, `env-paths` 2.2.1, `fd-slicer` 1.1.0, `fs-extra` 11.4.1, `fs-extra` 9.1.0, `is-docker` 2.2.1, `is-fullwidth-code-point` 3.0.0, `is-wsl` 2.2.0, `jsonfile` 6.2.1, `kleur` 3.0.3, `kleur` 4.1.5, `ms` 2.1.3, `native-run` 2.1.0, `open` 8.4.2, `path-key` 3.1.1, `pend` 1.2.0, `plist` 3.1.1, `prompts` 2.4.2, `readable-stream` 3.6.2, `safe-buffer` 5.2.1, `shebang-command` 2.0.0, `shebang-regex` 3.0.0, `simple-plist` 1.3.1, `sisteransi` 1.0.5, `slice-ansi` 4.0.0, `string-width` 4.2.3, `string_decoder` 1.4.0, `strip-ansi` 6.0.1, `through2` 4.0.2, `tree-kill` 1.2.2, `undici-types` 8.9.0, `universalify` 2.0.1, `untildify` 4.0.0, `util-deprecate` 1.0.2, `wrap-ansi` 7.0.0, `xml2js` 0.6.2, `xmlbuilder` 11.0.1, `xmlbuilder` 15.1.1, `yauzl` 2.10.0 |
| ISC | 9 | `at-least-node` 1.0.0, `inherits` 2.0.4, `ini` 4.1.3, `isexe` 2.0.0, `sax` 1.1.4, `semver` 7.8.6, `signal-exit` 3.0.7, `split2` 4.2.0, `which` 2.0.2 |
| BlueOak-1.0.0 | 8 | `@isaacs/nonrecursive-glob-match` 1.1.10, `glob` 15.0.10, `graceful-fs` 4.2.12, `minimatch` 11.0.22, `package-json-from-dist` 1.0.1, `path-scurry` 4.1.5, `rimraf` 6.1.6, `tar` 8.2.0 |
| Apache-2.0 | 3 | `elementtree` 0.1.7, `typescript` 5.9.3, `xcode` 4.0.0 |
| Unlicense | 2 | `big-integer` 1.6.52, `stream-buffers` 2.2.0 |
| 0BSD | 1 | `tslib` 2.9.1 |

## Tools outside npm (nothing of them ships but what they made)

| Tool | Used by | Terms |
| --- | --- | --- |
| Kokoro-82M (hexgrad), `kokoro_onnx`, `soundfile` | `tools/sfx/make-orders.py`: the 63 spoken orders | Model Apache 2.0, as `public/sfx/CREDITS.txt` says; keep the model's page with the release papers |
| numpy, Pillow, matplotlib | `tools/rigging/`, `tools/sfx/` | BSD, HPND and matplotlib licences |
| Blender, ffmpeg | Fogline's field kit; cutting sound and film | Tools only; the ffmpeg program is not shipped |

## Assets in `public/`

| Files | Source | Terms | Written down in |
| --- | --- | --- | --- |
| `models/forge/fighters`, `gear`, `packs` (28 `.glb`, 143 movements) | Tim's `character-forge`: MakeHuman bodies and skins, Quaternius skeleton, Poly Haven cloth scans; movements written by hand there | CC0 parts, own work | `models/forge/CREDITS.txt` |
| `models/rigged/captain_anims.glb` | Quaternius Universal Animation Library 1 + 2; own poses (`tools/rigging/kata.py`); CMU motion capture for `Kata_FrontKick`, `SpinKick`, `Gust`, `FlyKick`, `WaterWall` | CC0; own; CMU: free for commercial use, name the source, do not sell the raw data by itself | `models/rigged/UAL-License.txt` |
| `models/rigged/bending_anims.glb` | Tim's own movement kits, packed by `tools/rigging/bend_pack.py` | Own work, as that script says | **Not in a CREDITS file: add a line** |
| `models/rigged/{Earth,Fire,Water,Wind}.glb` | `character-forge`, Quaternius Universal Base Characters (face, hair); swords from the old sculpt | CC0, own; **swords: question 2** | `models/rigged/UAL-License.txt` (in part) |
| `models/trial/*.glb` | The captains with MakeHuman / MPFB heads from Fogline | CC0, own; **swords: question 2** | `trial/CREDITS.txt` |
| `models/*_Male_01_samurai.glb` | **Unknown** | **Question 1** | Nowhere |
| `models/nature/rock_07.glb`, `rock_09.glb` | Poly Haven: Jenelle van Heerden | CC0 | `textures/LICENSE.txt` |
| `textures/*` | Poly Haven: sparse_grass, forest_ground_04, rock_face, rock_boulder_dry, japanese_stone_wall, rock_tile_floor, monastery_stone_floor, mud_cracked_dry_03 | CC0 | `textures/LICENSE.txt` |
| `trial/fl_field.glb`, `trial/*.jpg` | Fogline; Poly Haven bark_brown_02, broken_brick_wall, weathered_planks, mud_forest, withered_grass | Own work, CC0 | `trial/CREDITS.txt` |
| `sfx/*.mp3` but `say-*` (217 files) | 31 OpenGameArt pages (Kenney, Kronbits, lentikula, qubodup, StarNinjas and others) | CC0 | `sfx/CREDITS.txt`; which sound is from which pack: `tools/sfx/build-sfx.py` |
| `sfx/say-*.mp3` (63 files) | Generated with Kokoro-82M, stock voices | Apache 2.0 model | `sfx/CREDITS.txt` |
| `loading/*`, `maps/*.jpg` | Filmed and photographed in the game itself | Own work | `loading/CREDITS.txt`; `maps/`: `tools/shots/map-previews.cjs` |
| `icons/*` | A plain gold star | Own work, as far as the repository shows | Nowhere: add a line |
| Fonts | None shipped; the player's own system fonts are named in the CSS | - | - |
| Music and most effects | Synthesized on the device by `src/audio/` and `src/game/score.ts` | Own work | - |

**Checked at the source on 23 December 2026:** all 31 OpenGameArt pages in `sfx/CREDITS.txt` name CC0 as their licence,
and all 15 Poly Haven assets named above are in its library (which is CC0 throughout). Not checked at the source:
Quaternius, MakeHuman, the CMU database and Kokoro (their sites are closed to the machine this was done on). An uploader
can be wrong about having the right to give a sound away; keep the list so that any one sound can be replaced.

## Coming with open pull requests

#52 adds 48 arena textures and three map pictures, and changes `textures/LICENSE.txt` for them: add them here once it is
in. No other open pull request (#13, #37 to #51) adds files to `public/`, and none adds an npm package. #51 loads no
advertising SDK by itself; the Poki, CrazyGames or AdMob SDK of a build comes under that company's own terms.
