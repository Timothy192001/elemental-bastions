import assert from 'node:assert/strict'
import {
  GALE_BREACH, GALE_DENIAL_TEXT, checkGaleBreach, galeHoldsSquad, galeParts, galeRipShare, galeSpot, makeGaleBreach,
  startGaleBreach, stepGaleBreach,
  type BreachShot, type BreachSquad, type GaleBreach, type GaleBreachEvent, type GaleBreachHost,
} from './index.ts'

interface Part {
  id: string
  box: { minX: number; maxX: number; minZ: number; maxZ: number }
  outX: number
  outZ: number
  maxHp: number
  hp: number
}

/** A front wall of 7 m parts facing +z, and what the walls' own rules leave of the damage. */
function world(taken = 1, parts = 5): GaleBreachHost & { segments: Part[]; shots: BreachShot[] } {
  const segments: Part[] = []
  for (let i = 0; i < parts; i++) {
    const minX = (i - parts / 2) * 7
    segments.push({ id: `p${i}`, box: { minX, maxX: minX + 7, minZ: 40, maxZ: 43 }, outX: 0, outZ: 1, maxHp: 2000, hp: 2000 })
  }
  return {
    segments,
    shots: [],
    rip(id, damage) {
      const p = segments.find((s) => s.id === id)
      if (p) p.hp = Math.max(0, p.hp - damage * taken)
    },
  }
}

const squadAt = (z: number, troops = 6, x = 0): BreachSquad => ({ faction: 'gale', x, z, troops })

/** Runs it for `seconds` and hands back everything it told, with the time of each. */
function run(b: GaleBreach, squad: BreachSquad, host: GaleBreachHost, seconds: number, dt = 1 / 60): (GaleBreachEvent & { at: number })[] {
  const out: (GaleBreachEvent & { at: number })[] = []
  for (let t = dt; t <= seconds + 1e-9; t += dt) for (const e of stepGaleBreach(b, squad, host, dt)) out.push({ ...e, at: t })
  return out
}
const types = (list: readonly GaleBreachEvent[]): string[] => list.map((e) => e.type).filter((t) => t !== 'rip')

// ---- when it can start ----
{
  const w = world()
  const b = makeGaleBreach()
  const denial = (s: BreachSquad) => checkGaleBreach(b, s, w.segments).denial
  assert.equal(denial(squadAt(43 + GALE_BREACH.range)), null, 'close enough')
  assert.equal(denial(squadAt(43.1 + GALE_BREACH.range)), 'too-far')
  assert.equal(denial(squadAt(55, GALE_BREACH.minTroops)), null, 'just enough soldiers')
  assert.equal(denial(squadAt(55, GALE_BREACH.minTroops - 1)), 'few-troops')
  assert.equal(denial(squadAt(55, NaN)), 'few-troops')
  assert.equal(denial({ ...squadAt(55), faction: 'stone' }), 'not-gale')
  assert.equal(denial(squadAt(30)), 'no-wall', 'not from inside the base')
  const c = checkGaleBreach(b, squadAt(55, 6, 8), w.segments)
  assert.equal(c.segment, 'p3', 'the nearest part')
  assert.equal(c.distance, 12)
  assert.equal(checkGaleBreach(b, squadAt(55), w.segments, c), c, 'one object can be used again')
  for (const p of w.segments) p.hp = 0
  assert.equal(denial(squadAt(55)), 'no-wall')
  assert.ok(Object.values(GALE_DENIAL_TEXT).every((t) => t.length > 0))
  // A refused start changes nothing.
  assert.equal(startGaleBreach(b, squadAt(55, 2), world().segments).denial, 'few-troops')
  assert.deepEqual(b, makeGaleBreach())
}

// ---- the acceptance: close enough, enough troops, and the base is open ----
{
  const w = world()
  const b = makeGaleBreach()
  const s = squadAt(58)
  assert.equal(startGaleBreach(b, s, w.segments).denial, null)
  assert.equal(startGaleBreach(b, s, w.segments).denial, 'busy')
  assert.ok(galeHoldsSquad(b))
  const told = run(b, s, w, 12)
  assert.deepEqual(types(told), ['spin', 'release', 'breach', 'fade'])
  const breach = told.find((e) => e.type === 'breach')
  assert.ok(breach && breach.type === 'breach' && breach.segment === 'p2' && breach.outZ === 1 && breach.x === 0 && breach.z === 41.5)
  assert.ok(breach && breach.at > 4 && breach.at < 9, `opens after ${breach?.at} s`)
  assert.equal(w.segments[2].hp, 0)
  assert.equal(w.segments.filter((p) => p.hp <= 0).length, 1, 'six soldiers open one part')
  assert.ok(w.segments[1].hp < 2000 && w.segments[1].hp > 1000, 'the parts beside it are torn')
  assert.equal(w.segments[0].hp, 2000, 'the ones further off are not')
  assert.ok(!galeHoldsSquad(b))
  // Then it has to gather again.
  assert.equal(checkGaleBreach(b, s, w.segments).denial, 'recharging')
  assert.deepEqual(types(run(b, s, w, GALE_BREACH.recharge)), ['ready'])
  assert.equal(checkGaleBreach(b, s, w.segments).denial, null)
}

