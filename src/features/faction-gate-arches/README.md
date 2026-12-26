# Faction gate arches

The way up to the starter base's War Gate, seen from the yard, where players walk to its Attack and Defend doors.
`sculpted-faction-gates` dresses the same gate from outside; this one faces the yard. Nothing on the screen, no controls.

![Stone, Tide, Flame and Gale: walking up, and with the doors open](preview.jpg)

| | The arch over the gatehouse | On the piers |
| --- | --- | --- |
| Stone | cut blocks round a keystone | mountains |
| Tide | ice in two breaking waves, icicles under it | waves |
| Flame | black glass horns on an iron bow, embers under it | flames |
| Gale | a swept timber beam on brackets | wind |

With it, for each faction: two war banners in its colours, its sign on both doors (it swings with them), two pilasters,
two braziers on the ground beside the piers and two fire bowls on the pilasters. The fires and the light under the arch
rise as the player comes (`looks.ts` `welcome`: from 27 m, full at 11 m). With Reduce Motion cloth and fire almost rest.

## Files

- `looks.ts` (pure): where everything stands, each faction's colours, the budget. `SITE` is the gate as the base has it;
  the test compares it with the real one.
- `arches.ts`: the carving, with the gate crown's own tools (`faction-emblem-banners-3d`).
- `cloth.ts`, `fires.ts`: banners, flames and the painted light.
- `gate-arches.ts`: `GateArches` puts it into one city and takes it out again. `register.ts`: wraps `CityWorld.build`
  and fetches the rest when a city is opened.

## What it costs

8 or 9 draw calls and 11,000 to 16,600 triangles (`BUDGET`: 10 and 30,000). No real lights: what the fires light is painted.
Stone, metal and flame wear the materials that the crown and the walls already have; only the cloth and the glow are new,
and both are compiled behind the city's loading page. A frame allocates under 400 bytes; the cloth's loop is one flat
loop for that reason. It does not touch the motion graph.

Only the starter base has it: in the Giant City and in Defend it is neither seen nor solid.

## Checks

```bash
node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/faction-gate-arches/faction-gate-arches.test.ts
FACTION=tide OUT=arches node src/features/faction-gate-arches/lab/shots.cjs   # after npm run build
```
