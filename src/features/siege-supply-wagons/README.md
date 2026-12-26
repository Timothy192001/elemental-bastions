# siege-supply-wagons

Enemy supply wagons trail the waves of a siege, in Attack and in Defend. Break one and the enemy's next push is slowed; the
supplies it drops are base gold and essence. A wagon has four turning wheels, a canvas cover and a short health bar over it.
Nothing is added to the page: no button, no panel. What happens is written over the place and said by the siege's announcer.

| Where | What comes | How it is broken | What it costs them |
| --- | --- | --- | --- |
| War Gate, you defend | three wagons, up the flank roads behind the attackers; they stop 26 m before your wall | your blows, turrets, squads | attackers 40% slower for 16 s |
| War Gate, you attack | three wagons, along the inside of the field to the foot of the wall | your blows and squads | their sorties 40% slower for 16 s |
| Walkable city, Defend | one behind each wave, standing 76 m out | cannons, throws, archers, sorties | raiders 40% slower for 10 s |

The seconds count only while somebody marches, so a wagon broken between two waves slows the next. Supplies (20 gold,
2 essence): walk over them, within 60 s; in the city's raid the garrison carries them in once the wave is beaten. A siege that
is nobody's own (the practice siege) pays nothing and says "Supplies taken".

## Files

- `rules.ts`: every shared number, and `Convoy`: wagons, supplies, how long the enemy goes short (pure; allocates nothing a step)
- `siege.ts`: the War Gate siege (joined with Stage 3's `joinSieges`)
- `raid.ts`: the walkable city's raid (its `update` laid over on that one object, a stand-in raider per wagon)
- `looks.ts`: seven instanced meshes, four materials, no light; there from the start, so nothing is compiled in a fight
- `register.ts`: the plugin

## Balance

In the raid, four blades of each wave are taken out of its queue as the wagon's drovers, so the raid weighs what it did. Whole
raids without a picture, each at four step lengths: held 16 of 16 with wagons, 14 of 16 without. Undefended cities still fall.
The War Gate siege has no such measurement.

## Limits

- In the raid the drovers are not drawn: the wagon rolls by itself.
- Not tried on a real phone; checked in a software-rendered browser at 844x390 and 390x844.

## Checks

- `tests/siege-supply-wagons.vitest.ts` (in `npm test`) runs `siege-supply-wagons.test.ts` (with the memory limit: under 6,000
  bytes a tick) and `balance.test.ts` per faction
- built game: `WHERE=attacker|defender|raid SIZE=390x844 OUT=<folder> node src/features/siege-supply-wagons/lab/check.cjs`
