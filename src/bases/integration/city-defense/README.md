# Defend: a raid on the city's walls

**Walk your city → Defend.** The hero stands on the ramparts beside the War Gate; five waves come up the gate road. The
gate must not fall. Another faction attacks each city (`RAIDERS`).

| Key | Phone | |
| --- | --- | --- |
| Q, then 1-5 | Orders | where the garrison goes |
| E, Space | Tap: Fire Cannon | serve a cannon, fire it |
| R, F | the two round buttons | throw from the wall |
| G | Portcullis | down or up; not while our own are outside |
| B | Brace | timber behind the shut doors, or away with it |
| V | the drop | boulders, frost, pitch or a gale from over the arch |
| N | Call the wave | does not wait for it |
| Escape | Military Outpost | back down |

Between waves crews mend the walls and put out fires. Nothing is won or lost for the base: no gold, no damage kept.

## How it is joined

| File | |
| --- | --- |
| `raid.ts` | Pure. The attackers: `RAID` holds every number |
| `defense.ts` | `CityDefense`: whose blow does what to whom |
| `rampart-gate.ts` | The ramparts' gate, as `GateReinforcements` needs one, with its portcullis |
| `raid-looks.ts` | Men, rams, fire pots |
| `hud.ts` | `ebcw-`: state, gate buttons, the end |
| `stand.ts` | `CityStand`: hero, camera and page of one raid; made and thrown away by `city-details/in-game.ts` |

- The front wall never falls below 12% (`STANDS`): the ramparts cannot show a gap. Only the gate can be lost.
- Scars and cracks in the masonry do not show on the ramparts, which `wall-defense` draws; rubble, boards, scaffolds,
  crews and fires do. The Walls bar has the rest.
- The base siege at the War Gate (`integration/stage3`) has its own walls and rules and uses none of this.
- Difficulty comes from raids played without a picture (`raid.test.ts`), not from players: left alone the garrison loses
  the gate in wave 2; with everything used it holds (Gale, whose light cannons load quicker, about six raids in seven).

Test: `raid.test.ts`. In the built game: `node tools/shots/city-defense.cjs` (`FACTION`, `PHONE=1`, `VIEWS`, `OUT`).
