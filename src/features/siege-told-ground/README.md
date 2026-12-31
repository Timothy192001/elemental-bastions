# Siege told ground

In a base siege (War Gate) the enemy's elemental fighters, and in Defend the champion of the third wave, tell of each blow on the
ground it will strike. That mark was a glowing plate that burnt out to white as the blow came near, and a flat white sheet with torn
edges once it had struck, right under the hero. Now the ground itself gives way.

![Stone, Flame, Tide and Gale: before (top) and now](preview.jpg)

- **Before the blow:** a slim line shows the reach that hurts. Inside it the ground gives way from where the blow comes from,
  outward, and has given way to the line as it lands.
- **After it:** the line goes out in 0.22 s; the broken ground stays and fades (6 s, as before).

| | |
| --- | --- |
| **Flame** | chars and splits; the embers in the cracks die down |
| **Stone** | splits into slabs, the ground's own picture on them |
| **Tide** | freezes over in ferns; the ground shows through |
| **Gale** | the dust is blown along the way the wind goes |

- **Looks only.** Who is struck, when, how hard and how wide is the fight's own. No button, nothing on the HUD.
- It speaks the language `siege-strike-marks` gave the trebuchets' shots, so all of a siege's warnings read alike.
- Reduce motion: what moves by itself goes at a fifth of its pace; the filling, which tells the time, is the same.

## How

`BossGroundFx` draws all these marks as one mesh, and goes on doing so: same draw call, same numbers, same clock. As one is made it
calls `BossGroundFx.onMade` (added for this), and `dress.ts` gives the mesh the shader of `shader.ts`. That comes before anything is
compiled, so no program is made for nothing, and none in the fight. No light, no texture of its own; nothing runs in a frame.

## Checks

```bash
npx vitest run tests/siege-told-ground.vitest.ts
npm run build && node src/features/siege-told-ground/lab/check.cjs   # its head says SIDE, OWN, FOE, SIZE, QUALITY, ROOT, OUT
```
