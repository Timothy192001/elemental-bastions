# City wildlife

Ambient life for one faction's city: small, instanced, no downloads.

| Faction | Creatures |
| --- | --- |
| Gale | kites circling on rising air, parties of swifts, blossom petals on the wind (they go along with the viewer) |
| Flame | ember-moths round the lamps, sparks off them |
| Tide | frost-wisps with slivers of ice, canal fish that swim, leap and splash |
| Stone | butterflies that go from flower to flower and settle, doves that peck, hop and fly up from the player |

```ts
const life = createCityWildlife({ faction, seed, quality: phone ? 'low' : 'high', shadows: !phone, habitat: { lamps, flowers, water, courts } })
scene.add(life.group)
life.update(dt, player)   // each frame; the player or the camera, in world metres
life.setDaylight(0..1)    // butterflies sleep at night, moths and wisps shine
life.setQuality('low')    // moves nobody
life.startle(x, z, 12)    // a loud noise: doves within 12 m go up
life.dispose()
```

- `habitat` is in the city's own metres (`position` and `yaw` set the city down). What is left out is found on
  `starterBaseLayout(faction, seed)`. **There are no fish without `water`**: `{ rect: { minX, maxX, minZ, maxZ }, level }`, at least 0.9 m wide.
- Pass `heightAt` where the ground is not at 0, and `blocked` where doves must not land.
- Same faction, seed and habitat: the same creatures. All but the doves are a pure function of the time.
- Wing beats, folded wings and swimming are in the vertex shader of ordinary PBR materials, so light, fog and shadows hold.
  Cities share materials and textures; the last `dispose()` frees them.

`species.ts` numbers, `habitat.ts` places, `motion.ts` movement (these three pure), `shapes.ts`, `textures.ts`, `materials.ts`,
`swarm.ts` one instanced mesh, `system.ts` the class. Looks: `npm run dev`, then `lab/?faction=tide&night=1&quality=low`.

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-wildlife/city-wildlife.test.ts
```
