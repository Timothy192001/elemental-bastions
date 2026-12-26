# Field medic tents

Small tents where wounded soldiers slowly recover, in the War Gate's sieges (Attack and Defend) and in the raid on the walkable
city ("Defend" there). Nothing is added to the page.

- **Where.** Two behind the gate of whoever defends; two of whoever attacks: one at the edge of the camp, one at the first turn
  of the gate road, where Regroup gathers squads. In the raid, two behind the War Gate for the garrison.
- **Who.** Soldiers of the tent's own side within 9 m of it, on the ground, 2.5 s after the last blow they took. They get back
  2.5% of their health a second: 40 s from the brink to whole. Nobody who has fallen comes back.
- **How it shows.** A soft green ring on the ground as far as the tent reaches, which breathes while somebody recovers, and a
  few pale glints that rise off them. The sign is a sprig with two leaves.
- **How it is used.** With the orders that are there: Regroup (attacking), Hold Line (defending), the gate's lockdown (raid)
  bring men back to a tent.
- Once the wall is broken the tents of a siege stop working and their rings go out; the tents stay as scenery that can be walked through.

## Files

| File | What |
| --- | --- |
| `rules.ts` | Every number (`TENT`), who is in reach, how much they get, where a tent finds free ground (pure) |
| `siege.ts` | `SiegeTents`: the tents of one War Gate siege, through `joinSieges`; `YARD` |
| `raid.ts` | `RaidTents`: the tents of one raid, on the raid's own clock; `COURT` |
| `looks.ts` | `TentLooks`: at most seven meshes, three materials, no light; loaded with the first fight |
| `register.ts` | The plugin |

Tents are solid: for the player through `Stage3.prototype.circles`, for squads through the match's own `collide`, in the raid
through the ramparts' `extra` shapes. All of it is put back at the end. Hook: `siegeInfo().followers`, the entry
`siege-medic-tents`.

## Tests

- `siege-medic-tents.test.ts`: the rules, both sieges, the raid for every faction, what is left behind, bytes a tick. Runs in
  `npm test` through `tests/siege-medic-tents.vitest.ts`.
- `lab/balance.ts <attacker> [seeds] [trophies]`: whole sieges between two computers, with and without the tents.
- `lab/check.cjs`: the built game (`WHERE=attacker | defender | raid`, `SIZE=390x844`, `OUT=<folder>` for pictures).

## Limits

- The hero is not healed, only soldiers.
- An attacker led by the computer never regroups, so its tents hardly ever help it; the defenders' do a little.
- The marching columns of `large-attack-armies` and the walk up in the opening scene may pass through a tent: they read what
  stands in the way before the tents are there.
