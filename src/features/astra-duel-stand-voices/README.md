# Duel stand voices

The Duel's crowd (`arena-crowd-atmosphere`) gets up for a big blow and slumps when its side is hurt. Now it is heard doing
so, from where it sits: the striker's stand roars from its loudest section, and a moment later the losing side's section
answers with a groan, quieter. A knockout roars from both ends of the winners' stand. `registry.ts` finds it by
`register.ts`; no button, nothing on the page, nothing drawn, nothing stored, no game file edited.

## How it is heard

| Happens | Heard |
| --- | --- |
| a big blow (the crowd's own rule: 10% of the health, less after a heavy or charged move) | the striker's stand: one roar, at its loudest section |
| the same | 0.18 s later the stand of the one struck: one groan, at its section whose heads went down most, never louder than 55% of the roar where the player stands |
| a knockout | the winners' roar from two sections 0.07 s apart, at least 0.42 rad (some 14 m) apart in the stand; the losers' groan |
| a round won on time | as a big blow |
| a round begins, a draw | nothing: they clap (the game plays its drums) |
| the stand stays up (a knockout keeps them up 5.5 s, the wave runs twice round) | nothing more |

- **The game's own sound.** The voices are `AudioBus.event('cheer' | 'groan', at)`, the positional crowd voices the
  sieges use: the game's one AudioContext, its Voices bus and slider, its mute and its limiter, its distance falloff, its
  muffling behind hills, and its left/right by the camera's yaw. Nothing of ours is in the signal path. The bus is found
  through the `audioDebug` hook, as `combat-impact-polish` finds it.
- **Where.** Each section is a bay of the stands (`layBays`, seated by `seatPeople` exactly as the crowd seats them). A
  section's loudness is the sum over the people that came (the quality tier: 340 / 540 / 760) of how much their own side
  feels, fuller the more they are up as the crowd's shader shows them; guests of another faction count for their own. The
  voice comes from the loudness-weighted middle of the heads of the loudest section of that side's stand.
- **When.** The crowd's mood eases toward what each stand feels (`CrowdMood.update`, rate `MOOD.quick`). From how far the
  mood moved in one frame comes what it is going for, in the very frame the blow is told: the roar starts as the first
  rows begin to rise, not after they are up. A voice is raised when that target jumps by 0.3 (a groan 0.26), never while
  the mood climbs after it, so a reaction that is held, a wave, or a mood that dies away is never heard twice.
- **How often.** A stand roars or groans at most once in 1.8 s (a knockout straight after a big blow from the same stand
  is roared at all the same), any stand roars at most once in 0.45 s. The crowd recording lasts 7 s (a groan, played
  slower, 8.6 s) and the game plays at most four of it at once; ours share those four. A roar leaves one free for a
  knockout, an answer leaves one more for the next exchange's roar, a knockout takes what there is: roar, answer, then the
  stand's other end. Big blows 10 s apart are all roared and answered; 4 s apart every roar is heard and every other
  answer.
- **The quieter answer.** If the losing stand is nearer the player than the winners', its groan is moved further off along
  the same line from the ear (same side, duller and quieter), until the game's falloff puts it at no more than 55% of the
  roar.
- **Not heard:** outside a Duel; before the fight and on the end screen (an answer that was still to come is dropped);
  while paused (the crowd is still, and what is owed waits); muted, with Voices or Master at nothing, or while the sound
  clock is stopped (before the first tap: voices started then would all come at once later); with nobody in the stands
  (the crowd feature off, or another field).

## What it costs

- A frame reads eight numbers of the mood and compares them: no allocation (`tests/astra-duel-stand-voices.vitest.ts`
  measures the whole plugin under 400 bytes a tick, with blows every 0.8 s). The sections are weighed only when a voice
  is raised (up to 760 people, under 0.1 ms).
- Laying out the sections once a court is built: about 10 ms, at the start of a match.
- No draw call, no light, no shader, no node of its own.

## Files

`register.ts` the plugin · `rules.ts` sections, the director and the quieter answer (pure) · `sink.ts` the game's bus as a
sink · `lab/check.cjs` the built game, its sound graph tapped

## Limits

- The game's crowd recording is one 7 s take of a shouting crowd (three of them), played at the game's level for a cheer
  (0.3) and for a groan (0.24, lower and duller): a bigger blow is not a louder roar, only one that comes from more of
  the stand on a knockout.
- A voice keeps the side it started on: the camera turning while it sounds does not move it. The next one is placed anew.
- The answer that is moved further off is no longer where its section is, only in its direction.
- The coliseum's upper tier (`arena-coliseum-v2`) is not counted: it feels what the lower rows feel.
- Not tried on a real phone.

## Checks

```bash
npx vitest run tests/astra-duel-stand-voices.vitest.ts
```

In the built game, `npm run build` first:

```bash
OUT=/tmp/stand-voices node src/features/astra-duel-stand-voices/lab/check.cjs
```

`PHONE=1` (844x390) or `UPRIGHT=1` (390x844).
