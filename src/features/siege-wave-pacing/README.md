# Siege wave pacing

City Defense ("Walk your city", then "Defend") comes in formations, with a breath between them. A plugin (`AGENTS.md`); nothing outside
this folder was changed.

| Wave | Formation | On the road | What helps |
| --- | --- | --- | --- |
| 1 | Skirmishers | loose, across the whole road, a rank every 5 s | pick them off early |
| 2 | Shield Wall | two ranks shoulder to shoulder, throwers behind the shields, 2.3 m/s | cannons strike many at once |
| 3, 4 | Siege Push | a ram, files of guards beside it, throwers behind, at the ram's pace; squads without a ram walk as a wall | brace, break the ram on the road |
| 5 | Champion Assault | wedges behind the champion | everything |

- **Squads.** A wave comes as an advance rank and then squad by squad. A formation keeps its lines on the road, waits for its slowest, and
  breaks up near the gate. Whoever is thrown out of line, frozen or gone to a ladder is not waited for.
- **Cues.** A far horn and a line 6 s before a wave, the formation's own horn call and its name as it sets out, a short note for each
  further squad, and a falling call with the seconds of rest when a wave is beaten. No button, nothing that stays.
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
- `siege-champion-bosses` leads waves 2 to 4 with a champion of its own, which walks by its own rules: it is not in a formation.
- `combat-siege` calls wave 2 "Elementalists" and wave 4 "The Main Host" in its own line: that says who comes, this says how they march.

## Balance

Whole raids without a picture, one seed each, before → with this feature. Gate: its lowest share in a city well defended (it held every time).
Alone: the wave in which a city nobody defends falls.

| City | Gate, with `combat-siege` and `siege-champion-bosses` | Alone | Gate, raid by itself | Alone |
| --- | --- | --- | --- | --- |
| Stone | 0.47 → 0.51 | 4 → 4 | 0.82 → 1.00 | 2 → 2 |
| Tide | 0.42 → 0.73 | 4 → 3 | 0.99 → 1.00 | 2 → 2 |
| Flame | 0.59 → 0.82 | 4 → 4 | 0.94 → 0.96 | 2 → 4 |
| Gale | 0.12 → 0.13 | 3 → 3 | 0.16 → 0.32 | 2 → 2 |

Gale is close, as it was before. Nobody has played it on a phone yet; frame rates there have not been measured.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-wave-pacing/siege-wave-pacing.test.ts
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-wave-pacing/balance.test.ts tide   # BASE=1 to compare
npm run build && node src/features/siege-wave-pacing/lab/check.cjs   # SIZES=390x844, NOTCH=1, OUT=<folder>
```

`package.json` is not this folder's to edit, so the two tests are not in `npm test` until whoever merges adds them.
