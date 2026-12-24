# Upper-wall tactics

What a defender on the front wall has to work with in "Defend" (the raid on the walkable city): an aiming arc, ladders and
grappling lines to blast off the stone, and a leap between the ramparts and the ground. A plugin (`AGENTS.md`): nothing
outside this folder was changed. Until there is a raid only `register.ts` is loaded.

## For the player

- **Arc.** On the wall it shows at once, faint, where the first throw would land; bright while a throw is held or a cannon is
  manned. The disc on the ground is as wide as the blast. One line under it gives the distance and the thing that matters
  most: `14 m · Ladder + 2`, `Ready in 2 s`, `Too far`, `Blocked`.
- **Ladders and lines.** From the first wave on some blades carry a ladder or a grappling line to a gap in the battlement,
  raise it and climb. Up there they go for the garrison, then the windlass of the gate. A throw, a cannon shell or a wave
  along the ground knocks a ladder over with everybody on it; so does the blast, up close.
- **Blast** (X, or the button that shows when something is within 5 m): the city's element by hand.
- **Leap** (Z, or the button): off the wall on the side you look at, and back up from the road or the yard. The stairs work
  as before.

## Files

| File | What it does |
| --- | --- |
| `register.ts` | The plugin: finds the raid through the hook `cityRaid`, fetches the rest with the first one |
| `tactics.ts` | `UpperWallTactics`: joins all of it over one raid, and takes it off again |
| `assault.ts` | Pure: parties, climbers, who fights on the wall. Every number in `ASSAULT` |
| `aim-rules.ts` | Pure: what the arc says, what a blast reaches, the worst threat |
| `crossing.ts` | Pure: the leap, clear of the masonry |
| `aim-arc.ts`, `assault-looks.ts` | The ribbon and its disc; ladders and lines (instanced) |
| `hud.ts` | Buttons, read-out, warning (`ebut-` CSS) |

## How it is joined

`CityDefense` has no door for this, so methods are laid over **that one raid's own object** (never the class) and removed in
`dispose`: `update` of the defense, `act`, `lie` and `part` of its `Raid`. It reads a few of the raid's private fields
(`Inside` in `tactics.ts`); one that is renamed switches that part off, or the whole feature for that raid, with a line in
the console. It runs beside `combat-siege`, which wraps the same raid.

Nobody is added to a wave. A party is made of blades already marching, and some of the wave stay at home for each
(`instead`), since men on the wall draw the garrison's bows away from the gate.

## Limits

- Ladders go against the front wall only, and leaps too.
- `raid.remaining` drops by the men who stay at home when a party is made, so the count on screen can fall without a kill.
- No controller buttons for the blast and the leap.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/upper-wall-tactics/upper-wall-tactics.test.ts
```

About 15 s: the rules, whole raids in all four cities (lost when nobody defends, held when well defended) and the plugin.
In the running game, with `npm run dev` up: `node src/features/upper-wall-tactics/lab/check.cjs` (`PHONE=1` or `tall`,
`FACTION`, `OUT=<folder>` for pictures).
