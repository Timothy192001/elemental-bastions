// node --experimental-strip-types --disable-warning=ExperimentalWarning <this file>
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { WALL_SHOTS, type WallShotSpec } from './ammo.ts'
import {
  type CannonMount, type Vec3, type World, arcAt, cannonArc, elevationBonus, layCannon, lookToGround, muzzleAt, reachOf, snapAim, solveArc, traceArc,
} from './plungingArcSolver.ts'
import { RECOIL, recoilPose } from './recoil.ts'

const must = <T>(v: T | null, what = 'an arc'): T => {
  if (v === null) throw new Error(`${what} is missing`)
  return v
}
const flat: World = { ground: () => 0 }
const hills: World = { ground: (x, z) => Math.sin(x * 0.11) * 1.4 + Math.cos(z * 0.09) * 1.1 }
const from: Vec3 = { x: 0, y: 9.2, z: 0 }
const off = (a: Vec3, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z)
const specs = FACTION_IDS.flatMap((f): WallShotSpec[] => [WALL_SHOTS[f].ability, WALL_SHOTS[f].cannon])
const mount: CannonMount = { x: 2, y: 8.55, z: -1, out: 0.4, swing: 0.87, barrel: 1.95 }

// every throw comes down on its mark, on level ground and on hills, near the wall's foot and far off
for (const w of [flat, hills])
  for (const f of FACTION_IDS) {
    const s = WALL_SHOTS[f].ability
    for (let d = 2; d < reachOf(s, 7); d += 1.7)
      for (const a of [-2.6, -0.7, 0, 1.1]) {
        const to = { x: Math.sin(a) * d, z: Math.cos(a) * d }
        const arc = must(solveArc(s, from, to, w))
        assert(arc.state === 'clear' && arc.hit === 'ground', `${f} at ${d}`)
        assert(off(arc.point, to) < 0.05, `${f} at ${d.toFixed(1)}: ${off(arc.point, to)} m off`)
        // what is drawn and flown ends exactly there
        const end = arcAt(arc, arc.time)
        assert(off(end, arc.point) < 1e-9 && Math.abs(end.y - w.ground(end.x, end.z)) < 0.01)
      }
  }

// a cannon laid on a spot: the barrel's own shot lands there
for (const w of [flat, hills])
  for (const f of FACTION_IDS)
    for (let d = 18; d < 70; d += 3.3)
      for (const a of [-0.8, -0.3, 0, 0.6]) {
        const s = WALL_SHOTS[f].cannon
        const to = { x: mount.x + Math.sin(mount.out + a) * d, z: mount.z + Math.cos(mount.out + a) * d }
        const arc = must(layCannon(s, mount, to, w))
        assert(arc.state === 'clear', `${f} cannon at ${d}`)
        assert(off(arc.point, to) < 0.05, `${f} cannon at ${d.toFixed(1)}: ${off(arc.point, to)} m off`)
        assert(arc.pitch >= s.pitch[0] - 1e-6 && arc.pitch <= s.pitch[1] + 1e-6)
        assert(off(muzzleAt(mount, arc.yaw, arc.pitch), arc.from) < 1e-9)
        assert(off(cannonArc(s, mount, arc.yaw, arc.pitch, w).point, to) < 0.05)
      }

// height gives reach, more of it the higher, and never less than none
for (const s of specs) {
  const b = [0, 3, 7, 12].map((h) => elevationBonus(s, h))
  assert.equal(b[0], 1)
  for (let i = 1; i < b.length; i++) assert(b[i] > b[i - 1], `${s.faction} ${s.kind}: ${b}`)
  assert(s.kind === 'cannon' ? b[2] > 1.05 : b[2] > 1.25 && b[2] < 1.6, `${s.faction} ${s.kind}: ${b[2]}`)
  assert(reachOf(s, 0) > 25)
}

// out of reach: the nearest spot on the way there, and it says so
{
  const s = WALL_SHOTS.stone.ability
  const arc = must(solveArc(s, from, { x: 0, z: 300 }, flat))
  assert(arc.state === 'far')
  assert(Math.abs(arc.point.z - reachOf(s, from.y)) < 0.3 && Math.abs(arc.point.x) < 0.01, `${arc.point.z}`)
  // a barrel cannot look at the wall's own foot
  const near = must(layCannon(WALL_SHOTS.stone.cannon, mount, { x: mount.x + 1.2, z: mount.z + 2.6 }, flat))
  assert(near.state === 'near' && off(near.point, mount) > 6)
  // nor behind itself
  const wide = must(layCannon(WALL_SHOTS.stone.cannon, mount, { x: mount.x - 30, z: mount.z }, flat))
  assert(wide.state === 'wide' && Math.abs(wide.yaw - (mount.out - mount.swing)) < 1e-6)
  // straight down at one's own feet still gives an arc
  must(solveArc(s, from, { x: 0, z: 0 }, flat))
}

