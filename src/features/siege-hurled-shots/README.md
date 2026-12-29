# Hurled shots

What the trebuchets of a siege throw at the hero, drawn as what it is. All four factions threw the same plain glowing ball (80
triangles in one bright colour), the one thing in the air that has to be seen and dodged. Looks only: no button, nothing on the page.

![Flame before and now, then Stone, Tide and Gale: falling, striking, breaking](preview.jpg)

| | Shot | Behind it | On the ground |
| --- | --- | --- | --- |
| **Stone** | a boulder with the field's soil still on it | crumbs and dust | a few heavy lumps, a ring of dust |
| **Flame** | a strapped iron pot of coals, glowing in its cracks | flames and black smoke | burning crusts |
| **Tide** | a block of ice | frost | many quick splinters |
| **Gale** | a sandstone grooved by the wind | streaks of wind and sand | low, wide stones |

A shot lies in the sling while the ground is marked, turns over its own front in the air, and breaks where it strikes. The pieces
bounce, lie for two and a half seconds and sink away. One that is called off in the air (the wall has fallen) does not break.
Where: Attack and Defend at the War Gate, and the raid on the walkable city.

## How

It lays itself over `engine`, `mark`, `update` and `dispose` of `siege-ram-catapult`'s `EngineLooks`: the old ball and its glow are
not drawn, everything else (engines, marks) is. The throw, its flight and its blow are not touched. If those methods go, the test
fails; if anything in here throws, that fight has its old shots back and the console says so.

`rules.ts` pure: numbers (`HURLED`, `LOOKS`) and the pieces' flight · `shapes.ts` pure: the sculpting · `looks.ts` two instanced
meshes, one material · `register.ts` the plugin · `lab/` the shots by themselves (dev server: `/src/features/siege-hurled-shots/lab/`)

## What it costs

At most four draw calls (shots and pieces, each with its shadow), only while there are any. One program, made behind the loading
screen of a siege (in the raid with the first engine, as the old ball's was). No light, no picture of its own: the scanned boulder is
already in memory. About 0.5 KB a picture with eight shots in the air. The trail is as many cards of the game's pool as before.

## Limits

- The pieces are only seen: nobody trips over them, and on uneven ground one may lie a hand's breadth high or low.
- Checked in a software-rendered browser at 844x390 and 390x844, not on a phone.

## Checks

```bash
npx vitest run tests/siege-hurled-shots.vitest.ts     # runs in npm run test:features
npm run build && OUT=shots/hurled node src/features/siege-hurled-shots/lab/check.cjs   # its head says the rest
```
