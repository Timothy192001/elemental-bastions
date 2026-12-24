# Banners, flags and crests (OV-63)

The player designs one banner for their city, and it hangs from the walls, the towers and the gatehouse and flies from the
ramparts. Pictures are painted in code; the 16 symbols (four a faction) are drawn for this game. Import from `index.ts`.

![Every faction's banners, on the walls and in the picker](preview.jpg)

## Wiring

```ts
import { createBannerPicker, createCityBanners, loadBanner } from '../../city-expansion/banner-crest-plus/index.ts'

// after buildCityPerimeter(...) has made `walls`
const banners = createCityBanners({ perimeter: walls, ...loadBanner(faction), quality, shadows })
scene.add(banners.group)
const picker = createBannerPicker({ banners, faction })

banners.update(dt, wind)            // every frame, also while the picker is open: 0 still, 1 a breeze, 2 a storm
picker.open()                       // from a button or a walk-up prompt; hold the walker while picker.isOpen
picker.dispose(); banners.dispose() // on leaving the city
```

- The city is the preview: what is chosen shows on the walls over the next three updates. Cancel or Escape puts it back.
- Tower and yard banners hang over the plain ones that `walls-gates-towers` builds into the stone. Taken down in the
  picker, they show the plain one again.
- `flagFeet(spots, hanging)` gives the flag poles as circles, for whoever can walk the ramparts.
- Places of your own instead of a perimeter: pass `spots: BannerSpot[]`.

## The texture helper

```ts
const t = generateBannerTexture(generateCrest('tide', 7), { cloth: 'drape', pixelsPerMetre: 96 })
new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, alphaTest: 0.5 }) // any plane, usual uvs
t.repaint(other); t.dispose()
```

`paintBanner(design, cloth, pixelsPerMetre)` gives the same picture as plain bytes, without Three or a page.

## Files

| File | What |
| --- | --- |
| `symbols.ts` | Pure: symbols and small signs as outlines, `symbolSvg` for buttons |
| `crestGenerator.ts` | Pure: `CrestDesign`, `generateCrest(faction, seed)` (always readable on its cloth), dyes, share codes (`EBBC1-`) |
| `cloths.ts` | Pure: the three cloths (wall `drape`, tower `long`, `flag`) and the cuts |
| `paintBanner.ts` | Pure: paints a design: color and raised needlework |
| `bannerTexture.ts` | `generateBannerTexture` |
| `bannerClothAnim.ts` | The wind: `swayAt` and the same sum in the shader; the materials |
| `bannerSpots.ts` | Pure: where banners hang on any perimeter, what is taken down, the picker's plan |
| `cityBanners.ts` | `createCityBanners` |
| `bannerStore.ts` | `localStorage['elemental-bases-banner-crest-v1']`, one banner per `city` name |
| `bannerPicker.ts`, `bannerPickerStyles.ts` | The panel (prefix `ebbc-`, z-index 40) |

## Good to know

- **Cost.** A starter city: 74 banners and flags in 6 draw calls, shadows apart; 60k triangles at `medium`, 41k at `low`.
  Use `low` on phones. It adds no lights. Frame rate on a real phone has not been measured.
- Hanging cloth never moves back into the wall, and the wind's clock goes round every 120 s without a jump.
- New dyes, symbols and choices go at the **end** of their lists: codes hold places in them.
- **OV-21** (`heraldry-editor`) also makes banners, from other symbols and with its own save. The two do not touch, but a
  city should wire one of them, or there are two editors and two sets of cloth.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/banner-crest-plus/banner-crest-plus.test.ts
```

It is not in `npm test` yet (`package.json` is shared). To look: `npm run dev`, then
`/src/bases/city-expansion/banner-crest-plus/lab/?faction=tide&quality=low` (`window.lab`).
