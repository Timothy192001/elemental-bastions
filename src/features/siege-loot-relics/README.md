# Siege relics

A siege that is won brings a relic home. It stands on a carved pedestal beside the starter base's War Gate, and gives the hero
a small perk in every siege after it. A plugin (`AGENTS.md`); CSS prefix `ebrl-`. No button, and nothing on any HUD.

![All eight relics in a Flame base: Attack's above, Defend's below](preview.jpg)

| Beaten | Won by Attack | Won by Defend |
| --- | --- | --- |
| Stone | Keystone Idol, +1% armor | Rampart Seal, +3% wall strength |
| Tide | Drowned Horn, +5% recovery | Frost Chalice, +1% health |
| Flame | Ember Crown, +1% damage | Coal Lantern, +1% damage |
| Gale | Storm Feather, +1% speed | Wind Chime, +5% push from the walls |

- **What counts.** Attack and Defend at the War Gate (the campaign's bastions, a rival's base), and the walkable base's own Defend
  once every wave is held. The practice siege, Bastion Siege, Last Stand and duels bring nothing.
- **Which one.** The beaten faction's own relic. If it stands there already, the next one that is missing for the same deed.
  A siege brings one at most, and none twice.
- **The perks** work in those same sieges only, on top of gear and skills. Duels and the menu's matches are as they were. Wall
  strength and push count in the walkable base's Defend, the only fight that has them.
- **On the page.** One line in the War Gate's popup and on its full screen ("Relics 3 of 8. In your sieges: ..."), and one on the end
  card of the siege that brought a relic.
- **In the yard.** Eight pedestals at the foot of the gate wall, Attack's to one side and Defend's to the other, in the stone
  of the player's faction. An empty one waits for its relic; the rune on it lights up once the relic is home. They are in the
  starter base only: not in the Giant City, not in somebody else's base.

| File | What |
| --- | --- |
| `rules.ts` | pure: the relics, which one a victory brings, the perks, the words, what is stored |
| `fights.ts` | sieges won, and the perks in the raid |
| `place.ts` | pure: where the pedestals stand |
| `shapes.ts` | pedestals and relics as geometry, cut with `faction-monuments/carving.ts` |
| `yard.ts` | the three meshes in a base, and what is solid; loaded with the first base that is opened |
| `words.ts` | the lines on the page |
| `register.ts` | joins them |

**Save:** `eb_siege_relics_v1` = `{ version, won: [ids] }`, for the device: every faction and every base slot share the relics.
Anything damaged reads as none. "New game" does not clear it. Without storage they last until the page is closed.

**Cost:** three draw calls and at most 16,000 triangles (6,600 with every pedestal empty), no light, nothing in a frame.
The motion graph is not touched. Not measured on a real phone.

## Checks

```bash
node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-loot-relics/siege-loot-relics.test.ts   # in npm test, by tests/siege-loot-relics.vitest.ts
npm run build
PART=yard QUALITY=medium OUT=<folder> node src/features/siege-loot-relics/lab/check.cjs   # pictures
PART=gate SIZE=390x844 node src/features/siege-loot-relics/lab/check.cjs                  # the War Gate, a siege won; 844x390 by itself
PART=lines SIZE=390x844 node src/features/siege-loot-relics/lab/check.cjs                 # the longest line: all eight relics
PART=raid node src/features/siege-loot-relics/lab/check.cjs                               # the walls held
```
