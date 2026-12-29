# Stairs up the besieged wall

A base siege (Attack and Defend at the War Gate) lifts a garrison's man as he nears the front wall, wherever that is: he ran up to
it through the empty air. A squad is also deeper than the walk is wide, so whoever had no room on it stood in the air behind it,
for the whole siege. Now there is a flight of stairs on either side of the gate, and a place on the walk for everybody.

| | Before | Now |
| --- | --- | --- |
| **The way up** | through the air, anywhere along the wall | by the stairs, two abreast, waiting their turn at the foot |
| **On the wall** | four of a squad of five on nothing, up to 2.5 m behind it | at the battlements, a second row behind the first |
| **The way down** | through the air | by the stairs, then by the gate after the others |
| **Shots** | from where the siege has a man | from where he is seen |

- The towers of the wall stand in its walk: at that height they now have doors, and whoever goes on along the wall goes through.
- Both flights are solid for the player's hero (soldiers know nothing of them). A flight goes with its part of the wall.
- **Only looks.** The siege's own places, blows, health and orders are untouched; the test plays the same siege with and without
  and compares. A man is seen to arrive some seconds after the siege has him there, for the way by the stairs is longer.
- No button, nothing on the page. Inside the walls (after a breach) the siege draws everybody itself, and only the stairs remain.

## Files

`register.ts` the plugin · `rules.ts` pure: where stairs, places and doors are, and the way round by the gate · `siege.ts` pure: one
siege's garrison under way (`WallStairs`, by `joinSieges`) · `looks.ts` the stairs: a mesh a side, in the material of the siege's
walls, so no shader is made · `lab/check.cjs` the built game

It lays itself over `SiegeMatch.figures` and only adds the way from a man's place in the siege to where he is seen, so what
others do to the same figures stays. It asks `Stage3.prototype.circles` for the hero's sake, as nothing else tells the game what
is solid. The wall's two colours are copied from `TONES` in `siege-world.ts`, which does not hand them out.

## Checks

```bash
VERBOSE=1 npx vitest run tests/siege-wall-stairs.vitest.ts   # in `npm test`; prints the share of time in the air
npm run build && OUT=<folder> node src/features/siege-wall-stairs/lab/check.cjs   # EL=tide FOE=gale SIZE=390x844 Q=low
```

About 0.8 KB of garbage a tick. Frame rates on a real phone have not been measured.
