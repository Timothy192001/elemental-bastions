# Settings drawer

Graphics, sound and controls in a drawer that slides in from the right, for the walkable base and the pause menu. CSS
prefix `ebgq-`, z-index 40.

![preview](preview.jpg)

| File | What |
| --- | --- |
| `settingsStore.ts` | the values: checked, kept in localStorage (`elemental-bases-settings-v1`), told to listeners; `gameLink` joins them to the game's own settings (no page needed) |
| `settingsDrawerUi.ts` | the drawer: three tabs, touch, mouse, keyboard and the game's controller menu |
| `controlsGuide.ts` | the controls reference: base / match, desktop / mobile |
| `styles.ts` | its CSS |
| `index.ts` | exports everything, and the page's one store (`baseSettings`) and drawer (`settingsDrawer`) |
| `game-wiring.patch` | the edits that put it into the game |
| `lab/` | a page to try it on, and its check |

## Use

```ts
import { baseSettings, settingsDrawer } from '../../city-expansion/graphics-settings-menu/index.ts'

settingsDrawer.open({ place: 'match', accent: '#e2b84a', onClose, onMore })
const stop = baseSettings.onChange((now, changed) => {
  if (changed.includes('shadows')) renderer.shadowMap.enabled = now.shadows
})
```

While `settingsDrawer.isOpen` the host holds still and leaves the keys alone. A window key listener of the host's that
captures has to look at `isOpen` itself, as it may run first.

## Not in the game yet

This step was to change no existing file. The hookup is ready:

```bash
git apply src/bases/city-expansion/graphics-settings-menu/game-wiring.patch
```

It adds a ⚙ to the walkable city's top bar and opens the drawer from the pause menu's Settings, where "All settings"
leads on to the full panel (moves, battle chatter, camera distance and the rest). The main menu's gear keeps the full panel.

- **One truth.** The game already keeps quality, volumes, look sensitivity and Reduce Motion (`src/game/settings.ts`,
  `eb_settings`). Once joined, those live there only, and the drawer and the full panel show the same. Until then the
  drawer keeps its own copy, which the game does not read. Shadows and particles are new, and the drawer's own.
- **Mobile** is the game's Low. It draws no real shadows, so the switch rests there and keeps its choice.
- **Particles**: Few makes 35% of an effect's particles, Some 65%. A phone's frame budget still takes from what is left.
- **In the city**, quality and shadows take effect on the next visit: it is built once for its quality. The drawer says so.

## Checks

```bash
node --experimental-strip-types src/bases/city-expansion/graphics-settings-menu/graphics-settings-menu.test.ts
npm run dev    # then, in another terminal:
node src/bases/city-expansion/graphics-settings-menu/lab/check.cjs
```

The test is not in `npm test` yet (`package.json` was off limits), nor the folder, prefix and storage key in `CLAUDE.md`.
