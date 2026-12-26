# The one-player loop on a phone

Menu, base, Arena (1v1 / 2v2 / 3v3), War Gate (Attack, Defend), stone and wings, base again: it has to hold when the phone
is locked, called away, or takes the page's pictures at the worst moment. Nothing is added to the page.

## What it mends

A phone short of memory takes a page's WebGL pictures, most of all while it is locked. The match gets its own back from
three.js (see below). The walkable base cannot: it closes, and the player stood in the main menu, out of a raid on the walls too.
Now the base opens again as soon as the page is seen (`reopen.ts`):

- only for a base whose picture was *taken*. One that was left gives its picture back as well, but is off the page by then
- one frame after it closed, never at once: other features tidy up in their first frame outside, and a base opened before
  that runs into draw hooks wrapped round themselves
- under one of the base's screens: once that is closed
- never when the player is somewhere else by then
- tried four times within 4 s if the phone refuses, and at most three times a minute; after that the main menu stays. Only a
  base that is really opened again counts, not a picture lost on the way into a fight

A raid that was on is over, unpaid.

**The match field** (`picture.ts`). three.js draws on with a picture that was given back, but the sky's light was painted on
the card itself and is not there any more: every fighter stayed dark. It is painted again (the hook `timeOfDay`), under the
base only once the field is seen. A fight without a picture is paused. If none has come back after 5 s on the screen, the
pause menu's line says so, and the page is loaded anew as soon as no fight or raid is on. The fighter in the main menu, the
designer, the dojo and the stations has its light from `src/game/room-light.ts`, which does the same. A frame drawn after
the picture was taken, but before the browser told of it, threw in three.js, and so did
a base that closed while its shaders were made ready: `src/game/steady-renderer.ts`.

**A new build behind an open page** (`src/live-update.ts`, started in `src/main.ts`). When another service worker takes over,
or a part of the build cannot be loaded, the page is loaded anew: at once behind the loading screen, else at the main menu
once it has been there for 0.4 s. This feature tells it what is on the screen. It waits through every match, the base, a
visit, a loading match, an open dialog (an online duel is one, while the game says `menu`), a hidden or offline page.

- `sessionStorage` `eb_live_reload` holds when it last happened: not again within a minute, at most three times an hour.
  What the guard turns down is dropped, not put off, so a part that stays missing is no slow loop. No storage: no reload.
- a first visit's worker is of the same build and is no reason.

## What holds it

- `tests/one-player-loop.vitest.ts` (`npm test`): every fight from the base's screen and from the walk, won, lost, drawn
  and left; stone, wings, army cap and the yard's tiers over a reload; nonsense numbers; a locked phone; the rules above;
  and the plain node tests of the loop's features, which nothing ran before.
- `tests/core-loop-transitions.vitest.ts` (`npm test`): this feature and the three that keep the campaign (`campaign-flow`,
  `campaign-progression-flow`, `siege-campaign-progress`) run together through many rounds in one visit: every win kept once
  and paid once, no panel, listener or wrapped method left over.
- `lab/check.cjs` in the built game: a stand-in phone that is locked and robbed of its pictures while loading, in the base,
  on the walls, in matches and on end screens. PASS / FAIL. `PART`, `SIZE`, `JOBS`, `OUT`: see its head.
- `tests/sw-live-reload.vitest.ts` (`npm test`): the wait, the guard, missing parts, the picture.
- `lab/live.cjs` in the built game, with its real service worker: a build shipped at the menu and in a duel, a part taken
  off the server, the field's picture taken, given back and kept.
- `lab/rounds.cjs` in the built game: the War Gate's campaign twice round in one visit, and a duel restarted after a victory.
