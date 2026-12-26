# Siege boss intro

The attackers' champion arrives in the last wave of City Defense ("Walk your city", then "Defend"). A plugin (`AGENTS.md`);
nothing outside this folder was changed.

- **Banner**, 2.5 seconds: its name and title over its faction's crest, while it strides in and cannot be hurt yet.
- **Horn**: one call a faction, made with Web Audio while it sounds. No files.
- **Health bar** with phases: I The Assault, II Enraged (half its health; names the attack it kept back), III Faltering
  (a fifth). Also what it winds up, with the time left, and "Stance broken: strike!".

It takes the place of the champion's own bar (`ebsb-`), which upright lay over the row of view buttons.

## Files

| File | What |
| --- | --- |
| `register.ts` | the plugin: finds the raid (hook `cityRaid`); all that is in the first download |
| `champion.ts` | finds the champion's fight through `combat-siege`'s `running()`, by path |
| `rules.ts` | pure: `INTRO` (every number), phases, the line under the bar |
| `horn.ts` | the four calls as notes, and what blows them |
| `show.ts` | one raid's champion, from horn to fall |
| `page.ts`, `styles.ts` | the page (`ebbi-` CSS) |

## Good to know

- The champion and its rules are `combat-siege`'s and `faction-siege-bosses`'. Phase III is only told: nothing about the
  champion changes there. If `combat-siege` is gone or changes what is read, this feature stays silent and the old bar shows.
- While the banner stands, the raid's own lines (wave note, orders' banner) are hidden; under the bar they move down 68 px.
- The horn shares one AudioContext with the raid's other horns (`war-gate-army-orders/horn-air.ts`), for the game's cannot be reached. It is made at the first tap in a raid and closed
  with it, and follows Master, Effects and mute. Without a tap it stays silent, never late.
- It adds nothing to the 3D scene: no draw call, no light, no shader. The banner moves by transform and opacity only. With
  Reduce motion it stands still.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-boss-intro/siege-boss-intro.test.ts
npm run build && SIZE=390x844 node src/features/siege-boss-intro/lab/check.cjs   # NOTCH=1, FACTION, OUT=<folder>
HORN=1 node src/features/siege-boss-intro/lab/check.cjs                          # the four horns, rendered and measured
```
