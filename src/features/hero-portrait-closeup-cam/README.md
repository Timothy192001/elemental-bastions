# Inspect Hero

A look at the hero up close: **Inspect Hero** at the bottom of the walkable city, and in the Wardrobe among the city's
Stations. Face, Hands (press again for the other hand) or Full Body; a drag turns, a pinch or the wheel zooms, and a soft
studio light lies on the hero's edges. `src/features/registry.ts` finds the plugin by its folder; nothing outside this folder
was changed.

Keys: 1 2 3 for the shots, arrows turn, + and - zoom, Escape closes. The hero stands still meanwhile and turns the head
toward the camera. With Reduce Motion the camera cuts instead of gliding.

## Files

| File | What it does |
| --- | --- |
| `register.ts` | The plugin: finds the hero, puts the button on the page, opens and closes |
| `rules.ts` | Pure: the shots, every number, the camera's orbit and how it eases, where the button finds room |
| `session.ts` | One look: the camera and the light, from the first frame to the way back |
| `page.ts`, `styles.ts` | The button, the bar, fingers and keys, the CSS (`ebic-`) |
| `lab/check.cjs` | The real thing in the running game |

A new shot is a line in `SHOTS`, and its place on the body in `session.ts` `aim`.

## How it works

- **The camera is borrowed for the length of a draw.** Neither the city nor the Wardrobe hands out its camera, so the scene's
  `onBeforeRender` moves it and `onAfterRender` puts it back. The game never sees it moved, and nothing has to be put right
  when this closes.
- **The hero** is met where they are posed: `BaseHero`'s and `BaseWalker`'s methods are wrapped while the plugin is on.
- **Walls.** In the city the camera comes nearer when a wall is behind it, and the lens opens by as much: the picture stays
  the same size.
- **The light** is two of the fighter's own shader values (rim and the light from the camera's side). No light is added and
  no shader is compiled.
- **The page.** While it is open the page's other controls are hidden, not moved. The button looks for a free place four
  times a second and goes away while there is none.

## Limits

- Only in the outpost, the Giant City and the Wardrobe. The main menu's character designer has a camera of its own.
- Expressions are the hero's own (blinks, a turned head): there is no hook to choose one.
- Townsfolk and props are not kept out of the way, only walls.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-portrait-closeup-cam/hero-portrait-closeup-cam.test.ts
```

```bash
PLACE=wardrobe SIZE=up node src/features/hero-portrait-closeup-cam/lab/check.cjs
```

The second needs `npm run dev`, freshly started; its settings are at the top of the file.
