# City fast travel

Quick travel in the walkable city (Military Outpost and Giant City): War Gate, Blacksmith, Marketplace, Training Yard and up on
the Ramparts, through a short fade with the place's name.

## Ways to go

- **A signpost** (a ring of light round its foot): walk up, "Quick Travel" (E, Punch, the prompt), pick a place.
- **The button** by the minimap opens the same list. Keys: arrows or Tab, Enter, 1-5, Escape; a controller: cross, A, B.
- **One tap on a sign of the minimap** goes there. The Ramparts have a sign of their own on it.
- **Travel on the city's own map** takes the same fade.

Still a waypoint, as before: the signs of the compass strip, the Wardrobe's sign and bare ground on the minimap.

The city has no stairs to its walls, so fast travel is the only way up and down: the travel post up there is always near where
one arrives, and rails keep everybody on the walk. It is a peaceful walk; it starts no raid. In Build and Defend nothing of this
shows.

## Files

| File | What |
| --- | --- |
| `rules.ts` | Pure: the stops, the wall walk's size, the rails, `Fade` (the move is made once, in the dark), the Ramparts' place on the minimap |
| `travel.ts` | `CityTravel`: meets the city's navigation and walker on their prototypes (it hands out neither), goes, climbs, comes down |
| `signs.ts` | The rings (one instanced draw call) and the post on the wall (four more, only while one is up there) |
| `page.ts`, `styles.ts` | Button, minimap sign, list, veil; CSS prefix `ebft-` |
| `register.ts` | The plugin; its `travel` is for checks |

`WALL` in `rules.ts` is held to the real walls (every faction, both heights) by the test.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/city-fast-travel/city-fast-travel.test.ts
```

The running game, with `npm run dev` freshly started: `SIZE=844x390 node src/features/city-fast-travel/lab/check.cjs` (also
`390x844`, `1280x800`; `PART=go / wall / views`, `FACTION`, `OUT=<folder>` for pictures).
