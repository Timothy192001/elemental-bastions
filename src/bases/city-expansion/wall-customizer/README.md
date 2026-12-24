# Wall, gate and tower customizer (EB OV-36)

The player chooses how their fortress looks: masonry, battlements, war gate, tower shape, roofs, beacons, crest banners and
rampart cannons. It shows at once in a live 3D picture of the whole base, and on the fortress in the city, and is stored at
once in the active base. Looks only: no hit points, damage or prices. Import from `index.ts`. Not wired into the game.

| Faction | Masonry |
| --- | --- |
| Tide | Frosted slate (snow, icicles), Glacial marble (ice at the foot), Pearl shellstone |
| Stone | Mossy granite, Sandstone bastion (buttresses), Riverbed cobble |
| Flame | Obsidian basalt (upright columns), Forged iron ribs (riveted iron), Kiln brick |
| Gale | Pale limestone, Cedar timber walkways (railed gallery, shingled lean-tos), Chalk fieldstone |

Each faction also has its own roof tiles, beacon lights, four crests, a signature cannon and three ready-made looks.

## Putting it in

```ts
import { WallCustomizer, createFortress, createWallCustomHud } from '../bases/city-expansion/wall-customizer/index.ts'

const customizer = new WallCustomizer({ faction })             // the base slot used last; `slot: 0..2` for a certain one
const layout = starterBaseLayout(faction, seed)
const fortress = createFortress({ layout, style: customizer.style, quality: 'medium' }).follow(customizer)
fortress.root.position.set(baseX, groundY, baseZ)              // the layout's own metres, War Gate at +z
scene.add(fortress.root)
const hud = createWallCustomHud({ customizer, layout })

fortress.update(dt)                                            // each frame
hud.open('towers')                                             // from a walk-up station; hold the game meanwhile
```

`activeWallStyle(faction)` alone gives the stored look. `fortress.setGate(0..1)` opens the gate. `dispose()` on both at the end.

| File | What |
| --- | --- |
| `wallStylePresets.ts` | Pure: every choice, ready-made looks, `normalizeWallStyle` |
| `wallStyleStore.ts` | Slots in localStorage, `WallCustomizer` (choose, undo, `useSlot`) |
| `surfacePainter.ts` | Pure: paints the tiling stone, roof and timber pictures |
| `fortPlan.ts` | Pure: where walls, towers, cannons and banners stand, from a base layout |
| `mason.ts`, `wallParts.ts`, `towerParts.ts` | The shapes |
| `materials.ts` | Shaders: stone with snow / moss / ash, cloth in the wind, beacon lights |
| `towerCustomizer.ts` | `Fortress`: all of it, rebuilt part by part |
| `wallCustomHud.ts`, `wallPreview.ts`, `choiceIcons.ts`, `styles.ts` | The screen (prefix `ebwc-`, z-index 40) |

## Good to know

- **Slots.** The bases save has no base slots yet, so three per faction are kept here, in
  `localStorage['elemental-bases-wall-style-v1']`. When the game gets its own, pass its number as `slot` / to `useSlot`.
- **It draws the walls itself**, on `layout.walls`. Do not draw another wall there (the tiered walls of EB OV-15, say).
- **Solids.** The walls and the towers inside the gate keep to the layout's. The other towers stand clear of the yard; for
  walkers outside, use `planFortress(layout).towers`. The cedar gallery hangs over the yard at walk height.
- **Cost.** About 16-25 draw calls and 70,000-125,000 triangles for the whole base, plus shadows. Beacons cast no real light.
  A new masonry is painted on the page's thread: about 0.15 s at `medium` on a desktop, a quarter of that at `low`; other choices take
  a few milliseconds. Use `low` on phones.
- While the screen is open it has a WebGL context of its own, given back on close.

Look at it: `npm run dev`, then `/src/bases/city-expansion/wall-customizer/lab/?faction=flame&tab=towers&set=1`.

Test (not in `npm test`, since `package.json` was off limits here):
`node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/wall-customizer/wall-customizer.test.ts`

![The four factions, and the screen on a phone](preview.jpg)
