# Karate backflip and side flips (EB OV-50)

A backflip and a side flip to either side, from a stand to a stand, for the hooded V68 and every other fighter on the
shared skeleton. Laid over whatever clip plays; nothing of the model is changed. Import from `index.ts`.
**Nothing here is wired into the game yet.**

![Backflip and side flip on V68](preview.jpg)

## Wiring

```ts
const dust = new LandingDust({ quality: 'medium', color: 0xb8a488 }); scene.add(dust.object) // world space, not in the fighter
const flip = KarateFlip.find(hero.root, {                      // null for a body without the shared bones
  carry: (dx, dz) => walker.push(dx, dz),                      // whoever owns the position; left out: hero.root is moved
  onFootPlant: (p) => { dust.burst(p); audio.land(p.strength) },
})
flip?.start('backflip')                                        // or 'side-left', 'side-right'; false while one runs

hero.update(dt); flip?.update(dt); dust.update(dt)             // each frame: the body's own animation first
if (wantsToRun) flip?.letGo()                                  // once down: gives the body back in 0.16 s
```

- `walker.push` and `audio.land` stand for the host's own calls. The carry runs before the pose, so a body stopped by a
  wall lands where it really is.
- Keep the walker from walking, turning or jumping while `flip.active && !flip.landed`.
- Call `flip.cancel()` on a teleport or respawn. The figure must stand upright and face its +Z.

## The four phases

| Phase | Backflip | Side flip | What happens |
| --- | --- | --- | --- |
| `coil` | 0.25 s | 0.23 s | knees, hips and elbows give, the arms swing down and back, the feet stay put |
| `launch` | 0.16 s | 0.17 s | the hips open, the arms are thrown up, the heels peel, the toes leave last |
| `rotate` | 0.64 s | 0.62 s | tuck, turn, open to look for the ground, reach for it |
| `land` | 0.62 s | 0.60 s | balls of the feet, a deep crouch, up into a fighting guard, the clip takes over |

- **Turn:** off the ground the swing stays the same, so the body turns faster the tighter it is tucked.
- **Height and way:** a plain throw at 17 m/s² and one even speed: about 0.9 m up, 1.45 m back or 1.35 m sideways, scaled
  by the fighter's leg length.
- **Arms:** given as joint angles with an elbow kept between 20 and 138 degrees, also half way between clip and flip. A
  forearm can only fold the way an elbow does. Forearms, shins and feet trail the hips by 14-40 ms.
- **Feet:** a planted foot is held in the world and the leg bent to reach it. A side flip to the left pushes off the right
  foot last and lands it first; the other foot follows 50 ms later. Right is left mirrored.

## Exports

| Export | What |
| --- | --- |
| `KarateFlip` | the flip on a body: `find`, `start`, `update`, `letGo`, `cancel`, `active`, `airborne`, `landed`, `sample` |
| `FootPlant` | what `onFootPlant` gets: foot, place, way, strength (0..1) and the exact time in the flip |
| `evaluateBackflip`, `evaluateSideFlipLeft`, `evaluateSideFlipRight` | the whole body at any time (pure). `sample.pose` has the form of `flip-arc.ts` `FlipPose` |
| `flipDuration`, `phaseStart`, `footTimes`, `flipEvents`, `spinRate`, `impactSpeed` | the timing (pure) |
| `LandingDust` | the dust: `object`, `burst`, `update`, `quality`, `tint`, `light`, `dispose` |
| `BACKFLIP_KEYS`, `SIDE_LEFT_KEYS`, `*_TIMING`, `JOINT_LIMITS` | the numbers to tune |

## Cost

Dust: one draw call, at most 96 points, 10 / 18 / 26 a foot on low / medium / high, moved on the graphics card. Its shader is
compiled on the first frame it is in the scene, not at the first landing.

## Limits

- **Flat ground only:** it lands at the height it left from.
- The loose cloth of `BaseHero` is stepped inside `hero.update`, before the flip, so it rides along with the legs and does
  not swing from the turn. To have that, step the cloth after `flip.update`.
- The third jump in the game (`src/game/flip-arc.ts`) is another flip, begun in the air, and is untouched.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/karate-flip-biomechanics/karate-flip.test.ts
```

The test is still to be added to `npm test`. Preview (not in the build): `npm run dev`, then
`/src/bases/city-expansion/karate-flip-biomechanics/preview/?faction=stone&view=side&slow=0.25`.
