# Gate cauldrons

Two vats on cranes over the War Gate, for whoever defends a base: in the raid on the walkable city ("Defend" there) and in a base
siege defended at the War Gate. They tip together over whoever is packed at the gate, on one clock. No button is added to the
screen: there is one more tile, **Cauldrons**, in the Orders drawer, seen only while the drawer is open. An attacker has none.

| | |
| --- | --- |
| By hand | the tile, or **Y** while the drawer is open (O in a siege, Q in the raid); one attacker under them is enough |
| By themselves | three or more at the gate for 1.2 s |
| Ground | 10 m along the wall, 5 m out from the gate |
| Time | 0.7 s to tip, about 1.3 s to fall, then a blow every half second for 4 s |
| Again after | 26 s from the order, on the fight's own clock (it stands still when the fight does) |

The tile says *Pour at gate*, *Pouring*, then *Ready in 14 s* with a thin bar that fills. With nobody there it says *Nobody there*
and nothing is spent. The siege's cauldrons go when the gate comes down.

| Faction | Brew | As it lands | Each beat (8) | Also |
| --- | --- | --- | --- | --- |
| Stone | Boiling oil | 34 | 6 | slows by 0.4 |
| Flame | Burning oil | 26 | 7 | slows by 0.2; in the raid they burn on for 2 s |
| Tide | Scalding brine | 40 | 4 | slows by 0.55 |
| Gale | Storm tar | 24 | 5 | slows by 0.45, throws them back as it lands |

Damage is a raider's; a siege's soldiers take 0.7 of it (`SIEGE_BLOW`), and are held for a moment instead of slowed. Nobody
of the defender's own is hurt.

## What it changes

Fights without a player's hand, the same seeds with and without:

- The raid (4 factions, 3 seeds): a garrison left alone is lost in wave 2 without, and mostly in wave 3 with them. It never holds
  through them alone. With the cannons manned the outcomes were the same.
- A base siege defended by the player's side (12 pairs of factions, 3 seeds, the player idle): 7 of 36 held without, 12 of 36 with. A siege
  that breaks in elsewhere than the gate is not changed: against Gale the computer went for the weak wall in all 18, so its
  cauldrons never poured.

## Files

| File | |
| --- | --- |
| `register.ts` | the plugin: finds the siege or the raid, the key Y |
| `rules.ts` | pure: every number (`BREWS`, `VATS`), the clock, the words |
| `raid.ts` | the raid; laid over that one raid's `update` and taken off again by `dispose` |
| `siege.ts` | pure: a base siege, told by `joinSieges`; blows go through the match's own `strikeAt` |
| `shapes.ts`, `looks.ts` | cranes, pots, what falls and what lies there: 5 draw calls, 2 materials, about 3,200 triangles, no light. All in the scene from the fight's start |
| `tile.ts` | the tile (`ebgo-`) |

The motion graph is not touched. A tick of the cauldrons is about 50 bytes; with the hero's motion graph beside it about 3,400
(the test fails at 6,000).

## Checks

- `siege-gate-oil-cauldrons.test.ts`, run by `npm test` through `tests/siege-gate-oil-cauldrons.vitest.ts`.
- The built game: `PART=raid` (`defend`, `attack`) `SIZE=390x844 EL=tide OUT=<folder> node src/features/siege-gate-oil-cauldrons/lab/check.cjs`

## Limits

- Frame rates on a real phone have not been measured.
- It relies on the drawer's `.ebod-tiles`. Without the `orders-drawer` feature the cauldrons still pour by themselves.
- Fortress Siege is an attack only, so it has none.
