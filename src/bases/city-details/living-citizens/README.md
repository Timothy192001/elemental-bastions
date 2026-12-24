# Living citizens (EB CD-8)

Townsfolk for a walkable base: a **market merchant** at a table, a **blacksmith** hammering at an anvil, **gate guards**
who stand and patrol, **recruits** at their drill and **villagers** who stroll, look about and talk in pairs. Everything
is made from numbers (no model or texture files), for any faction and any seed. Import from `index.ts`.

![Stone, Flame, Gale and Tide](preview.jpg)

## Wiring (Wave Manager)

```ts
const citizens = createLivingCitizensSystem({ faction, seed, maxCount: 14, waypoints: starterCitizenWaypoints(layout), quality: phone ? 'low' : 'high' }); scene.add(citizens.group)
citizens.update(dt, player.position) // every frame; and citizens.dispose() when the base closes
```

`layout` is `starterBaseLayout(faction, seed)`. Add to the `test` script in `package.json` (this step may not touch it):

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-details/living-citizens/living-citizens.test.ts
```

## Exports

| Export | What it is |
| --- | --- |
| `createLivingCitizensSystem(options)` | The system: `group`, `citizens`, `update(dt, playerPos)`, `nearest(at, reach?)`, `hold(id, on)`, `colliders()`, `info()`, `dispose()` |
| `starterCitizenWaypoints(layout)` | Waypoints for a starter base, from its blueprint |
| `placeWaypoints(list, { x, z, yaw?, prefix? })` | The same district again somewhere else, turned |
| `CITIZEN_THEMES`, `outfitFor` | Dyes and weapon per faction; one person's clothes |
| `CitizensBrain`, `BRAIN`, `SMITH` | The rules without the picture; every number of theirs; the smith's timing and where the bar lies |
| Types | `CitizenWaypoint`, `Citizen`, `CitizenRole`, `CitizenActivity`, `LivingCitizensOptions`, `LivingCitizensSystem`, `CitizenCollider`, `CitizenTheme`, `Outfit` |

Options beside the four in the wiring: `theme` (part of a `CitizenTheme`), `origin` (`{ x, z, yaw }`, for a second copy of
a district), `groundAt(x, z)`, `blocked(x, z)` (keeps sidesteps out of walls), `castShadow`, `workProps` (false: the
district draws its own anvils and tables; or `prop: false` on one waypoint), `sparks`, and
`onSpark(x, y, z, citizen)`, called as each hammer lands (sound, light, particles).

If a district has its own anvil, put the smith 0.62 m in front of its middle, with the anvil's top at 0.86 m.

## Behaviour

- A waypoint is `{ id, x, z, yaw?, activity: 'idle' | 'work' | 'converse' | 'pass', role?, patrol?, links?, stay?, prop? }`.
  Workers stay at theirs, guards go round the waypoints with their `patrol` name, everybody else's places belong to the
  villagers. With `links` people walk only along links, by the shortest way; without any they walk straight.
- States: `idle`, `walk`, `work`, `converse`. The same waypoints, seed, count and frames always give the same city.
- Within 2.1 m of the player a citizen stops, turns and greets (`attending`), a worker without leaving the bench. After 9 s
  they get on with it, unless `hold(id, true)` keeps them for an open talk. Nobody ever stands nearer than 0.78 m to the
  player: they step aside, then go back. `colliders()` is there for the player's side.

## Cost

One instanced draw call per trade near by and one for those further off, one each for anvils, tables and flying sparks,
whatever the number of people; one shader program (and one for shadows). A person is about 6-8 thousand triangles near by
on `low`, 12-16 thousand on `high`, and at most 2.3 thousand beyond 11 m (`low`) or 19 m (`high`). On `low` those far off
cast no shadow.

## Files

`brain.ts` rules, `starter.ts` waypoints, `poses.ts` movement, `rig.ts` skeleton (two-bone arms and legs), `look.ts`
dyes, `mesher.ts` / `head.ts` / `body.ts` shapes, `material.ts` surface textures and shader, `system.ts` all together.
`lab/` is a dev page: `npm run dev`, then `/src/bases/city-details/living-citizens/lab/` (`?faction=tide&view=city&quality=low`).
