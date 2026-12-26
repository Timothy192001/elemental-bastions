# Graphics and audio settings

A tile in the walkable base's **Menu** drawer, "Graphics & audio". It opens one page where the drawer was: quality (Auto,
Low, Medium, High), Shadows, Reduce motion, and the Master, Effects and Music volumes. No new button on the HUD.
`src/features/registry.ts` finds it; nothing outside this folder was changed. CSS prefix `ebgv-`.

| Value | Kept in |
| --- | --- |
| Quality, Reduce motion, the volumes | `eb_settings`, the game's own: Settings and the sound mixer show the same |
| Shadows | `elemental-bases-settings-v1`, the store of `graphics-settings-menu`, whose drawer (Menu, Stations, Settings) shows the same |

| File | What it does |
| --- | --- |
| `register.ts` | the plugin: the tile, the store, every city as it is built |
| `panel.ts`, `styles.ts` | the page |
| `game-settings.ts` | writes the game's settings through its own panel, which has no other way in |
| `shadows.ts` | the switch on the base's lights: numbers only, no shader is made. In a match `faction-atmosphere` does it |

## Limits

- In the base, quality takes effect the next time one walks in: the city is built once for its quality. The page says so.
- A phone's base is the Low one unless High is picked (then Medium), and Low has no sun shadows: there the switch shows in
  matches only.
- In a match these are in Settings, except Shadows, which is only here and in the Stations drawer.

## Checks

`tests/graphics-audio-settings.vitest.ts` runs in `npm test`. In the built game, on both phone sizes and a computer:

```bash
npm run build && node src/features/graphics-audio-settings/lab/check.cjs   # OUT=<folder> for pictures, ONLY=844x390
```
