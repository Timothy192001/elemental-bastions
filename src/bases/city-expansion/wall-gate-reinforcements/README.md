# War Gate reinforcements (OV-83)

Three things for the defenders at the War Gate: an iron portcullis on a winch, a timber barricade behind the doors, and a
load to tip from the deck over the arch. In the game through
`integration/city-defense/` (the Defend view of the walkable city), on the ramparts' own gate. The lab's gate is
`city-details/walls-gates-towers`, which is unchanged: this drives its portcullis and hangs the rest in its group.

![](preview.jpg)

## Wiring

```ts
const r = new GateReinforcements<number>(walls, {            // a `createFrontWarGate` or a whole `buildCityPerimeter`
  onDamage: (hit) => squads.hit(hit.body, hit),               // a hit is a siege `Blow` as it is
  onEvent: (e) => {
    const s = gateSound(e)                                    // one of the game's own sounds
    if (s?.by === 'siege') audio.siege(s.cue, s.size, at)
    else if (s) audio.element(s.cue, s.size, at)
  },
})
r.portcullis.lower()                                          // or raise(); false when it is on its way already
r.brace(true)                                                 // false while the doors are open; brace(false) clears them
r.drop.trigger()                                              // false while it is filled again; r.drop.readiness is 0-1
r.update(dt, squads.soldiers, (s) => isAttacker(s))           // each tick, after the soldiers moved
r.dispose()                                                   // before the gate
```

- Make it once the gate stands in its place in the scene (any place, any turn about y), and before the warm-up compile.
- **A blow on the gate:** multiply its damage by `r.ward`, then tell the barricade what share of the gate's full health
  went: `r.braces.struck(dealt / maxHp)`. `r.braces.repair()` brings new timber.
- Ask `r.doorsFree` before `setOpen`. After moving the portcullis, ask `walkerBoxes(walls.colliders)` again.
- `e.strength` (0-1) is for loudness and camera shake.
- The rules alone (`Portcullis`, `TimberBraces`, `RampartDrop`) need no Three.js, and `gateFrame(colliders, place)` gives a
  drop its ground: enough for a server or a simulation.

## What they do

**Portcullis.** It moves one tooth of the ratchet at a time. Down takes about 2 s: brake off, faster from tooth to tooth,
then it strikes the sill, jumps and settles. Up takes 4.6 s: each heave lifts it a little too far and it drops back on the
pawl. Every `clank` comes at the moment the iron stops, at any frame rate. Called back on the way, it finishes the tooth.

**Barricade.** Two drawbars come down on ropes into brackets in the jambs, then four shores are wedged against the upper
one. A piece snaps for every 10% of its health the gate loses, shores first. Put away, the bars hang under the parapet and the
shores stand against the towers, clear of the passage.

**Ward.** The gate takes 30% less behind a lowered portcullis, and 5% less for each piece standing: at best about half.

| Drop | Faction | On landing | Then | Again after |
| --- | --- | --- | --- | --- |
| Ember Pitch | Flame | 30 damage | burns 5 s: 6 damage every half second, 25% slower | 22 s |
| Frost Cascade | Tide | 18 damage, 65% slower for 3 s | ice for 5 s: 3 damage a second, 65% slower | 20 s |
| Boulder Drop | Stone | 65 damage, floored | | 24 s |
| Gale Blast | Gale | 15 damage, thrown up and far out, floored | | 16 s |

It covers the gate's width and 5 to 7 m of road before it. The vessels tip for about half a second and the load falls as long
as the height takes (1.5 s), so attackers who look up can run. Defenders, the fallen, and anyone more than 3 m up are not hit.
All numbers (`PORTCULLIS`, `BRACES`, `RAMPART_DROPS`) are first guesses: nobody has played them.

## Limits

- The ground before the gate is taken to be flat, at the height of the gate's group.
- The portcullis hurts nobody it comes down on, and does not wait for them: move whoever stands in its collider.
- The squads have no slow for a single soldier yet; `hit.slow` is there for when they do.
- When the gate falls, hide or dispose this together with it. Its own wreck is not drawn.

## Cost

About 12,000 to 17,000 triangles and 24 to 30 draw calls, those for the sun's shadows included (`shadows: false` saves them).
It wears the gate's own materials; pitch and frost add two shader programs, the others none. No lights, no new packages.
Smoke, flame and wind are cards from the game's pool (`plumes()`); without it the rest still works. Not measured on a phone.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/wall-gate-reinforcements/wall-gate-reinforcements.test.ts
```

is to be added to `test` in `package.json`. To try it: `npm run dev`, then
`/src/bases/city-expansion/wall-gate-reinforcements/lab/?faction=flame` (P portcullis, B barricade, H a blow, D drop); pictures with
`node src/bases/city-expansion/wall-gate-reinforcements/lab/shots.cjs <dir>`.
