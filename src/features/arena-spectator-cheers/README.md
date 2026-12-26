# Arena spectator cheers

The Arena's stands cheer the player on (mode `duel` on the Ruined Plain: 1v1, 2v2 and 3v3). `registry.ts` finds the feature by
`register.ts`; no other file knows it. No button, nothing on the page, no CSS prefix, nothing stored.

| Cheered | How big with no row behind it | How it is known |
| --- | --- | --- |
| a row of 4, 8, 12, 16, 20, then every 10 hits | 0.30 | the game's own count of hits in a row (`combo-count.ts`), as it is drawn |
| a parry | 0.36 | the player's own count of parries |
| a perfect parry | 0.55 | ... and the fight's event for it |
| the last blow of a chain, an Ending Strike | 0.45 | the count's finisher, the fight's event |
| a knockout | 0.90 | the duel's score, with the foe down |

The row adds up to 0.5 more (a third of it at five hits, most of it at twenty), and nothing passes 1. Every number is in `rules.ts`.

- **Flags.** Great ones come up along the walkway between the two tiers and are waved. The player's side waves highest, those who
  back neither a little lower, the other side not at all. After a knockout they go with the crowd's wave.
- **Petals and sparks** fly from the upper ring, where the player is looking, and come down over the seats, never the court.
- **The crowd gets up**, for parries too: `arena-crowd-atmosphere` is told, and `arena-coliseum-v2` feels the same mood.
- **A cheer** swells and dies away: a made-up crowd (`sound.ts`, no recording), louder and brighter with the size.

## What it costs

- Two draw calls while they cheer, none while they do not. 12 / 20 / 28 flags, at most 64 / 120 / 180 pieces a burst on Low /
  Medium / High, 480 in the air at once; fewer while frames run late.
- No light. Both shaders are made behind the loading screen. A burst is sent to the card once, when it is thrown.
- The cheer is made once a visit, one piece a frame, some forty of them.
- Memory: the motion graph with the plugin at work in every tick stays under 6,000 bytes a tick (the test measures it: about
  4,900, some 400 of them the plugin's).

Reduce motion: the flags wave a quarter as much, two fifths of the petals, no wave.

## Files

`register.ts` the plugin · `rules.ts` what is cheered and how loud (pure) · `petals.ts` their flight (pure) · `bursts.ts` draws
them · `flags.ts` · `sound.ts`

## Limits

- The Arena's court only: the other modes have no stands.
- The sound is on the Ambience slider, under the game's mute and limiter. It was measured, not judged by ear.
- An ally's blows in a team fight are not cheered here, only the player's.
- Not tried on a real phone.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/arena-spectator-cheers/arena-spectator-cheers.test.ts
```

`tests/arena-spectator-cheers.vitest.ts` runs it in `npm test`. In the built game (`npm run build` first):

```bash
SCREEN=844x390 QUALITY=medium OUT=/tmp/cheers node src/features/arena-spectator-cheers/lab/check.cjs
```

`SCREEN=390x844` upright, `TIME`, `PARRY=0` without the parry.
