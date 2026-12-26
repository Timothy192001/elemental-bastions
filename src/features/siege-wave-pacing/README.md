# Siege wave pacing

City Defense ("Walk your city", then "Defend") comes in formations, with a breath between them. A plugin (`AGENTS.md`); nothing outside
this folder was changed.

| Wave | Formation | On the road | What helps |
| --- | --- | --- | --- |
| 1 | Skirmishers | loose, across the whole road, a rank every 5 s | pick them off early |
| 2 | Siege Push | a ram, files of guards beside it, throwers behind, at the ram's pace; squads without a ram walk as a wall | brace, break the ram on the road |
| 3 | Champion Assault | wedges behind the champion, then two rams, one by one | everything |

(The raid has three waves since `war-gate-tactics`. With five again, wave 2 is a Shield Wall and 3 and 4 are pushes.)

- **Squads.** A wave comes as an advance rank and then squad by squad. A formation keeps its lines on the road, waits for its slowest, and
  breaks up near the gate. Whoever is thrown out of line, frozen or gone to a ladder is not waited for.
- **One heavy hitter at a time.** A ram stays behind while a champion or another ram is up, 26 s at the longest, and keeps four men back to
  walk beside it. With eleven raiders on the field no further squad is sent for up to 16 s. Before this the champion, its guard and both
  rams reached the gate within a quarter of a minute of each other: a gate that had not lost a plank fell in half a minute.
- **Cues.** A far horn and a line 6 s before a wave, the formation's own horn call and its name as it sets out, a short note for each
  further squad ("A ram sets out" for one with a ram), and a falling call with the seconds of rest when a wave is beaten. No button, nothing that stays.
- **Tension** (`tension.ts`): raiders at the gate, the gate's and the garrison's losses, against what this point of the raid aims for. It
  makes a squad come at 0.7 to 1.8 times its beat and gives up to 22 s more rest (45 s at most). A road swept clean gets the next
  squad after 2.5 s.
- **Fair:** it moves time and place only. Nobody is added or left out, and nobody has more health or hits harder.

## Files

| File | What |
| --- | --- |
| `register.ts` | the plugin: finds the raid (hook `cityRaid`); all that is in the first download |
| `formations.ts`, `tension.ts` | pure: who walks where, and every number of the tension |
| `pacer.ts` | pure: drives one raid (`PACE`) |
| `horn.ts` | the calls as notes, and what blows them |
| `banner.ts` | the cue on the page (`ebwz-` CSS) |
| `show.ts` | one raid: pacer, horn, cue |

## Good to know

- `combat-siege` still decides who comes and how long the rest is; this runs after it, orders its queue and lengthens its rest.
  `upper-wall-tactics` still takes its climbers from the wave.
- Two private fields of `Raid` are read and written by name (`owed`, `until`). Without them the raid marches as it always did, and
  the cues still come. No method is laid over.
- A formation is held together by the raid's own `slow` and `drag`, renewed each frame; a longer slow is a defender's and is not touched.
- The champion's banner and horn (`siege-boss-intro`) and the banner of an order just given go before this one's.
- The horn has an AudioContext of its own, as a feature cannot reach the game's mixer. It is made at the first tap in a raid, closed
  with it, and follows Master, Effects and mute.
- Nothing is added to the 3D scene: no draw call, no light, no shader.
- `siege-champion-bosses` leads the waves between the first and the last with a champion of its own, which walks by its own rules: it is not in a formation.
- With five waves `combat-siege` calls wave 2 "Elementalists" and wave 4 "The Main Host" in its own line: that says who comes, this says
  how they march. In a raid of three its wave director rests.
- `WavePacer.update` gives back the same list each time, and makes nothing in a frame in which nobody sets out.

## Balance

The raid as it is played (`live.test.ts`): three waves, champions, trebuchets, nobody at the controls, one seed. *Defended*: crews at the
cannons, portcullis, braces, drops and traps used, but no hero in the fight.

| City | Defended, before: lowest gate | Now | Most of the gate lost in 10 s | Waves | Left alone |
| --- | --- | --- | --- | --- | --- |
| Stone | 0.48 | 0.63 | 0.12 | 22, 40, 86 s | falls in wave 3 |
| Tide | 0.24 | 0.62 | 0.09 | 26, 58, 96 s | falls in wave 3 |
| Flame | 0.70 | 0.85 | 0.05 | 15, 41, 74 s | falls in wave 3 |
| Gale | fell | 0.48 | 0.16 | 24, 64, 109 s | falls in wave 3 |

The road was never empty for longer than 0.2 s. At other frame rates (24, 30, 60) the lowest gate was 0.37, and every city held.
`balance.test.ts` plays the old raid of five waves. Nobody has played either on a phone yet; frame rates there have not been measured.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-wave-pacing/siege-wave-pacing.test.ts
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-wave-pacing/live.test.ts tide      # RAW=1: without the pacing
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-wave-pacing/balance.test.ts tide   # BASE=1 to compare
npm run build && node src/features/siege-wave-pacing/lab/check.cjs   # SIZES=390x844, NOTCH=1, OUT=<folder>
```

`npm test` plays the live raids through `tests/siege-pacing-gate-polish.vitest.ts`. `package.json` is not this folder's to edit, so the other
two are not in it until whoever merges adds them.
