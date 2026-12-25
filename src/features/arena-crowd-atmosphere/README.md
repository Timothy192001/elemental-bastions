# Arena crowd

The Duel's court has an audience: four timber stands between its ways in, one for each faction, full of supporters who get up
for a big blow and go wild over a knockout; pennants in the wind and in their hands; and a plume of dust where a heavy blow
lands. `registry.ts` finds it by `register.ts`; nothing outside this folder knows it. No page elements, no buttons, no CSS
prefix, nothing stored.

## Who does what

| Happens | The striker's side | The other side | The two others |
| --- | --- | --- | --- |
| a round begins | claps | claps | clap |
| a big blow: 10% of the whole health or more, 4.5% after a heavy, held-back or surging move | up, clapping; fists in the air for the biggest | heads down, hands to the head | up, a little less |
| a knockout | on their feet for 5.5 s, and a wave runs twice round the court | slump | cheer |
| a round won on time | cheer | slump | clap |

The longer the player held a move back (`src/game/hold-charge.ts`), the louder its hit is cheered; from a 30% charge on it also
kicks up dust at their own feet as it goes off, hit or miss.

In a team duel (2 against 2, 3 against 3) every fall is a big blow, and the wave runs when a whole side is down. The Dojo's
dummy is cheered on like anybody else.

Everybody starts in their own time and most sit down again after some three seconds. About one in seven sits among another
faction's supporters. Reduce motion: they hop, sway and wave a quarter as much, and no wave runs.

## What it costs

- **Three draw calls, four while dust hangs** (one each for stands, crowd, pennants and dust). None is drawn again for
  shadows; no light is added.
- 340 / 540 / 760 spectators on Low / Medium / High. Another tier draws fewer of the same instances and compiles nothing.
- A frame writes a few uniforms. Sitting, getting up, clapping and the cloth are worked out in the vertex shader; a puff of
  dust is sent to the card once, when it is thrown. Less dust while frames run late (`LOAD_SHED`).
- All of it is made behind the loading screen, shaders too, and freed when the match is left.

## Files

`register.ts` the plugin · `rules.ts` the stands' plan, places, what a big blow is, the mood (pure) · `watch.ts` reads the duel
through hooks, `teams.ts` a team duel · `feeling.ts` what the mood does to a body, one piece of GLSL for crowd and pennants · `crowd.ts`,
`pennants.ts`, `stands.ts`, `dust.ts` one mesh each · `dust-pool.ts` the plumes (pure)

## Limits

- The Duel only (the Dojo's practice too). Trial and Trial 2 have grounds of their own with walls and water where stands
  would be, and in Last Stand the horde comes through there.
- A blow is read from health lost: one that is blocked or parried raises nobody. Any heavy move in the last 2.4 s counts as
  the one behind it.
- No sound: a feature cannot reach the game's mixer.
- The stands are not solid. The Duel's ring (22 m) keeps fighters 11 m away from them.
- Where a ruined house stands behind (south-east) the stand has fewer rows.
- Not tried on a real phone.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/arena-crowd-atmosphere/arena-crowd-atmosphere.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. In the built game, `npm run build` first:

```bash
OUT=/tmp/crowd node src/features/arena-crowd-atmosphere/lab/check.cjs
```

`PART=blow` or `PART=ko` for half of it, `PART=team` for a 3v3, `PHONE=1`, `UPRIGHT=1`, `QUALITY`, `TIME`, `ELEMENT`, `FOE`.
