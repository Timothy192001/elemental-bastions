# Squad formations

Soldiers in **Attack** and **Defend** draw up in their faction's own formation, change it with the order picked in the
Orders drawer, and are answered by the enemy. Each squad's leader carries a pennant. Nothing is added to the page.

| Faction | Shield wall | Wedge | Skirmish line | Pennant |
| --- | --- | --- | --- | --- |
| Stone | **Bulwark**: two closed ranks | **Ram**: a column of pairs | **Stepping Stones**: two staggered rows | cut like battlements |
| Tide | **Breakwater**: wings swept back | **Breaker**: a curling front | **Ripple**: a wave across the road | a waved edge |
| Flame | **Hearth Ring**: wings forward | **Spearhead**: narrow and deep | **Sparks**: thrown out unevenly | a deep fork |
| Gale | **Windbreak**: a slanted screen | **Swallow**: long flat wings | **Drift**: widest, on a slant | one long point |

The sign on the cloth says which: three shields, a chevron, three dots.

| Tile | Attack | Defend (base siege) | Defend (raid on the base) |
| --- | --- | --- | --- |
| Charge | wedge | wedge | wedge |
| Hold Line | shield wall | shield wall | shield wall |
| Flank | skirmish line | the squad sent out: skirmish line | skirmish line |
| Rally | shield wall | shield wall | shield wall |

1.4 s later the enemy answers: shields against a wedge, a loose line against shields, a wedge through a loose line. The order
a defence begins with counts, as the drawer shows it as given. In Attack, squads stand as they always did until the first order.

## What it touches

Only where soldiers stand. In a base siege nobody's health, blows, pace or target changes. In the raid, raiders who are out of
step hold back on the road (2.4 to 2.9 m/s) until 63 m from the gate, then everybody runs as before; a ram's escort and
champions keep their own way. Squads on the wall, in a gate or inside the base are left alone.

| File | |
| --- | --- |
| `register.ts` | the plugin: finds the siege or the raid, places the pennants. The siege's own list of men (`figures()`) is asked for once: the match writes it anew for every picture it draws |
| `formations.ts` | pure: the twelve shapes, what an order means, the answer |
| `siege.ts` | pure: one base siege, told by `joinSieges`; lays its shape over each squad's `slots` |
| `raid.ts` | pure: one raid; moves the spears' posts as an order is carried out, and raiders on the road |
| `pennants.ts` | one instanced mesh: one draw call, one program, no light, in the scene from the start |

Everything done to a siege or a raid is undone by its `dispose`. A tick with nothing new makes next to no garbage (tested).

## Checks

- `squad-formations.test.ts`: shapes, whole sieges with and without, whole raids in all four cities, bytes a tick. Vitest runs
  it (`tests/squad-formations.vitest.ts`), so `npm test` does.
- `node src/features/squad-formations/lab/check.cjs` in the built game, through the drawer's own keys: `PART=attack`, `defend`
  or `raid`, `SIZE=390x844`, `EL`, `FOE`, `OUT=<folder>` for pictures.
