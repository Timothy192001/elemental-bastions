# Rime on a frozen siege wall

In a base siege (War Gate, Attack and Defend) a wall or gate that Tide freezes is covered with rime. It used to get a sheet of
white, blue-veined ripples, like light on the floor of a pool. The sheet hid the stone and its cracks, and
glared in an evening siege, for it knew the colour of the sun but not how weak it was.

![A wall of Flame's under Tide's attack, before (left) and now](preview.jpg)

- **Feathers of ice** grow out of seeds, large ones with finer ones between them; blue where they are thin, white where thick.
- **The stone is seen between them**, darker and colder under clear ice, and so are the cracks, which tell how far the wall is gone.
- It creeps out from where the wall was struck, thickest at the foot, and ends in single feathers. It goes the same way as it thaws.
- **Its light** is the scene's own sun and sky with their strength, turned toward blue.

Looks only: when a wall freezes, for how long, and what that does are the siege's own. The ice that stands before the wall, the
cracks and the fire are as they were. No button, nothing on the page.

## How it is joined

It wraps `BreachVisuals.begin` and, before the skin (`src/bases/siege/breach-visuals/surface.ts`) is compiled for the first time,
writes the lines of its fragment shader between `if (frost > 0.0) {` and `float far =` anew. `siege-gate-marks` copies that shader
for the gate a moment later, so the gate has the same frost. If those lines change, the test fails, and in the game the walls keep
the ice they had, with one warning in the console.

No draw call, program or light more; the program is made behind the loading screen as before. Nothing is allocated in a frame. For
each pixel of a frozen part, and only there, the shader reads the small noise picture 7 times (it was once) and looks at 8 seeds.

Files: `frost.ts` every number (`FROST`), the shader and its light · `register.ts` the plugin · `lab/check.cjs` the built game

```bash
npx vitest run tests/siege-wall-frost.vitest.ts   # in `npm test`
npm run build && FOE=gale SIZE=390x844 OUT=<folder> node src/features/siege-wall-frost/lab/check.cjs   # ROOT=<other build>
```

## Limits

- The skin gets no shadows (it never did): in the shadow of a tower the rime is a little brighter than it should be.
- Frame rates on a real phone have not been measured.