// ---- the toughest walls: Gale's own (0.7) with half of all damage shrugged off still open, at the smallest squad ----
{
  const w = world(0.7 * 0.5)
  const b = makeGaleBreach()
  const s = squadAt(61, GALE_BREACH.minTroops)
  startGaleBreach(b, s, w.segments)
  assert.ok(types(run(b, s, w, 20)).includes('breach'))
  // Walls nothing can hurt: it gives up instead of blowing for ever.
  const hard = world(0)
  const c = makeGaleBreach()
  startGaleBreach(c, s, hard.segments)
  const told = run(c, s, hard, 25)
  assert.deepEqual(types(told), ['spin', 'release', 'fade'])
  assert.equal(c.phase, 'recharge')
}

// ---- more soldiers: more parts, and faster ----
{
  assert.deepEqual([4, 5, 9, 10, 15, 16, 40].map(galeParts), [0, 1, 1, 2, 2, 3, 3])
  assert.ok(galeRipShare(8) > galeRipShare(5))
  assert.equal(galeRipShare(500), GALE_BREACH.rip.most)
  for (const [troops, parts] of [[10, 2], [16, 3]]) {
    const w = world()
    const b = makeGaleBreach()
    const s = squadAt(58, troops)
    startGaleBreach(b, s, w.segments)
    const told = run(b, s, w, 25)
    assert.equal(told.filter((e) => e.type === 'breach').length, parts)
    assert.equal(w.segments.filter((p) => p.hp <= 0).length, parts)
    const end = told.find((e) => e.type === 'fade')
    assert.ok(end && end.type === 'fade' && end.breaches === parts)
  }
}

// ---- losing the squad: before the release it breaks off, after it nothing stops it ----
{
  const w = world()
  const b = makeGaleBreach()
  const s = squadAt(58)
  startGaleBreach(b, s, w.segments)
  run(b, s, w, 2)
  s.troops = 4
  assert.deepEqual(types(run(b, s, w, 1)), ['broken'])
  assert.equal(b.strength, 0)
  assert.ok(w.segments.every((p) => p.hp === 2000))
  s.troops = 6
  run(b, s, w, GALE_BREACH.brokenRecharge)
  assert.equal(startGaleBreach(b, s, w.segments).denial, null, 'and may try again soon')
  run(b, s, w, 3)
  s.troops = 0
  assert.ok(types(run(b, s, w, 8)).includes('breach'))
}

// ---- its part falls to somebody else on the way: it takes the next ----
{
  const w = world()
  const b = makeGaleBreach()
  const s = squadAt(58)
  startGaleBreach(b, s, w.segments)
  run(b, s, w, 3)
  w.segments[2].hp = 0
  const told = run(b, s, w, 10)
  const breach = told.find((e) => e.type === 'breach')
  assert.ok(breach && breach.type === 'breach' && breach.segment !== 'p2')
}

// ---- the same at any frame rate ----
{
  const at = [1 / 30, 1 / 60, 1 / 144, 0.25].map((dt) => {
    const w = world()
    const b = makeGaleBreach()
    const s = squadAt(58)
    startGaleBreach(b, s, w.segments)
    const breach = run(b, s, w, 12, dt).find((e) => e.type === 'breach')
    return breach ? breach.at : NaN
  })
  for (const t of at) assert.ok(Math.abs(t - at[1]) <= 0.25 + 1e-9, at.join(' '))
  const b = makeGaleBreach()
  assert.equal(stepGaleBreach(b, squadAt(58), world(), NaN).length, 0)
  assert.equal(b.carry, 0)
}

