# City heraldry editor (OV-21)

The player designs their city's banners, tower flags and shields: dyes, how the field is divided, one of sixteen original
emblems (four a faction, open to all), frame, trim, cut of the cloth and weathering. It shows at once on everything that
wears it, and is kept on the device. Import from `index.ts`.

| File | What |
| --- | --- |
| `heraldry.ts` | Pure: `HeraldryDesign`, dyes, faction presets, `defaultHeraldry(faction, seed)`, `districtHeraldry`, legibility check, `normalizeHeraldry`, share codes (`EBH1-`) |
| `shapes.ts` | Pure: cuts, shield outlines, divisions, emblems and frames as polygons |
| `paint.ts` | Pure: `HeraldryPainter` paints colour + alpha, normal and roughness / metalness pictures (no canvas) |
| `paint-worker.ts`, `paint-pool.ts` | The painting off the page's thread; one worker for all editors |
| `textures.ts` | `generateBannerTexture(design, { kind, quality })`: textures painted at once, for a single use |
| `editor.ts` | `HeraldryEditor`: a city's design with undo, save, live materials, `createDistrict(n)` |
| `skin.ts` | The materials: waving cloth (and its shadow), painted shield, oak, hammered metal |
| `props.ts` | `createHeraldryProps`: instanced banners, flags and shields; `applyHeraldry` for other modules' cloth |
| `preview.ts`, `ui.ts`, `styles.ts` | `createHeraldryUI`: the screen (prefix `ebhe-`, z-index 40) |
| `lab/` | Dev page: `npm run dev`, then `/src/bases/city-expansion/heraldry-editor/lab/?faction=tide&seed=3` |

## Good to know

- **Cost.** Each kind is three draw calls however many there are; 0.9-3.2k triangles a piece. At `medium` one look takes about
  10 MB of texture memory with mipmaps, at `low` about 5 MB, and every `createDistrict` is another look: use `low` on phones and
  two or three districts, not one a street.
- **Painting** takes 0.05-0.2 s a picture on a desktop, in the worker. Without workers `update` paints one picture a call.
- `editor.update(dt, wind)` once a frame moves the cloth. While the screen is open the game may stand still: the screen
  drives its own preview (a second small WebGL context, given back on close).
- **Storage**: `localStorage['elemental-bases-heraldry-v1']`, one design per `city` name.
- `applyHeraldry(root, editor)` dresses meshes marked `userData.heraldry = 'banner' | 'flag' | 'shield'` whose uvs run 0..1.

Tests: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/heraldry-editor/heraldry-editor.test.ts`

![Districts of one Tide city, and the editor on a phone](preview.jpg)
