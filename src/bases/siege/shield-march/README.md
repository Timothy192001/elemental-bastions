# Shield March (EB 3.8)

A squad channels together into one giant shield of its faction and walks it slowly up to a turret. Import from `index.ts`.

| Faction | Shield | Takes off a turret's hit (3 to 12 soldiers) | Speed (share of a run) | Covers |
| --- | --- | --- | --- | --- |
| Stone | Marching Rampart: rock slabs, inched on in lunges | 50-85% | 12% | what comes from ahead |
| Tide | Standing Wave: a curling, foaming wave | 42-75% | 17% | what comes from ahead |
| Flame | Furnace Wall: a roaring curtain of fire | 38-70% | 17% | what comes from ahead |
| Gale | Turning Sky: a dome of wind | 35-65% | 22% | every side |

Under 3 soldiers there is no shield, over 12 the rest have no place in it. Each soldier more helps less than the last.
The faction multipliers of `factions/stats` are not in these numbers.

## Files

- `march.ts` (pure): `SHIELD_MARCH` and `MARCHES` (every number), `absorbShare`, `marchSpeed`, `slotAt`, and `ShieldMarch`, one per
  squad: `raise`, `step`, `slot`, `covers`, `take`, `lower`.
- `stance.ts`: `CHANNEL` (one stance per faction, front and rear rank), `poseChannel`, and `ChannelPlayer`, which puts it on a body.
  The feet go by the ground the march has covered, so a planted foot does not slide.
- `visuals.ts`: `ShieldMarchVisuals`. One draw call per Flame / Tide / Gale shield, one for all Stone ones; two programs, made at the start.
- `lab/`: dev page, in no build. `npm run dev`, then `/src/bases/siege/shield-march/lab/` and in the console
  `await lab.load('flame', 8); lab.show('flame', 8, 3, 'behind')`.

## Test file (add to `npm test`)

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/siege/shield-march/shield-march.test.ts
```

## Wiring

```ts
// once
const shields = new ShieldMarchVisuals(scene, { glow: this.fx, haze: this.smokeFx }, surfaceAt)   // await shields.warm(renderer, camera) in the warm-up
const march = new ShieldMarch('stone')
march.raise(x, z, yaw, soldiers.length)
// each tick: soldiers walk to their slots (they do not attack meanwhile)
march.step(dt, soldiersAlive, runSpeed, turretSpot)
march.slot(i, spot)
// each frame
shields.begin(dt, camera); shields.add(march); shields.end()
// after a soldier's body was posed (beside `this.flair.body(...)` in `animateCaptain`)
channelPlayer.update(dt, anim.animator.motion.body, inPlace && march.up && march.phase !== 'lower', march.dist, inRearRank)
// a turret's hit on a soldier
damage = march.take(damage, turretX, turretZ, soldier.x, soldier.z)
```

- **`take` wants the turret's place, not the shell's.** A shell that has landed is already behind the wall and would count as uncovered.
  The game's tower shots do not remember their tower; in `updateShots`, `shot.x - shot.vx, shot.z - shot.vz` (a second back
  along its flight) stands in for it.
- **Who gets the stance:** soldiers drawn as full captains (they need `animator.motion`). The far crowd (`crowd.ts`) plays baked clips and
  has none for this, so distant soldiers stand in the crowd's idle until a clip is baked.
- One march is steady: count the soldiers in it with a list that closes up when one falls, so slots 0 to n-1 are always filled.
- No sounds yet. No new dependency.
