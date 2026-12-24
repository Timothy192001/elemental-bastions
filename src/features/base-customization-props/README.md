# City decorations

Banners, braziers, crest shields and statues for the walkable city, on six fixed pads, chosen with **Decorate** (on the
left, under Stations) and kept with the base they belong to. They stand in the outpost, the Giant City and the yard that is
held in "Defend". `src/features/registry.ts` finds the plugin by its folder; nothing outside this folder was changed.

| Pad | Fits |
| --- | --- |
| Gate road, west / east | banner, brazier |
| Plaza, west / east | statue, brazier, banner |
| Gate tower, west / east | crest shield |

Every kind comes in the four factions' styles, free and open to every city.

| File | What it does |
| --- | --- |
| `register.ts` | The plugin; fetches `live.ts` when it is mounted |
| `props.ts` | Pure: pads, kinds, styles, what a save may say, where a prop hangs and the camera stands |
| `store.ts` | Reads and writes the design of the base in use |
| `visuals.ts` | The props. Banners and guardians are `banners-emblems-water`'s; braziers and shields are made here on its kit |
| `stage.ts` | One visit's props: put up, swapped, taken down |
| `solids.ts` | Tells the walk and the ramparts that they are solid |
| `scene-watch.ts` | Finds the city's scene, which no hook hands out |
| `live.ts`, `ui.ts`, `styles.ts` | The running part, the button and panel (`ebcu-`) |
| `lab/check.cjs` | The real thing in the running game |

## How it works

- **Save slots.** The design is one of the base's `extras` in `base-save-slots` (key `base-customization-props`), so it is
  switched, copied, sent as a code and deleted with that base, and there is no new storage key. It is read as the city
  opens, when the panel opens, when another tab writes, and when the city moves on after standing still for a quarter of a
  second, as it does while Saved Bases is open. What a save says is checked: unknown pads, kinds and styles are left out.
- **Swapping.** A new prop's shaders are compiled first; the old one stands until then. No prop brings a light.
- **Places.** The pads are the same in all three views and clear of streets, doors, people and building plots for every
  faction (tested). The ramparts of "Defend" have no gate towers: there the shields hang on the wall beside the gate.

## Limits

- "Defend" shows the design; it is changed in the outpost and the Giant City only.
- In a raid the props stop bodies, not raiders' plans: nobody attacks, burns or mends them, and they give no bonus.
- On a visit to another player's base their decorations are not seen: the visit's data does not carry them.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/base-customization-props/base-customization-props.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. In the game, with `npm run dev` freshly started
(an edit while it runs leaves the page with two copies of the plugin):

```bash
FACTION=tide PHONE=1 OUT=/tmp/decor node src/features/base-customization-props/lab/check.cjs
```
