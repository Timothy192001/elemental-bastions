# Attack commands (EB 3.10)

What the attacker can order the squads to do, and how each squad carries it out. Pure rules: no DOM, no Three, no
random numbers. Import from `index.ts`. Nothing in the game uses it yet, and it needs no new package.

| Command | What the squads do | Same squad again after |
| --- | --- | --- |
| Shield March | Meet on one road, raise shields, march in a file, strike its section together | 20 s |
| Scatter | Share themselves out evenly over the standing sections (two squads and two sections at least) | 8 s |
| Flank Left / Flank Right | Cross to the outer road as early as they can, then strike its section | 8 s |
| Focus Turrets | All on one turret, the nearest or the one named; when it falls, on to the next | 5 s |
| Attack Wall | The nearest standing section, or the one named | 3 s |
| Regroup | Break off and line up at one place on a road; inside the walls, around the middle squad | 4 s |
| Follow Hero | By road from afar, then in a wedge behind the hero | 1.5 s |

`issueCommand` refuses an order it cannot carry out with a `reason` (`PROBLEM_TEXT` has words for each) and changes
nothing. `commandProblem` and `cooldownLeft` answer the same for a button. Inside the walls only Regroup and Follow Hero
are taken; `closed` takes none. The computer's attacker uses the same calls.

## Wiring

With the siege field (3.3); the wall's outer face looks to -z there:

```ts
const commander = makeCommander({
  nodes: field.waypoints, edges: field.edges, lanes: LANE_IDS.map((id) => field.lanes[id]),
  rally: field.waypoints.filter((w) => w.kind === 'muster' || w.id.endsWith('-1')).map((w) => w.id),
  route: (from, to, closed) => findRoute(field, from, to, { closed }),
})
// a button: issueCommand(commander, scene, { command: 'scatter' })
// each tick: stepCommands(commander, scene, dt), then move each squad by commander.orders.get(squad.id)
```

- `scene` is a `CommandScene`: keep one and change it in place. `sections` go from the attackers' left to their right
  and hold only the parts that can be broken.
- An order says where to walk now (`x`, `z`), `pace`, `yaw`, `shield`, and what to strike once `task` is `attack`.
  What shields do to speed and damage stays with the siege rules (3.1): send `shield-march` on / off when `shield` changes.
- The mover keeps squads out of rocks and off each other. A place behind the hero can fall on a rock or a trap.
- 3.1 calls the middle lane `middle`, 3.3 `center`. This module takes either; the two need one name when they meet.
- The numbers (`COMMANDS`, `COMMAND_RULES`) are first guesses and have not been played.

## Test

`src/bases/siege/commands/commands.test.ts`, to be added to the `test` script in `package.json`.
