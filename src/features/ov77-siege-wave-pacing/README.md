# Siege recovery windows (OV-77)

In the raid on the walkable city ("Walk your city", then "Defend") the count to the next wave stands still while what the
last wave broke is being put right. A plugin (`AGENTS.md`): nothing outside this folder was changed, and there is no button.

| | |
| --- | --- |
| Held for | a building on fire; the gate under 60%; the hero under 60% |
| When | once a rest, as the count reaches 8 s: before the horns, which blow at 6 s |
| How long | until all of that is well again, 12 s at the most, and never past 50 s of rest in all |
| Call the wave (N) | goes before it at once |
| Said | once, in the raid's own cue: "The road stays quiet. Time to mend the gate. Call the wave when you are ready." |

It moves seconds only. It never shortens a rest, never touches the first muster or a wave, and changes nobody's health or number.

## Who paces what

- **Within a wave, and how long a rest is meant to be:** `siege-wave-pacing` (squads, formations, horns). It settles a rest once,
  as the wave falls, and does not look again. This feature looks at what is left to do when that rest is nearly over.
- **Who comes:** `combat-siege` and `war-gate-tactics`.
- **The War Gate's sieges:** `siege-pacing-summary` and `war-gate-tactics`; not touched here.

## Files

`rules.ts` pure: `WINDOW` (every number), `RecoveryDirector` · `register.ts` finds the raid (hook `cityRaid`), reads the gate,
the fires and the hero · the cue is `CueBanner` of `siege-wave-pacing`, loaded with the first raid. Of the raid only `left` is
written. Its time is the raid's own, so nothing is counted while it is paused.

## Balance

Whole raids with nobody at the controls (`lab/balance.ts`, one seed). *Defended*: cannons, portcullis, braces, drops and traps.

| City | Defended | Left alone: gate as wave 3 sets out | its last rest | ends |
| --- | --- | --- | --- | --- |
| Stone | the same to the second | 0.53 -> 0.75 | 21 -> 33 s | falls in wave 3, as before |
| Tide | the same | 0.46 -> 0.75 | 22 -> 34 s | falls in wave 3, as before |
| Flame | the same | 0.75, not held | 19 s | falls in wave 3, as before |
| Gale | the same | 0.51 -> 0.54 (three fires first: the crews reach the gate only as the horns blow) | 21 -> 33 s | falls in wave 3, as before |

So it helps who is in trouble and does not decide the raid. These raids have no hero in the fight, and nobody has played it on a phone.

## Checks

```bash
npx vitest run tests/ov77-siege-wave-pacing.vitest.ts   # in npm test
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/ov77-siege-wave-pacing/lab/balance.ts tide
npm run build && SIZE=390x844 OUT=<folder> node src/features/ov77-siege-wave-pacing/lab/check.cjs   # SIZE=844x390
```
