# Faction monuments

A landmark on the plaza of each faction's walkable city. Walk up to it and tap once (or press E, or the controller's
button) and you carry that faction's blessing into your next duel or defense, whichever comes first.

| City | Monument | Blessing | In a duel | On the walls ("Defend") |
| --- | --- | --- | --- | --- |
| Flame | Forge Obelisk (10.2 m) | Emberheart | 15% more damage, 5% more health | 15% more damage, every hit burns |
| Tide | Glacier Spire (9.6 m) | Glacial Spring | 75% faster recovery, 10% more health | gate and walls mend themselves |
| Stone | Bastion Colossi (8.4 m) | Bastion Oath | 15% less damage taken, 5% more health | gate and walls take 20% less damage |
| Gale | Wind Bell Tower (10.8 m) | Tailwind | 12% faster, 6% more damage | hits slow raiders and push them further |

One blessing is held at a time, whatever the element you then play; taking another replaces it. It is kept on the device
(`elemental-bases-blessing-v1`) and used up when the fighting starts: leaving during a duel's intro, or looking at the
walls without calling a wave, costs nothing.

- **Duels** are Duel, Trial and Trial 2; Practice and the Dojo are not, and leave the blessing for later. Trial 2 weighs its own blows and reads only the hero's health from outside, so
  there every blessing is 15% more health.
- **Defenses** are "Defend" in the walkable city, and the base's siege when it is started from the War Gate as defender
  (that one is a match, so the duel's column counts).

## Files

| File | What |
| --- | --- |
| `register.ts` | the plugin: meets the city's walker and hero, hands frames on |
| `blessings.ts` | pure: every number and line, what is held and stored |
| `fights.ts` | the blessing at work: over `stage2.edge` in a match, over one raid's own methods on the walls |
| `place.ts` | pure: where it stands, its collider and prompt |
| `city.ts` | the monument in one visit to the city |
| `designs.ts` / `carving.ts` | the four shapes; pieces painted from `FACTION_TOKENS` and merged (6-18 draw calls, under 9,000 triangles) |
| `monuments.ts` | meshes, materials, movement, glow; no lights |
| `notice.ts` | the line on screen (`ebfm-`) |

It stands at (12.5, -4.5), on the plaza's edge: the middle belongs to the Giant City's centrepiece and the outpost's
market. That spot has 3 m free round it in both views of all four cities.

## Limits

- The city gives out neither its scene nor its walker, so `BaseWalker.update`, `BaseHero.update` and `BaseHero.dispose`
  are wrapped while the plugin is mounted. The monument appears with the hero: no hero body, no monument.
- It is not in other players' bases, and not on the city's dial, map or signposts.
- A base's siege that is started any other way than from the War Gate is not blessed.

## Checks

    node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/faction-monuments/faction-monuments.test.ts
    FACTION=tide PART=city node src/features/faction-monuments/lab/check.cjs    # `npm run dev` first; also PART=duel, PART=defend
    FACTION=tide OUT=/tmp/pics node src/features/faction-monuments/lab/check.cjs    # pictures

`PHONE=1` / `PHONE=up` is a phone held sideways / upright, `BUILT=1 PORT=...` a built game; every part also measures that the
line on screen covers nothing.
