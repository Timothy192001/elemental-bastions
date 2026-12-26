# Timed dodge and counter

Dodge just before a blow would have landed, and your next blow hits 40% harder. In the Arena (mode `duel`: 1v1, 2v2, 3v3), the
Trial and the sieges (Bastion Siege and the War Gate's, Combat Depth, Fortress Siege). No button and nothing on the page: the
Dodge that is there already does it. `registry.ts` finds the feature by `register.ts`; no other file knows it.

| | |
| --- | --- |
| Timed | the blow comes in within 0.22 s of the press, and does not land |
| Mashed | a dodge pressed within 1.3 s of one that slipped nothing is a plain dodge. One that came too late for a blow is no mashing: the next is read |
| Seen | dust thrown back from the feet, against the way of the dodge; a ring of light at the feet that runs out like a clock |
| Heard | the game's own short chime |
| Worth | 1.5 s: the first blow or element move that lands hits for 1.4, with everything else of it that lands within 0.25 s |

A blow caught on a guard, or thrown at a wall, tower or core, does not use the counter up. Every number is in `rules.ts`.

## How it knows

- **The strike found the player and could not touch them.** The game asks the runner's `untouched` just as a blow is about to
  land, and only then (`hurtFighter`, and the base siege's `hurtHero`). That covers shots, moves and a siege's soldiers.
- **The dodge carried them clear of it.** Such a blow never gets that far, so `incoming.ts` notes whose blow was on its way
  as the dodge was pressed (in reach, facing the player; heavies and perils by their glint) and watches it come down. One
  that is broken off, or stunned out of, counts for nothing.

Where the new fighting is on, the game has a counter of its own for the last 0.12 s: 50% and 30 Balance on the next blow of the
hand, for 0.8 s. It now lasts as long as ours, and the two are worth the better one, not both.

## What it costs

One draw call while the ring shows, none otherwise; no light; its program is made in the intro. The dust is the game's `plumes`.
Fewer puffs and no pulse with Reduce motion. The motion graph with this at work in every tick stays under 6,000 bytes a tick.

## Limits

- The player's only: the computer's fighters do not get it.
- Not in Trial 2 (rules of its own), Online 1v1, Conquest or Last Stand, nor in the walkable city's Defend.
- In a siege, soldiers strike without a wind-up, so there a timed dodge is partly luck in a crowd.
- In Fortress Siege the foot soldiers' swords do not ask `untouched`, so only the garrison's fighters can be slipped.
- Played by scripts, not yet by a person; not tried on a real phone.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/combat-dodge-counter/combat-dodge-counter.test.ts
```

`tests/combat-dodge-counter.vitest.ts` runs it in `npm test`. In the built game (`npm run build` first):

```bash
MODE=duel N=1 SIDE=water VIEW=844x390 OUT=/tmp/dodge node src/features/combat-dodge-counter/lab/check.cjs
```

`MODE=siege` for the War Gate's siege, `N=2` and `N=3` for team fights.
