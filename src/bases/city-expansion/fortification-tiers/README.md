# Fortifications, tiers 1 to 5

City walls, towers and the Front War Gate for any faction, growing outward from the same clear ground. Not wired into
the game.

| Tier | Walls | Towers | War Gate |
| --- | --- | --- | --- |
| 1 | sharpened palisade on a fieldstone footing | braced log watchtowers | timber leaves |
| 2 | faction masonry, battlements, buttresses | stone, roofed | gatehouse, iron-bound leaves |
| 3 | taller, overhanging gallery, war banners | taller | tall gatehouse with a winch room |
| 4 | double-tiered, 13 m | battery towers and corner bastions with elemental turrets | portcullis, turrets, great banner |
| 5 | double-tiered, 19 m | the same, larger | 30 m gate towers |

- `getFortificationSpecs(tier, faction)`: sizes, names, features, hit points (from `economy/upgrades`). `tierForWallLevel(level)`
  maps an Outer Walls level (1-10) to a tier.
- `planFortification({ tier, faction, seed, halfWidth, halfDepth })`: where everything stands, as plain numbers, with
  `solids`, `walks` (for archers), `hardpoints`. War Gate at +z, yaw 0 along +z, as in `src/bases/layout/`.
- `buildFortificationRing({ ...same, quality, shadows, gateOpen })`: `root`, `update(dt)`, `setGate(open)`, `setTier(tier)`,
  `aim(hardpoint, yaw)`, `muzzle(hardpoint)`, `setGlow(k)`, `solids()`, `info()`, `dispose()`.
- `animateGatePortcullis(ring, open, dt)`: one tick of the gate, for a cutscene with its own clock. It and `update` return
  what happened (`lift`, `lifted`, `drop`, `slam`, `swing`, `open`, `shut`) for sound and dust.
- `dispose(ring)`, or `dispose()` for every ring.

Good to know:

- Use `quality: 'low'` on phones. `halfWidth` and `halfDepth` are held at 34 m or more.
- The open leaves swing about 5 m into the yard; nothing stops a walker from passing through them.
- Two materials (solid and cloth) read two texture arrays painted in code (`textures.ts`). Rings of one faction and
  quality share them, and the shapes; `setGlow` therefore reaches all of them.
- `setTier` swaps at once: hide it behind the host's own upgrade effect.

Look at it: `npm run dev`, then `/src/bases/city-expansion/fortification-tiers/lab/?faction=tide&tier=5&view=gate`
(keys 1-5 change the tier, G moves the gate).

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/fortification-tiers/fortification-tiers.test.ts`