// ---- shots ----
interface Shot extends BreachShot {
  x: number
  y: number
  z: number
  vy: number
}
/** Fires at the squad's middle and flies it; how near the middle it is when it comes down or has gone by. */
function shoot(b: GaleBreach, w: ReturnType<typeof world>, s: BreachSquad, shot: Shot, gravity: number, left: number, dt: number) {
  const still = { ...b }
  w.shots.push(shot)
  let near = Infinity
  let turned = 0
  while (left > 1e-9) {
    Object.assign(b, still) // the tornado stays as it is
    for (const e of stepGaleBreach(b, s, w, dt)) if (e.type === 'deflect') turned++
    const t = Math.min(dt, left)
    // the nearest it comes over this stretch
    const v2 = shot.vx ** 2 + shot.vz ** 2
    const u = v2 > 0 ? Math.max(0, Math.min(t, -((shot.x - b.x) * shot.vx + (shot.z - b.z) * shot.vz) / v2)) : 0
    near = Math.min(near, Math.hypot(shot.x + shot.vx * u - b.x, shot.z + shot.vz * u - b.z))
    shot.x += shot.vx * t
    shot.z += shot.vz * t
    shot.y += shot.vy * t - (gravity * t * t) / 2
    shot.vy -= gravity * t
    left -= t
  }
  Object.assign(b, still)
  w.shots.length = 0
  return { near, end: Math.hypot(shot.x - b.x, shot.z - b.z), turned }
}
for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
  const w = world()
  const b = makeGaleBreach()
  const s = squadAt(58)
  startGaleBreach(b, s, w.segments)
  run(b, s, w, 1)
  assert.equal(shoot(b, w, s, { x: 0, y: 9, z: 41, vx: 0, vy: -8, vz: 17 }, 0, 1, dt).turned, 0, 'no shelter before it spins')
  // Just before the release: full strength, over the squad.
  run(b, s, w, 1.7)
  assert.ok(b.phase === 'spin' && b.strength > 0.9)
  const R = GALE_BREACH.shelter.radius * b.strength
  // A lobbed fireball, as the turrets throw them: 13 m/s over the ground, from a wall 17 m off.
  const T = 17 / 13
  const lob = (): Shot => ({ x: 0, y: 8, z: 41, vx: 0, vz: 13, vy: -8 / T + (20 * T) / 2 })
  const l = shoot(b, w, s, lob(), 20, T, dt)
  assert.equal(l.turned, 1, 'turned once')
  assert.ok(l.end > R + 1.5, `comes down ${l.end} m off`)
  // An arrow at 380 m/s: 12 m a frame at 30 frames, yet never through.
  for (const x of [0, 2, -4]) {
    const k = 380 / Math.hypot(17, 7)
    const a = shoot(b, w, s, { x, y: 8, z: 41, vx: 0, vy: -7 * k, vz: 17 * k }, 0, 0.09, dt)
    assert.equal(a.turned, 1)
    assert.ok(a.near > R * 0.8, `an arrow came within ${a.near} m`)
  }
  // Past it, over it, and away from it: left alone.
  assert.equal(shoot(b, w, s, { x: 12, y: 2, z: 41, vx: 0, vy: 0, vz: 30 }, 0, 1, dt).turned, 0)
  assert.equal(shoot(b, w, s, { x: 0, y: 30, z: 41, vx: 0, vy: 0, vz: 30 }, 0, 1, dt).turned, 0)
  assert.equal(shoot(b, w, s, { x: 0, y: 2, z: 41, vx: 0, vy: 0, vz: -30 }, 0, 1, dt).turned, 0)
  // Straight down on top of it.
  const down = shoot(b, w, s, { x: 0, y: 14, z: 58, vx: 0, vy: -10, vz: 0 }, 0, 1.4, dt)
  assert.equal(down.turned, 1)
  assert.ok(down.end > 5 && Number.isFinite(down.end))
}

// ---- where the squad stands ----
{
  const b = makeGaleBreach()
  startGaleBreach(b, squadAt(58), world().segments)
  for (const troops of [5, 6, 13, 20]) {
    const spots = Array.from({ length: troops }, (_, i) => {
      const o = { x: 0, z: 0, yaw: 0 }
      galeSpot(b, i, troops, o)
      return o
    })
    for (const [i, p] of spots.entries()) {
      const d = Math.hypot(p.x - b.x, p.z - b.z)
      assert.ok(d < GALE_BREACH.shelter.radius, 'inside the shelter')
      assert.ok(Math.hypot(p.x + Math.sin(p.yaw) * d - b.x, p.z + Math.cos(p.yaw) * d - b.z) < 1e-9, 'facing the middle')
      for (const q of spots.slice(i + 1)) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 1, 'nobody in another')
    }
  }
}

console.log('gale breach: ok')
