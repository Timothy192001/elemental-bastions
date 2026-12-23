# Hit reactions, knockback and get-ups

How a struck captain answers a blow, in every mode and in every outfit. All of it is in this folder; `src/game/game.ts` has
an import and two one-line hooks (`animateWithReactions` in place of `animator.update`, `gettingUpSafely` in `hurtFighter`).

| Tier | When (the game's own rules) | What the body does | Time |
| --- | --- | --- | --- |
| light | any clean hit | chest recoils, head snaps after it and back past it, elbows close into the guard | 0.18 s |
| medium | a stagger, or a blow of `hitWeight` 1 and up | weight over the heels, a foot slides back, arms out for balance | 0.35 s |
| launch | a stagger of `hitWeight` 1.6 and up | off the ground arched, down, a bounce, a low skid | 0.75 s |
| down | a knockdown | thrown on the back, a bounce, then a kip-up or a roll over the shoulder | `downTime()`, 1.5 s |

These are the times of the movement. How long somebody is stopped is still `hurt.ts` and `react.ts`; the one rule this adds is
that a fighter getting up cannot be hit for the first 0.4 s of it.

Elements: **Flame** jerks the shoulders away and pulls the arms in, **Tide** pushes into a long low slide, **Stone** barely
lifts but bounces hard, **Gale** carries high and turns the body once round. Stone's knockdowns end in a roll, Gale's in a
kip-up, the others take turns.

- `config.ts` every number: tiers, accents, joint limits
- `machine.ts` which reaction, its clock, phases and beats (pure)
- `pose.ts` what it adds to the body each moment (pure)
- `limits.ts` the elbow and knee sums (pure)
- `body.ts` puts that on the bones over the clip that plays, and takes it off before the next frame. Elbows stay between 8
  and 142 degrees and knees between 5 and 138 while a reaction runs, and always fold their own way
- `dust.ts` ground dust and element particles, from the game's pools
- `index.ts` reads the game's `CaptainState`, picks the recorded clip under a reaction, ties the above together

The falls, the kip-up and the back-roll are the motion library's recorded clips; a body without that library keeps its own
fall and get-up, with the same layer over it.

Test: `node --experimental-strip-types src/combat/hit-reactions/hit-reactions.test.ts` (part of `npm test`, as `pretest`).
