# Elemental traps (EB 3.18)

What defenders lay on the roads in front of their wall. Pure rules: no DOM, no Three.js, no random numbers, no new
package. Import from `index.ts`. Nothing in the game uses it yet.

| Trap | Faction | Arms in | What it does |
| --- | --- | --- | --- |
| Lava Pit | Flame | 4 s | opens for 8 s: 12 damage every half second and 40% slower while in it |
| Stone Spikes | Stone | 3 s | 45 damage, thrown up |
| Frost Snare | Tide | 2.5 s | 10 damage, 70% slower for 4 s, the widest blast |
| Wind Mine | Gale | 2 s | 15 damage, thrown up and far away, knocked down |

Any base may lay all four. The numbers (`TRAPS`) are set against the squads' 100 health and 5.2 m/s. They are first guesses
and have not been played.

- **Going off.** The first enemy whose body reaches the `trigger` radius sets it off; after a short `fuse` it hits every
  enemy within `radius`. Defenders, the fallen, and anyone more than 0.6 m up (`lift`) pass over it. Each trap goes off once.
- **How many.** `trapLimit(baseLevel)`: 2 at level 1, up to 8 at level 10, at most half of them (rounded up) of one kind.
  A trap that went off keeps its place for the rest of the siege.
- **Where.** On a road with the whole plate, outside the wall, clear of the camp, of rocks and of other traps. `trapProblem`
  says why not, `TRAP_PROBLEM_TEXT` has the words.

## Wiring

With the siege field (EB 3.3) and squads (EB 3.7):

```ts
const traps = makeTrapField<number>(baseLevel)
placeTrap(traps, siegeField, 'lava-pit', x, z, true) // true: laid before the siege, armed already

// each tick, after the squads moved
const events = stepTraps(traps, squads.soldiers, (s) => isAttacker(s), dt)
for (const e of events) if (e.type === 'hit') squads.hit(e.body, e) // a hit is a `Blow` as it is
showTraps(traps, events, trapVisuals)
```

- **Slow:** multiply a soldier's walking speed by `trapSpeed(traps, soldier.id)`. The squads have no per-soldier slow yet.
- **Knock-up:** `e.launch` is an upward speed (m/s) for bodies that can leave the ground, such as the hero. The squads'
  soldiers only take `knock`, which floors them for the Wind Mine.
- **With the lane-based siege state (EB 3.1)** send `{ type: 'hurt-squad', squad, damage }` for each hit instead.
- **The field's own trap zones** (`siegeField.traps`) have other kinds (`sinkpit`, `bramble-snare`, `cinder-cache`). Use them
  as places for a computer defender's traps; one of the two lists of kinds should go when they meet.

## Looks

A renderer implements `TrapVisuals`: `draw(trap, look)` for each trap every tick (`open`, `glow`, `opacity`, `radius`), and
`event(e)` for what happens. For a burst, the game's `blast(toElement(TRAPS[kind].faction), x, y, z, size)`
(`impact-visuals.ts`) and `audio.element(TRAPS[kind].sounds.burst, 1, at)` are there already.
`draw` is told about every trap; whether attackers may see one before it goes off is for the siege to decide.

## Test

`src/bases/siege/defense/traps/traps.test.ts`, to be added to the `test` script in `package.json`:

```
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/siege/defense/traps/traps.test.ts
```
