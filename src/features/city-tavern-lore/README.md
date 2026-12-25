# The Chronicle

A tavern's notice board on the gate road of the walkable city, a few steps from where one arrives. Walk up and tap the
prompt (or press E, or the controller's button): the camera steps to the board and the reading sheet opens beside it.

Four chapters, **Flame, Tide, Stone and Gale**, of four short tales each, all written for this game. It opens at the city's
own chapter, at the first page that is new; every page can be read in every city, as often as one likes.

| Found | Coins |
| --- | --- |
| a page, once | 5 |
| the last page of a chapter | 10 more |
| all sixteen | 120 in all |

Coins are the one wallet of `src/progression`. A claimed page gets a gold seal on the board itself. The numbers are a first
setting and stand in `lore.ts` (`REWARD`).

## Files

| File | What |
| --- | --- |
| `register.ts` | the plugin: the sheet, keys, controller, camera, the purse |
| `lore.ts` | pure: every page and reward, and where the Chronicle opens |
| `book.ts` | what is found (`elemental-bases-chronicle-v1`), kept first and paid after |
| `place.ts` | pure: where the board stands, its collider, prompt and camera |
| `city.ts` | the board in one visit to the city |
| `board.ts` | its shape and the painted sheets |
| `sheet.ts` / `styles.ts` | the reading sheet (`eblr-`) |

**Another page**: add a line to `TALES` with an id that was never used before. The board has room for four seals a chapter;
the test holds the length to what a phone held sideways shows without scrolling.

It stands at (7, 16.6), free in both views of all four cities. Three draw calls, under 2,600 triangles, no light, nothing
allocated per frame; it is built behind the city's loading screen.

## Limits

- The city gives out neither its scene nor its walker, so `BaseWalker`, `Interactions` and `BaseHero` are wrapped while the
  plugin is mounted, and only pass on for everybody else. The board appears with the hero: no hero body, no board.
- It is not in other players' bases, not in the yard that is defended, and not on the city's map, strip or signposts.
- What is found stays on the device: it is not in Stage 4's backup codes. Where nothing can be stored, nothing is paid.

## Checks

    node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/city-tavern-lore/city-tavern-lore.test.ts
    FACTION=tide PHONE=up OUT=/tmp/pics node src/features/city-tavern-lore/lab/check.cjs    # `npm run dev` first; PHONE=1 is sideways

The test is not in `npm test` yet: `package.json` is not this folder's to edit (AGENTS.md).
