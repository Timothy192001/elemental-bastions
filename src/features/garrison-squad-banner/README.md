# Garrison squads

Three squads hold the player's city. Each has a banner, a shield and trim colours of its own, chosen with **Squads** (on the
left, under Stations and Decorate), opened by victories and kept with the base they belong to. They are seen in the outpost,
the Giant City and on the walls in "Defend". `src/features/registry.ts` finds the plugin by its folder; nothing outside this
folder was changed.

| Squad | In the city | In "Defend" |
| --- | --- | --- |
| Gate Shields | guards at the gate and in the streets | shield guards |
| Wall Bows | the watch on the walls | archers |
| Yard Adepts | recruits | casters |

A squad has two standards in the yard, one soldier who carries a small one, shields for the others, and dyed trims and capes.
Banner: emblem, cloth, pattern, pattern dye. Shield: shape, face. Trim: trim (also thread, hem and rim), capes.

## Victories

A victory is a match whose end screen says it was won, or a raid held on the city's walls. It goes to the base in use. The
Dojo's and Trial's practice gives nothing, nor does a match that is left.

A faction's own dyes, emblems, patterns and shield are free. The rest opens one step at a time, by `LADDER` in `rules.ts`: the
first at one victory, the last at twenty. What is locked shows its number. The button counts what is new since the last look.

| File | What it does |
| --- | --- |
| `register.ts` | The plugin; fetches `live.ts` when it is mounted |
| `rules.ts` | Pure: squads, choices, the ladder, what a save may say, what is worn |
| `store.ts` | Reads and writes the squads of the base in use |
| `watch.ts` | Sees victories, through the game's hooks and the end screen |
| `places.ts` | Pure: where standards stand and the camera looks from |
| `paint.ts` | The one picture (1024 x 512) all of it is drawn from |
| `shapes.ts` | Standard, shield and soldier's trim; their one material |
| `stage.ts` | One city's squads on screen |
| `live.ts`, `ui.ts`, `styles.ts` | The running part, the button and panel (`ebqb-`) |
| `lab/check.cjs` | The real thing in the running game |

## How it works

- **Save slots.** Kept among the base's `extras` in `base-save-slots` (key `garrison-squad-banner`), so it is switched, copied,
  sent as a code and deleted with that base: no new storage key. What a save says is checked. A choice whose victories are
  missing (another faction's city, a pasted save) is kept but not worn.
- **Cost.** Two draw calls in the city, three in "Defend"; one shader, one texture, no light; nothing is allocated in a frame.
  Citizens are recoloured in the texture they are drawn from, which costs no draw call.
- **"Defend".** The garrison's colours are fixed in its mesh, so a trim is laid over each soldier. It uses the very matrices of
  the soldiers' bodies and cannot part from them. The raiders share that module and are not touched.
- **Meeting the city.** It hands out neither itself nor its people, so `CityWorld.update` and the citizens' `update` are wrapped,
  as `city-npc-crowds` does, and put back when the plugin goes. Private fields read: `CityWorld` `o`, `still`, `districts`;
  `LivingCity` `people`; `WallDefense` `men`; `GarrisonVisuals` `body`, `arms`, `fallen`; `LivingCitizens` `crews`, `figures`.
  If they change, the typecheck or the test says so; in the game the city stays as it was, with one line in the console.
- **The left column.** On an upright phone the compass moves Stations down onto Decorate, and beside the guide for new players
  the names of the buttons do not fit. `styles.ts` lays Decorate and Squads out under Stations, each with room of its own.
- **Looks.** Emblems, patterns, dyes and shield shapes are `heraldry-editor`'s; the cloth's wave is `city-wildlife-banners`'.

## Limits

- "Defend" shows the squads; they are dressed in the outpost and the Giant City only.
- Only looks: no choice changes a fight.
- Not in the base siege at the War Gate, which has soldiers of its own, nor on a visit to another player's base.
- Victories from before this feature are not counted. A copied base keeps its victories.
- On phones the crowd has no recruits; those in the training yard are dressed.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/garrison-squad-banner/garrison-squad-banner.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. In the game, with `npm run dev` freshly started (an
edit while it runs leaves the page with two copies of the plugin):

```bash
FACTION=tide PHONE=1 OUT=/tmp/squads node src/features/garrison-squad-banner/lab/check.cjs
```
