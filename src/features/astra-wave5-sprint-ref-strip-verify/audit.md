# Side-view audit

[Before, 42a720cb](../../../live_vs_ref_strip.png) · [After](../../../live_vs_ref_strip_after.png)

Both sheets are CPU renders. Headless Chromium and Chrome stopped on denied socket operations before they could open the build. The phone and desktop labels describe the simulated output sizes. They cannot verify the live camera, HUD, effects or frame pacing.

The audit used Flame's skinned mesh with flat colors on level ground, the Base walker or Match movement controller, the motion library and player pose layers, then the animator's boot grounding. It sampled the nearest tick to each eighth of one settled stride. The reference pictures show separate moments. Only the third launch and the 5.6 crop clearly show the forward knee and long trailing leg. Casting, camera angle and occlusion prevent a reliable reference measurement of timing, contact, elbow angles or braking.

## What changed

- **Base walk.** At 60 Hz the solver released the supporting boot near phase 0.27 and caught it again near 0.45. Measuring only frames marked held misses the movement between them. The plugin uses the solver's existing firm walking contact on the forward Base walk, keeping the calm clip and input. Average travel per measured mid-stance fell from 6.15 cm to 0.02 cm.
- **Both sprints.** The rear elbow rose about 4 cm above its shoulder. It now peaks about 1 cm below, with the hand still passing the hip. At 60 Hz the corrected elbow angles span 87–104°. The trunk previously held about 21–22° of lean. As the knees pass it now eases back to about 18°, with a compensating turn at the neck. The rear arm still looks high at full drive.
- **Flight and reach.** Both cycles already had high knee drive, visible extension and clear flight. The peak thigh angle stayed near 91° from vertical down. Peak clearance under the lower boot stayed at 24.4 cm in Base and 23.9 cm in Match. Sprint pelvis travel stayed at 11.6 and 12.4 cm. The reference cannot establish whether these heights or the launch timing match. On the historical grid at the same speeds, b00c9e1d covered 3.345 and 4.619 m per sprint stride.
- **Match braking.** The lowest pelvis height on the sampled stop rose from 59.7 to 66.3 cm. The legs solve back to the same ankle targets. The feet still finish close together. The stop and launch rows use time from input change, independent of the stride columns.

## Measurements

Each pair gives before → after. A single value applies to both at the precision shown. The 30 Hz rows cover both phone layouts. Each run used three seconds of travel after two seconds of warmup.

| Hz | Mode | m/s | m/stride | Toe reach (m) | Toe lift (m) | Slip by sole | Slip by joint |
|---:|---|---:|---:|---:|---:|---:|---:|
| 60 | Base walk | 1.60 | 1.493 | 0.452 | 0.095 → 0.100 | 11.53% → 0.05% | 2.47% → <0.01% |
| 60 | Base jog | 3.90 | 2.616 | 0.458 | 0.294 | 0.08% | 0.03% |
| 60 | Base sprint | 5.148 | 3.345 | 0.568 | 0.568 | 0.01% | 0.01% |
| 60 | Match walk | 1.60 | 1.591 | 0.484 | 0.099 | 0.02% | <0.01% |
| 60 | Match jog | 3.90 | 3.007 | 0.517 | 0.362 | 1.43% | 2.35% |
| 60 | Match sprint | 8.58 | 4.618 | 0.613 | 0.545 | 0.07% | <0.01% |
| 30 | Base walk | 1.60 | 1.493 | 0.425 → 0.452 | 0.094 → 0.096 | 2.02% → 0.24% | 4.79% → <0.01% |
| 30 | Base jog | 3.90 | 2.613 | 0.457 | 0.294 | 0.23% | 0.23% |
| 30 | Base sprint | 5.148 | 3.344 | 0.576 | 0.568 | 0.04% | 0.05% |
| 30 | Match walk | 1.60 | 1.600 | 0.485 | 0.095 | 5.59% | 5.89% |
| 30 | Match jog | 3.90 | 3.007 | 0.515 | 0.362 | 1.04% | 2.55% |
| 30 | Match sprint | 8.58 | 4.618 | 0.613 | 0.546 | 0.92% | 0.72% |

The [stride gauge](../../../tools/shots/loco-stride.cjs) measures stride from knee passes, peak reach ahead of the pelvis and lift above the standing ball joint. Slip is horizontal world travel of that joint divided by body travel through the middle half of complete contacts. Both contact definitions require forward toe speed below half body speed. The sole column uses the animator's skinned sole within 2 cm of the floor. The joint column uses the gauge's ball height within 2 cm of standing. Foot roll and sample rate affect which ticks qualify. The 30 Hz Match walk still shows drift. The contact change is confined to Base.

## Node 22 allocation checks

Run the opt-in profile with the deterministic tests.

```sh
WAVE5_PROFILE=1 npx vitest run tests/astra-wave5-sprint-ref-strip-verify.vitest.ts
```

The profile includes the drive, graph, stride and flight plugins and this plugin. It writes only the six affected joints. A separate measurement with the full skeleton writer and additional player features exceeded the 6,000-byte budget on both versions. These are median heap deltas over warmed 100-tick batches on Node 22.24.0.

| Case | Motion profile, after (B/tick) | Wider run, before (B/tick) | Wider run, after (B/tick) |
|---|---:|---:|---:|
| Base walk | 4,758 | 6,788 | 7,099 |
| Base sprint | 4,382 | 6,636 | 6,836 |
| Match sprint | 3,971 | 31,107 | 33,034 |

The wider run also mounted combat posture, inertia, cast flow, breathing, telegraphs, impact weight, locomotion polish and sprint responsiveness. Its totals vary with optimization and garbage collection. The difference between two whole runs cannot isolate the cost of one plugin.
