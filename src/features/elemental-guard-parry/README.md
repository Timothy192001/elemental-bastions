# Elemental guard and parry

Shows how a blow was met, and makes a well-timed guard worth more, in one-on-one matches (Duel, Trial, Trial 2) and in the raid
on the walkable city ("Defend"). `registry.ts` finds it by `register.ts`; nothing outside this folder knows it. It adds no
button and nothing else to the page.

| Block goes down | What is seen | What it does |
| --- | --- | --- |
| long before the blow | the shield, one ripple, a few sparks | what the game's block does |
| at most 0.18 s before | two ripples, a fan of sparks, a ring round whoever struck that closes in: the counter window | they are staggered |
| at most 0.067 s before | three ripples, brighter, more sparks | staggered for longer |

A blow that lands while the ring is there bursts it. The timing is the game's own (`src/game/guard.ts`); nothing here moves it.

| Faction | Shield |
| --- | --- |
| Flame | a barrier of fire licking up |
| Tide | ice in facets, bright along the cracks |
| Stone | a round earthen buckler of plates |
| Gale | wind turned aside in a whirl |

The colours follow the Team colours setting. The foe's guard has a shield too, in their faction's look.

## The one rule it adds

In a match the game staggers whoever strikes into a parry with a fist (0.75 s, 0.9 s for a perfect one), but whoever **threw**
their element was let off. Now they are staggered for 0.55 s, or 0.75 s for a perfect parry, and at most once in 2.5 s, through
the game's hook `stillFoes`. It works for the player only: no hook staggers the player for a throw that the foe parries.

In the raid nothing is changed. The hero's guard there (K, or its button) and its stagger are `combat-siege`'s; this only shows them.

## What it costs

Two draw calls while something shows, none otherwise; no light. Both programs are in the scene from the match's intro on, so
nothing is compiled at the first blow. At most 6 shields, 4 rings and 128 sparks, in buffers made up front. A spark is
never thinner than about three pixels of the page, so it is seen on a phone. While no guard is struck and nothing shows, the
match's report is asked for four times a second and not every frame. Fewer sparks on Low
and Medium, while frames run late, and with Reduce motion. All of it is freed with the match or the raid.

## Files

`register.ts` the plugin · `rules.ts` numbers and what a change means (pure) · `match.ts`, `raid.ts` the two fights as they are
read · `show.ts` what a met blow looks like · `looks.ts` the two meshes and their shaders.

## Limits

- Who parried is worked out from the game's counters (`guardInfo`, `botSkill`, `mixInfo`, `fightInfo`). Trial 2 does not count
  the foe's apart: there it is whoever holds a guard, and with both up it is taken for the player's.
- The raid does not say that a guard was struck: it is read from what the blow cost and from who reels.
- Not tried on a real phone, and the balance of the new stagger has not been played by a person.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/elemental-guard-parry/elemental-guard-parry.test.ts
```

`npm test` runs it through `tests/combat-impact-polish.vitest.ts`. In the built game, `npm run build` first:

```bash
PART=duel FACTION=tide OUT=/tmp/guard node src/features/elemental-guard-parry/lab/check.cjs
```

`PART=raid` for the raid, `PHONE=1` for 844x390.
