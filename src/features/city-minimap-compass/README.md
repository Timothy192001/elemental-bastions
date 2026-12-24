# City minimap and compass

A compass strip at the top of the walkable city and a small round map in its corner, with the War Gate, Blacksmith,
Marketplace, Training Yard and Wardrobe on both. `src/features/registry.ts` finds it by its folder; nothing outside this
folder was changed. CSS prefix `ebcx-`; nothing is stored.

| On the page | What it does |
| --- | --- |
| Strip | Where one looks (the white notch; N is the War Gate's side), 100 degrees to either side. Five 44 px buttons at their bearings; what is behind waits, fainter, at the nearer end. The line under it names what is straight ahead, or else the objective |
| Map | Up is where the camera looks; the arrow is the way the body faces. A tap on a sign, or on any ground, sets the waypoint there |
| Map button | The city's own full map (M does the same) |

**One tap** on a button or a sign sets the city's waypoint; a second one takes it away. The light over the place, the way
to it, "Run there" and the chip with the distance are the city's own (`city-navigation`).

**The objective** is gold: the player's waypoint, or without one the place the guide for new players sends them to. A gold
diamond on the scale marks its true bearing, since buttons that would lie on each other are moved aside.

The Wardrobe is opened at the Blacksmith's (F, `city-stations`): its mark is the anvil, the Blacksmith's is the door.

## How it works

| File | What it does |
| --- | --- |
| `register.ts` | The plugin. No hook hands out the city's navigation, so `CityNavigation.update` and `dispose` are wrapped to meet it. The rest is fetched with the first walk |
| `rules.ts` | Pure: the marks, the objective, where everything lies, what a tap means |
| `hud.ts` | The page. It lives in the navigation's own layer, so it is gone whenever that is: in Build, in Defend, under a screen |
| `icons.ts`, `styles.ts` | The signs; the CSS |
| `lab/check.cjs` | The real thing in the running game |

**It takes the place of the city's dial**, which had the same corner. If this folder's code does not come, the dial stays.

**Room.** The end of the city's row of buttons is measured, for it wraps. On a wide page the strip lies between Stations
and the map; up to 600 px it has a row of its own. While it is on, its CSS moves Stations, the new player's hint, the tour's
card and the short message clear of it.

## Limits

- The new player's floating marker stands on a place in the city, so it can pass behind or over any of the page's pieces.
- Visits to other players' bases have no navigation, and so no strip.
- The city's chip and full map say "Training Ground" and "Front War Gate" where the strip says "Training Yard" and "War Gate".

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-minimap-compass/city-minimap-compass.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. In the game, with `npm run dev` freshly started:

```bash
ONLY=844x390 PART=tap OUT=/tmp/compass node src/features/city-minimap-compass/lab/check.cjs
```
