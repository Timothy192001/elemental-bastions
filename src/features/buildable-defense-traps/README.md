# Buildable defense traps

The outer line of City Defense ("Defend" in the walkable city): on three approach lanes, 40 to 50 m out before the War Gate,
the city's own faction lays its own trap. Whoever comes to the gate is hurt and slowed there first.

| City | Trap | What it does |
| --- | --- | --- |
| Flame | Ember Trench | burns for 3.5 s, and on for a while after |
| Tide | Frost Spikes | ice drives up at once: a hard hit, held, then slowed for 4.5 s |
| Stone | Earth Caltrops | thorns bite all who cross for 4 s, and slow them |
| Gale | Updraft Snare | throws them up, holds them, then slows them |

Two stand when a raid begins. The other four places are marked on the ground between waves: **stand on one for 1.4 s and the
trap is built**, for nothing, for this raid. There is no button and no key, and nothing is added to the page: marks, sign and
gauges are in the world.

A spent trap is armed again after 8-13 s. While that lasts its shape sinks away and grows back, the line round it and the
gauge over it fill (the gauge is for whoever looks down from the wall), and fire, frost, dust or wind is drawn in; a wave of
light runs over it when it is ready.

## Beside the other traps on that road

`combat-siege` has four free ones (z 53-71) and `siege-tower-traps` six pads that cost Coins (z 48-85). These lie at z 86-96,
on nobody's ground; the test holds all three apart.

## Files

- `register.ts` the plugin. Until there is a raid it is all that is loaded.
- `rules.ts` pure: every number (`TRAPS`, `GROUND`, `BUILD`, `SOCKETS`) and `LaneTraps`.
- `works.ts` puts them over one raid by wrapping `raid.update` on that object; `dispose` takes it off again.
- `looks.ts`, `shapes.ts` at most five draw calls for all six, no lights; shown once the shaders are compiled. `uploads.ts` (all three trap features use it): only what is news goes to the card.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/buildable-defense-traps/buildable-defense-traps.test.ts
```

(with `all`: whole raids for every faction, not only Tide)

```bash
npm run build && SIZE=844x390 FACTION=flame node src/features/buildable-defense-traps/lab/check.cjs
```

(also `SIZE=390x844`, `SIZE=1280x800`, the other factions, `OUT=<folder>` for pictures)

## Limits

- Balance is measured on raids nobody plays: all six built hold the gate about half as long again, and never win alone. A
  trap that mostly slows makes things worse, for raiders then arrive in a bunch: keep the damage up.
- Our own men and the hero walk over them unhurt; raiders do not walk round them, and nothing breaks them.
- What is built is gone with the raid.
