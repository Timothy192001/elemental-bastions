# Pose preview (dev tool, not part of the game)

Checks the captain's poses without a browser: it skins a real GLB with the game's own `src/game/rig.ts`
maths (same bones, weights and order as `samurai.ts`), then draws flat-shaded side and front views.

```bash
mkdir -p /tmp/poses
node --experimental-strip-types tools/pose-preview/pose-dump.ts "$PWD/src/game/rig.ts" public/models/Fire_Male_01_samurai.glb /tmp/poses
python3 tools/pose-preview/pose-render.py /tmp/poses poses.png all          # or a comma list of name prefixes, e.g. slam,sweep
```

`pose-render.py` needs numpy and matplotlib. Each pose is also saved as raw float32 xyz in
`<outdir>/<name>.bin`, so checks such as "does any vertex go below the ground (y < 0)" take a few
lines of numpy. Edit the pose list near the bottom of `pose-dump.ts` to add poses.
