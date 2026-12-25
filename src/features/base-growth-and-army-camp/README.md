# The base's growth and its army camp

The yard of the walkable base ("Walk your city", the outpost view) shows how far the base has come, and what is new since
the player last saw it comes up out of the ground before their eyes. Nothing is added to the page, no button either.

| What is read | from | what it brings |
| --- | --- | --- |
| tier 1-3 | the Citadel's level (1-3, 4-7, 8-10; as `base-tier-upgrades` has it) | racks, crates and barrels, a cooking fire from tier 2, a banner a tier |
| victories | the save slot of the base in use (Attack, Defend, Arena and held raids; `garrison-squad-banner` counts them) | a war banner at 1, 3, 6, 10, 15 and 20 |
| army 20-60 | the garrison of 20 that always holds the walls, and the player's own soldiers on top | tents, spare shields, training racks, the marching file |

| Army | 20 | 30 | 40 | 50 | 60 |
| --- | --- | --- | --- | --- | --- |
| tents, stands of shields (each) | 1 | 2 | 3 | 4 | 5 |
| racks at tier 1 | 1 | 2 | 3 | 4 | 4 |
| soldiers marching (phones) | 2 (2) | 3 (2) | 4 (3) | 5 (3) | 6 (4) |

A starter's base has one tent, one rack, one stand of shields, crates, and two soldiers marching. Winning a siege brings
recruits, losing one takes soldiers: then there are fewer tents. Banners and what the tier brought stay.

## Where

The back corner behind the training yard is the camp; the rest goes to the foot of the walls in both corners by the gate.
The file marches along the strip before the arena. All places are fixed, in the order they are filled: nothing moves when
more comes. Each is clear of streets, plots, doors, people's places and other features' ground in every faction, with at
least 0.8 m between two of them (the test holds them to it); a place that is taken is passed over. Whoever marches stops
for the player.

## How

- `rules.ts` (pure): growth, how much of what, the places, the way they march. Every number is here.
- `state.ts`: reads the three numbers. It writes nothing, and what cannot be read counts as a starter's.
- `shapes.ts`: the banner, shields, tent and fire, made once; racks, crates and barrels are the props' library's own. All
  places are stamped into one set of buffers.
- `patrol.ts`: the townsfolk's own system with guards alone in it.
- `camp.ts`: one city's camp: what is shown, what is solid, what is new, and freeing it all.
- `register.ts`: meets the city by wrapping `CityWorld.prototype.build`; looks again when the base's screens close and when
  the yard comes back into view after a raid.

**Cost:** on phones one draw call for the whole camp and one or two for the file, no shadows, under 22,000 triangles at
the very most. Growing copies triangle numbers into an index buffer that is there already: no geometry, material, texture,
shader or light is made. Per frame the file is moved and nothing is allocated; the hero's `motion-graph` is not touched.

**Views:** hidden in the Giant City and while the walls are defended. A base that is visited is left as it is: how far it
has come is not known on this device. With Reduce Motion what is new simply stands there.

**Good to know:** what the player saw last is remembered until the page closes, so nothing comes up on the first visit of
a session. The victories are read from `garrison-squad-banner`'s entry in the save slot; without that feature there are
only the tier's banners.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/base-growth-and-army-camp/base-growth-and-army-camp.test.ts
node src/features/base-growth-and-army-camp/lab/check.cjs   # the built game; GROWTH, FACTION, QUALITY, PHONE=1, PORTRAIT=1, OUT=<folder>
```

The first line is not in the `npm test` script yet, for a feature never edits `package.json`: whoever merges adds it.
