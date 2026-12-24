# Hero Quarters and Trophy Courtyard (EB OV-37)

A walled plot of 20 x 22 m for any faction's city: a hall with the hero's wardrobe, and a courtyard with what they have
won. It stands alone in this folder and is **not in the game yet**; nothing outside was changed.

- **Wardrobe.** Four robes and two suits of armour hang on stands along the back wall, the faction's two Blacksmith weapons
  on racks, arm guards on a table. Walk up, press, and the hero in the city wears it; what is worn is missing from its stand.
- **Courtyard.** Six siege and arena trophies (bronze, silver, gold), one banner a win in a row, and the faction's crest
  monument. City level 1 to 5 brings two to six plinths, two to ten banner poles, higher walls and gate, paving and lamps,
  and a monument from a 2.3 m Founding Stone to the 8.6 m Crown of the City.

## Putting it in a city

```ts
import { createHeroQuarters, starterSite } from './city-expansion/hero-quarters/index.ts'

const site = starterSite(layout)! // a free front corner of a starter base; a bigger city passes its own place
const quarters = createHeroQuarters({
  faction, position: site, yaw: site.yaw, detail: 'high', screen: document.body,
  host: {
    read: () => ({ level: cityLevel, wear: save.wear, gear: gearOwner(profile, faction).gear, record: save.record, shop }),
    write: (wear) => { save.wear = wear },
  },
})
scene.add(quarters.group)
quarters.attachHero(baseHero)                       // hero/'s createBaseHero
walker.setColliders([...others, ...quarters.colliders()])
walker.interactions.setPoints([...others, ...quarters.interactionPoints()])

// a prompt was pressed
if (quarters.owns(zoneId)) { quarters.interact(zoneId); /* then setPoints again: the words changed */ }
quarters.update(dt, walker.state)                   // every frame
if (quarters.refresh()) { /* the city grew: setColliders and setPoints again */ }
```

- `record` is new data: keep it with `recordSiege` after every siege and `recordDuel` after every arena fight.
- `wear` holds the cosmetics state, the character design and the carried weapon. Whatever comes out of a save is made safe.
- Without a `BaseWalker`, `ownPrompt: true` shows a press button and hears E and Enter.
- Nothing is sold here. A locked robe's prompt says what it costs or which milestone brings it; a weapon that has not been
  made is an oak copy, and its prompt points to the Blacksmith.

## Decisions

- Weapons are carried on the back as a look: the game's heroes fight with their hands and their element. The weapon's tier
  brings its finishes (Forged 1, Burnished 3, Crested 5). Nothing here changes a fight.
- The clothes on the stands are the game's own fighter with the person taken out, so a stand shows exactly what is put on.
  Until the fighter's files are in, or if they cannot be had, the oak stands are bare.
- The roof goes while the hero is inside, so the camera sees them.

## Files

| File | |
| --- | --- |
| `rules.ts` | pure: city levels, records, trophies, streaks, what each stand does |
| `plan.ts` | pure: where everything stands, colliders, use spots, `starterSite` |
| `words.ts` | pure: prompts and cards |
| `heroQuarters.ts` | the module itself |
| `quartersBuilder.ts` | hall, walls, gate, furniture |
| `trophyCourtyard.ts`, `crest.ts` | monument, plinths, trophies, banners |
| `outfitRackInteract.ts`, `garments.ts` | the stands and the clothes on them |
| `heroDress.ts` | dressing the `BaseHero` |
| `worked.ts`, `pieces.ts`, `surfaces.ts`, `paint.ts` | shapes and surfaces (the last three adapted from OV-25's barracks) |
| `plaque.ts` | cards on screen, `ebhq-` CSS |

## Cost

At most 37 draw calls. Repeated things are instanced and everything else is joined by surface; there are no lights of its
own. Close to the clothes about 245,000 triangles on `high`, most of them cloth; from the yard or on `low` they are thinner (about 140,000).
The frame rate has not been measured on a phone. Putting on armour builds it on the spot, as the character designer does
(about a quarter of a second in the software-rendered check), so a host may want to cover that moment.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/bases/city-expansion/hero-quarters/hero-quarters.test.ts
```

With `npm run dev` running: `lab/check.cjs` walks and dresses all four heroes, `lab/shots.cjs <out dir> [faction] [views]
[level] [detail]` takes pictures, and `/src/bases/city-expansion/hero-quarters/lab/?faction=tide&level=3` is there to walk
about in (`+` and `-` change the city's level, `new` is a first day).
