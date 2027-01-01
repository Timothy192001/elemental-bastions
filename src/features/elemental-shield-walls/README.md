# Elemental shield walls

Order your defenders to **Hold Line** in the Orders drawer and they raise a short wall of their
element in front of themselves. It is translucent, in the faction's colour, stops a few things that
are thrown at them and fades. There is no new button: the Hold Line tile says how long the walls
stand and how long until the next ones, with a thin bar at its foot.

| | Base siege, defending | "Defend" in the walkable city |
| --- | --- | --- |
| Who raises one | each standing defending squad, and carries it along, also up on the ramparts | the garrison: three walls along the front battlements |
| What it stops | squad bolts, bolts at the hero, cannon volleys that cross it | fire pots that cross it |
| Key | 2, the drawer's own | 2, the drawer's own |

Every number is in `rules.ts` (`WALL`): up for 8 s, five stops each, a new call 26 s after the last.
A Hold Line in between is still an order, it only raises no walls. The rules are the same for all
four factions; only the look differs (Stone's courses, Tide's ripples, Flame's tongues, Gale's
streaks).

## Files

- `rules.ts` (pure): how walls rise, take hits, break and fade; the words on the tile.
- `siege.ts`, `raid.ts` (pure): the walls in each of the two fights.
- `look.ts`: all walls in one draw call, no lights; there from the start of the fight, so nothing compiles later.
- `tile.ts`: the Hold Line tile's second line and bar (`ebes-`).
- `register.ts`: the plugin.

## Checks

- `elemental-shield-walls.test.ts` (run by `tests/elemental-shield-walls.vitest.ts`), with the motion
  graph's memory a tick measured while the walls stand.
- `lab/check.cjs`: the built game by finger and key (`PART=defend` / `raid` / `attack`, `SIZE`, `EL`, `OUT`).

## Limits

- Only for whoever defends: storming a base, Hold Line is as it was.
- Trebuchet boulders fly over the walls. In the raid the two ends of the front wall are not covered.
- It finds the tile by `.ebod-tile[data-id=hold]` (`orders-drawer`); renamed there, no walls come up.
- Tried in an emulated phone browser, not on a real phone.