// a merlon in front of the hands is thrown over; a roof that covers everything is struck, and the reticle lies there
{
  const merlon: World = { ground: () => 0, solidAt: (_x, y, z) => z > 0.7 && z < 1.4 && y > 7 && y < 9.6 }
  for (const f of FACTION_IDS) {
    const s = WALL_SHOTS[f].ability
    const arc = must(solveArc(s, from, { x: 0, z: 20 }, merlon))
    assert(arc.state === 'clear' && Math.abs(arc.point.z - 20) < 0.05, f)
    for (let i = 0; i <= 200; i++) {
      const p = arcAt(arc, (arc.time * i) / 200)
      // (a corner may be brushed by less than one step of the flight)
      assert(!(p.z > 0.8 && p.z < 1.3 && p.y < 9.5), `${f} went through the merlon`)
    }
  }
  const boxed: World = { ground: () => 0, solidAt: (_x, _y, z) => z > 2 && z < 3 }
  const arc = must(solveArc(WALL_SHOTS.flame.ability, from, { x: 0, z: 20 }, boxed))
  assert(arc.state === 'blocked' && arc.hit === 'masonry' && Math.abs(arc.point.z - 2) < 0.02)
  assert(arc.normal.z < -0.99)

  // a barrel swung against the side of its embrasure still shoots out of it, but not through a wall
  const s = WALL_SHOTS.flame.cannon
  const gun: CannonMount = { ...mount, x: 0, z: 0, out: 0 }
  const side: World = { ground: () => 0, solidAt: (x, _y, z) => x > 0.6 && z > 1.2 && z < 1.9 }
  assert(side.solidAt?.(1, 8, 1.6))
  const swung = must(layCannon(s, gun, { x: 18, z: 26 }, side))
  assert(swung.state === 'clear' && off(swung.point, { x: 18, z: 26 }) < 0.05, swung.state)
  const deep: World = { ground: () => 0, solidAt: (_x, _y, z) => z > 1 && z < 6 }
  assert.equal(must(layCannon(s, gun, { x: 0, z: 26 }, deep)).state, 'blocked')
}

// plunging: the same shot comes down more steeply from the wall than from the plain
{
  const s = WALL_SHOTS.tide.ability
  const high = must(solveArc(s, from, { x: 0, z: 14 }, flat))
  const low = must(solveArc(s, { x: 0, y: 1.6, z: 0 }, { x: 0, z: 14 }, flat))
  assert(high.dive > low.dive + 0.2)
}

// ground normals, looks and leads
{
  const slope: World = { ground: (x) => x * 0.5 }
  const a = traceArc({ x: 0, y: 10, z: 0 }, { x: 0, y: 0, z: 5 }, 10, slope)
  assert(a.normal.x < -0.4 && Math.abs(Math.hypot(a.normal.x, a.normal.y, a.normal.z) - 1) < 1e-9)
  const seen = must(lookToGround({ x: 0, y: 10, z: 0 }, { x: 0, y: -1, z: 2 }, flat.ground))
  assert(Math.abs(seen.z - 20) < 0.01)
  assert.equal(lookToGround({ x: 0, y: 10, z: 0 }, { x: 0, y: 0.1, z: 2 }, flat.ground), null)

  const s = WALL_SHOTS.flame.ability
  const foes = [{ id: 1, x: 0, z: 18, vx: 3, vz: -1 }, { id: 2, x: 9, z: 18 }]
  const solve = (to: { x: number; z: number }) => solveArc(s, from, to, flat)
  const got = must(snapAim(solve, { x: 0.6, z: 18.5 }, foes))
  assert(got.foe.id === 1)
  const t = got.arc.time
  assert(off(got.arc.point, { x: 3 * t, z: 18 - t }) < 0.1, 'the shot meets the walker')
  assert.equal(snapAim(solve, { x: 4, z: 18 }, foes), null)
}

// the kick: at rest before and after, all the way back at once, never forward of its place, no jumps
{
  let was = recoilPose(0)
  assert.equal(was.slide, 0)
  let most = 0
  for (let t = 0.001; t < 3; t += 0.001) {
    const p = recoilPose(t)
    assert(p.slide >= 0 && Math.abs(p.slide - was.slide) < 0.02 && Math.abs(p.jump - was.jump) < 0.005 && Math.abs(p.rock - was.rock) < 0.005, `at ${t}`)
    most = Math.max(most, p.slide)
    was = p
  }
  assert(Math.abs(most - RECOIL.slide) < 1e-3)
  assert.deepEqual(recoilPose(3), { slide: 0, jump: 0, hop: 0, rock: 0, heat: 0 })
  assert.deepEqual(recoilPose(Infinity), recoilPose(3))
}

console.log('wall-defense-projectiles: ok')
