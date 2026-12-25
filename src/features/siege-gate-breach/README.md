# War Gate wear

In City Defense ("Walk your city", then "Defend") the War Gate shows what it has taken: the less health it has, the more
torn, burnt, frozen and chipped it is, and it is heard giving way. A plugin (`AGENTS.md`): nothing outside this folder was
changed, and there is no button, setting or anything else on the page.

![Tide's frost on Flame's gate, Flame's soot on Stone's, chipped turrets](preview.jpg)

| Mark | Where | When |
| --- | --- | --- |
| Splinters | the doors, along the grain; from 45% damage some split through to the yard | every raid; Gale's are long, thin cuts |
| Stone chips | the turrets beside the gate, in the city's own fresh stone | every raid |
| Scorch marks | every third mark; embers cool in 7 s | Flame attacks (Stone's city) |
| Frost cracks | every third mark | Tide attacks (Flame's city) |
| Soot | the turrets' far sides, six at most | a fire pot bursts beside the gate, in any raid |

Marks lie where the raider or ram that struck was standing, and slivers and chips fly off. Mending by any crew takes the
newest away; new blows open the same places again. The doors' marks hang on the leaves and swing with them.

## Sound

Through the raid's own `onSound`, so distance, sliders and mute hold. At 25%, 55% and 85% damage planks break along with
the attackers' own sound (fire, ice, stone or wind); each mark has a small sound, 0.7 s apart at least; past 62% the gate
groans every 5 to 9 s while a wave is fought. The ram's boom and the raid's own stage sounds are as they were.

## Files

`register.ts` the plugin, all that is in the first download · `rules.ts` pure: how many, which, where, when heard; every
number · `paint.ts` pure: the four marks, painted once into a 256 px picture · `marks.ts` how they are drawn · `bits.ts`
what flies off · `wear.ts` the wear of one raid

## How it is joined

The raid comes from the hook `cityRaid` and is only read: the gate's health, each raider's `since` (it starts again at a
blow), the fire pots, and its private clock `time` and options `o`. The leaves are found by the name `wall-defense-gate`;
if that changes, the test fails, and in the game the gate stays plain with one warning in the console.

## Cost

At most five draw calls (none for what has no marks), no light, no shader made after the raid has begun. Marks: 29 on Low,
50 on Medium, 70 on High, and 6 of soot; bits 16, 32, 48. Buffers are written only while a mark comes, cools or goes.
**Frame rates on a real phone have not been measured.**

## Limits

- From up on the ramparts the gate's face is out of sight: marks are seen from the road and the yard.
- The base siege (Attack and Defend at the War Gate) has walls of its own and is not touched.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-gate-breach/siege-gate-breach.test.ts
npm run build && FACTION=flame OUT=/tmp/gate node src/features/siege-gate-breach/lab/check.cjs   # SIZE, QUALITY
```

The test is **not in `npm test`** yet: `package.json` is not this folder's to edit (AGENTS.md).
