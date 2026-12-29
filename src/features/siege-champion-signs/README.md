# Siege champion signs

A siege's champion shows the ground it is about to strike. That sign was a sheet of light, and a white-out over
hero and champion in the moment of the blow. Now the ground itself gives way.

![Before (left) and now: Tide's slam as it is told, and as it lands](preview.jpg)

In that moment 14.6% of the 844x390 picture was near white (the HUD's letters and all); now it is 2.8%.

| | Told | Struck, and the six seconds after |
| --- | --- | --- |
| **Tide** | freezes over in ferns | the ice cracks |
| **Stone** | splits into slabs | the cracks gape |
| **Flame** | chars, embers in the cracks | they burn down |
| **Gale** | the dust is drawn round, or blown along a wedge | it settles |

- **It still tells the time.** The ground gives way from where the blow starts outward and reaches the line as it lands. The line is
  slim and sharp: outside it nobody is struck. In the last third it beats.
- **Lit like the ground round it**: sun, shade, night and fog. Only the line and the cracks shine by themselves.
- **A road** (Tide's Rime Fissure) was a ladder of bright boxes; the lines across it are faint now, so it reads as one road.
- **Looks only.** Zones, clock, damage and reach are the champion's own, and so are the flames, spikes and rocks of a blow. No
  button, nothing on the HUD.
- Reduce motion: what drifts goes at a fifth of its speed; what tells the time is the same.
- Where: the champion of Attack and Defend at the War Gate, and the one of the raid on the walkable city.

## How

`BossGroundFx` (`src/bases/city-expansion/faction-siege-bosses/`) keeps its mesh, its zones and its clock; `ground.ts` puts another
material on that mesh, in the champion's first `update`. That one is in its constructor, before anything is compiled, so the new
program is made behind the loading screen. The champion's file and this one are fetched at the same time: a champion who comes first is
dressed and compiled as soon as this one is there (`LATE=1` in the check). The same number of draw calls and triangles.

`register.ts` the plugin · `rules.ts` every number · `shader.ts` the ground · `ground.ts` lays it over a champion's and gives the old one
back. If something in there has changed, a champion keeps its old ground, and the test fails.

## Checks

```bash
npx vitest run tests/siege-champion-signs.vitest.ts   # in `npm test`
npm run build && FOE=tide OUT=<folder> node src/features/siege-champion-signs/lab/check.cjs   # SIZE=390x844, QUALITY=low, LATE=1
```

By itself (dev server): `/src/features/siege-champion-signs/lab/`, `?before`, `?night`, `?ground=stone`, `?row=0..3&col=0..5` from near.

## Limits

- Frame rates on a real phone have not been measured. The shader looks at the noise picture four to eight times a pixel.
- Trebuchets' marks (`siege-strike-marks`) and traps have looks of their own and are as they were.
