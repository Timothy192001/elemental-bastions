# Title screen (EB 4.11)

The title offers Continue / New game, Modes, Settings and a shortcut to every classic match in `MODE_ORDER`. It lies over the live main menu (`src/hub`) and keeps that menu's
fighter in the picture. "Modes" shows the hub whole; a "Home" button there comes back. Import from `index.ts`.

- `routes.ts` (pure): which buttons there are and where each leads.
- `brand.ts`: the name, the tagline, `MANIFEST_SUGGESTION`, and `applyBrand` (renames the hub, classic menu and tab).
- `menu.ts`: `mountBasesMenu(menu, host)`, the screen (`ebmn-` CSS in `styles.ts`).
- `menu.test.ts`: add `src/bases/menu/menu.test.ts` to `npm test`.

Routes: a new player's New game opens the Faction Picker, then the base. A returning player's Continue goes straight to
the base. New game over an existing base asks first, and the old save stays until a faction is chosen.

## Wiring (Wave Manager)

`src/game/game.ts`, right after `mountHub(...)`:

```ts
mountBasesMenu(this.menu, { openMode: (m, f) => this.openMode(m, toElement(f)), enterBase: (f, o) => this.enterBase(f, o), openSettings: () => openSettings({ accent: '#e2b84a' }), reduceMotion: () => this.reduceMotion })
```

- `enterBase` is the walkable base, which is not on main yet. Until it is, `() => openBase('army')` works.
  With `o.fresh` (a new game) also drop what the page remembers of the old base: `state` in `src/bases/hub/in-game.ts`
  has no reset yet, so old camps and gold would come back until a reload.
- `Game.firstFaction()` has to `return false`: New game asks for the faction now, and two pickers would ask twice.
- Names in files: `Elemental Bastions` to `Elemental Bases` in `index.html` (`<title>`, `apple-mobile-web-app-title`,
  the menu's `h1`, and `.ebl-name`, whose words fly to this title), and `MANIFEST_SUGGESTION` into
  `public/manifest.webmanifest`. Leave `start_url` and `scope` as they are.
- `tools/shots/hub.cjs` has to click `[data-act="modes"]` first; `faction.cjs` expects the picker at a first launch and
  needs `[data-act="new"]`.

No new dependency.
