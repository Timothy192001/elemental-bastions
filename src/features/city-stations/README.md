# City stations

Ten merged modules (`src/bases/city-expansion/`) and the Blacksmith as stations of the walkable city, through one plugin.
`src/features/registry.ts` finds it by its folder and runs it (`AGENTS.md`); nothing outside this folder was changed.

It would mount with an empty context too. What it uses if it is there (`StationsContext` in `live.ts`):

| `ctx.` | Without it |
| --- | --- |
| `updateSettings(patch)` | Changes go through the game's own settings panel, put on the page unseen (`settings-bridge.ts`) |
| `startSiege(side, own, foe, options)` | `window.__bastions.startSiege` |
| `siegeMatch()` | `window.__bastions.siegeMatch` |

It has to be mounted **before the city is opened** (its key listener stands on the window ahead of the city's), which the
registry does. `update` may be left out: it has a beat of its own as well.

## In the city

**Stations** (top left) opens the list of all eleven. At a door, F and G open what is there; E stays the city's own prompt.

| Place | F | G |
| --- | --- | --- |
| Blacksmith | Wardrobe (E is the Blacksmith itself) | |
| Marketplace | Marketplace | Bounty Board |
| Training Ground | Training Drills | |
| Citadel | War Room | Saved Bases |
| War Gate | Siege Campaign | Attack Planning |

Settings and the Guided Tour are in the list only. While a station is open the city stands still, and Escape belongs to
the station. A campaign march goes to the planning map first; Escape there goes back to the campaign.

## Files

| File | What it does |
| --- | --- |
| `register.ts` | The plugin. Loads nothing until it is mounted |
| `live.ts` | Joins the rest to the game: city, purse, army, sieges, settings. The only file here that knows them |
| `rules.ts` | Pure: the list, the places, what is in reach |
| `deck.ts` | Which station is open; loading, closing, taking apart; the city held meanwhile |
| `stations.ts` | One adapter for each station. `modules.ts` is where their code comes from, fetched when first opened |
| `key-gate.ts` | Keys go to the open station and to nobody else |
| `studio.ts` | A stage with its own hero, for Wardrobe and Drills: the city keeps its scene and hero to itself |
| `siege-watch.ts` | A plan's orders during its siege (the player is told once that they are at work), one payment for a campaign mission, progress for the Bounty Board; a raid held on the walkable city counts as a siege held |
| `ui.ts`, `styles.ts` | Button, prompts, list and message (`ebcs-`) |
| `test-page.ts` | The small page the test runs on |

A station is made when it is opened and destroyed when it closes; the two with a stage give their WebGL context back.

## What is not there yet

- **Outfits** are saved, and shown in the Wardrobe, but the hero who walks the city does not wear them: that needs the
  city's hero (`createHeroWardrobe(hero)` in `integration/city-details/in-game.ts`).
- **Saved bases** can be named, copied and shared, but the walkable city is not built from a saved design.
- **Siege engines** of a plan have no rules in the siege; the planning module says so too.
- **Shadows and particles** in the settings drawer are kept, but the game has no such switches yet.
- **A controller** cannot move about in these screens: the game reads it in the base's own screens only.
- After a campaign siege the player is at the main menu, not back in the city.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-stations/city-stations.test.ts
```

It is **not in `npm test`** yet, because `package.json` was off limits here. The `ebcs-` prefix is to be added to `CLAUDE.md`.

The real modules in the real city, with `npm run dev` running (`PHONE=1`, `PORTRAIT=1`, `OUT=<folder>` for pictures):

```bash
PART=doors node src/features/city-stations/lab/check.cjs
```

`PART` is `doors`, `screens`, `walk` or `siege`.
