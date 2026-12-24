# Stone Wall-Breach (EB 3.12)

A gathered Stone squad slams the ground at a wall's foot; every slam damages the wall and spreads cracks over it, and
when a quarter of its health or less is left it shatters. Import from `index.ts`.

| Value (`STONE_BREACH`) | |
| --- | --- |
| Squad | at least 6 together; strength counts up to 10 |
| Range | within 6 m of the wall, and within 4.5 m of the middle of those who are |
| Slams | the first after 0.9 s, then every 1.2 s |
| Damage | 60 a soldier a slam, before the wall's own multipliers and resistance |
| Broken off | too few or too far for more than 0.6 s; the wall keeps its damage |
| Cooldown | 20 s after a wall falls, 6 s after a breach that was broken off |

It breaks stone walls only: a gate is timber (`not-stone-work`). First values, not balanced against turrets.

- `stone-breach.ts` (pure): `makeStoneBreach` (one per squad), `breachBlock` (why it cannot begin; for a button),
  `startStoneBreach`, `stepStoneBreach`, `stopStoneBreach`; each gives events `start`, `slam`, `shatter`, `end`.
- `cracks.ts` (pure): the cracks' triangles, from the game's `fracture-map.ts`.
- `breach-looks.ts`: `StoneBreachLooks` (a mesh per cracked wall, at most 6, made at the start; stones, dust and split
  ground through the game's `EarthVisuals`), `BREACH_SOUND`, `BREACH_SHAKE`.

## Wiring (Wave Manager)

Add `src/bases/siege/breach/stone/stone-breach.test.ts` to `npm test`. With the walls of EB 3.6:

```ts
const port = { wall: (id) => wallPart(walls, id), hit: (id, damage) => { const h = hitWall(walls, id, damage, 'stone'); onWallEvents(h.events); return h.dealt } }
const looks = new StoneBreachLooks(scene, { earth: this.earth, groundAt })
// on the order:  looks.play(startStoneBreach(breach, livingSoldiers, port, wallId))
// every tick:    looks.play(stepStoneBreach(breach, livingSoldiers, port, dt)); looks.update(dt)
```

`hitWall`'s own `breach` event opens the way and is where the drawn wall part goes away. The soldiers' stomp:
`Kata_StompPunch`, started `KATA_HIT.Kata_StompPunch` seconds before `breach.slamIn` reaches 0. If a siege starts with
damaged walls, or something else damages them, `looks.crackTo(wall, crackShare(wall.hp, wall.maxHp))` shows it.
