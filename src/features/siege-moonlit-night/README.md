# Moonlit night in a siege

A base siege (Attack and Defend at the War Gate) opens at sunset and grows dark while it is fought: the moon comes up after
about two minutes, sooner once the wall is through. The sky went dark, but the field did not: ground, walls and armies were lit
warmer and as bright as at the start, under a midnight sky. Now the field lies in cool moonlight, and the torches light it.

![After 170 s of fighting, before (left) and now: Gale's land, then Flame's](preview.jpg)

## Why

`night-lighting-polish` hands the moon to the match as a colour five times too dark and a strength five times too great (7.5),
because sun shafts and dust go by the colour alone. The light is the same. But `astra-sunlit-arena-rim` asks the strength
whether the sun is out (above 3 it is), and mixed 42% of a honey-coloured sun into it, at strength 7.5.

| Built game, Stone attacking Gale: light the shaders are given (red, green, blue) | Before | Now |
| --- | --- | --- |
| The moon at its height | 6.36 5.23 4.06 | 0.73 0.94 1.70 |
| The sunset it opens in | 6.45 4.47 2.72 | the same |

## How

Features put their hooks on the field's draw in the order of their names. This one stands round those before it: while they
look, the moon has its real colour and its real strength (1.5), which they all know to leave alone; then the same light goes on
in the two parts it came in. After the picture it is as it was found, to the last digit, for the night knows its own numbers by
that. By day and at dusk nothing is touched.

- No light, shader, texture or draw call; a few numbers a picture, nothing allocated. No button, nothing on the page.
- The moon is known by its colour (`NIGHT.moon` of `night-lighting-polish`). If that feature goes, this does nothing.
- Settings, "Day and night in your city" off: a siege stays in its sunset, as before.

## Limits

- Features that read the sun's strength between two pictures still find 7.5 at night: `daylight-cast-clarity` keeps its dark
  outlines round moves as if it were day. They are not brighter for it.
- The walkable base and the raid on it have a night of their own and are as they were.

## Files

`register.ts` the plugin · `moon.ts` the moon round a draw · test `tests/siege-moonlit-night.vitest.ts` (all five features that
lean the field's light together)

```bash
npx vitest run tests/siege-moonlit-night.vitest.ts
npm run build && FOE=gale OUT=/tmp/night node src/features/siege-moonlit-night/lab/check.cjs   # OWN, SIZE=390x844, QUALITY=low
```
