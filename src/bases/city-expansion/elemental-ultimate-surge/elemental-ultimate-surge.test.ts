// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/elemental-ultimate-surge/elemental-ultimate-surge.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { ElementalSurge, type SurgeEvent } from './elementalSurge.ts'
import { SURGE_METER, SurgeMeter } from './surgeMeterState.ts'
import { glacier, plates } from './ultimateLayout.ts'
import { FROM_HEIGHT, ULTIMATES, ULTIMATE_HIGH, blastDistance, blastFront, blastHalf, blastHit, blastReach, vortexPull, type Blast, type Foe } from './ultimates.ts'
import { DESCENT, descentAt, descentSpeed, planDescent, type DescentWorld } from './wallDescent.ts'

const near = (a: number, b: number, by = 1e-6, what = ''): void => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b}`)
const { gain } = SURGE_METER

// ---- the gauge
{
  const m = new SurgeMeter()
  assert.equal(m.add('flip'), 0, 'a flip with no fight about pays nothing')
  near(m.add('blow'), gain.blow)
  near(m.add('blow', { combo: 3 }), gain.blow * 1.1)
  near(m.add('blow', { combo: 99 }), gain.blow * 1.5, 1e-6, 'the combo share has an end')
  near(m.add('blow', { foes: 50 }), gain.blow * 1.75, 1e-6, 'so has the crowd')
  near(m.add('blow', { combo: 0, foes: 0 }), gain.blow)
  near(m.add('parry'), gain.parry * 1.25, 1e-6, 'going over to a parry')
  near(m.add('perfectParry'), gain.perfectParry)
  near(m.add('flip'), gain.flip * 1.25)
  assert.equal(m.add('flip'), 0, 'no flipping on the spot')
  m.step(SURGE_METER.flipGap + 0.01)
  near(m.add('flip'), gain.flip)
  m.step(SURGE_METER.fightTime)
  assert.equal(m.add('flip'), 0, 'flips do not keep a fight going')
  m.engage()
  assert.ok(m.add('flip') > 0, 'being hit is a fight')
}
{
  const m = new SurgeMeter()
  assert.equal(m.spend(), false)
  let n = 0
  while (!m.ready && n < 999) {
    m.add('blow')
    n++
  }
  assert.equal(n, 25, 'blows alone')
  assert.equal(m.filled, 1)
  assert.equal(m.add('perfectParry'), 0, 'full is full')
  assert.equal(m.filled, 1)
  m.step(1000)
  assert.ok(m.ready, 'it never drains')
  assert.ok(m.spend())
  assert.equal(m.value, 0)
  m.refund()
  near(m.share, SURGE_METER.refund)
  m.refund(NaN)
  assert.ok(!(m.value > 100))
  m.reset()
  assert.equal(m.value, 0)
}

// ---- fight and technique
const at = { x: 3, y: 1, z: -2, yaw: 0.7 }
const full = (f: FactionId): ElementalSurge => {
  const s = new ElementalSurge(f)
  while (!s.meter.ready) s.did('perfectParry')
  return s
}
/** Foes all about, near and far, standing still or moved as the technique says. */
const crowd = (): Foe[] => {
  const out: Foe[] = []
  for (let r = 1; r <= 16; r += 1.5) for (let k = 0; k < 12; k++) out.push({ id: out.length, x: at.x + Math.sin(k * 0.52) * r, y: at.y, z: at.z + Math.cos(k * 0.52) * r })
  return out
}
interface Run {
  hits: Map<number, { t: number; damage: number }>
  blast: { t: number; blast: Blast } | null
  free: number
  foes: Foe[]
}
const run = (s: ElementalSurge, dt: number, world?: DescentWorld, from = at): Run => {
  const foes = crowd()
  const r: Run = { hits: new Map(), blast: null, free: 0, foes }
  assert.ok(s.unleash(from, world))
  assert.equal(s.meter.value, 0)
  assert.equal(s.unleash(from, world), false)
  for (let t = dt; t < 5; t += dt) {
    for (const e of s.step(dt, foes) as SurgeEvent[]) {
      if (e.kind === 'hit') {
        assert.ok(!r.hits.has(e.id), 'nobody is hit twice')
        assert.ok(r.blast, 'no hit before the blow')
        r.hits.set(e.id, { t, damage: e.damage })
      } else if (e.kind === 'blast') {
        assert.ok(e.late >= 0 && e.late < dt + 1e-9)
        r.blast = { t: t - e.late, blast: e.blast }
      } else if (e.kind === 'draw') {
        foes[e.id].x += e.dx
        foes[e.id].z += e.dz
      } else r.free = t
    }
    if (s.busy) assert.equal(s.did('perfectParry'), 0, 'it does not pay for itself')
  }
  return r
}
for (const f of FACTION_IDS) {
  const u = ULTIMATES[f]
  const runs = [1 / 30, 1 / 60, 1 / 120].map((dt) => run(full(f), dt))
  for (const [i, r] of runs.entries()) {
    const dt = [1 / 30, 1 / 60, 1 / 120][i]
    near(r.blast!.t, u.windup, 1e-6, `${f}: the blow comes on time`)
    near(r.free, u.windup + u.recover, dt * 1.01 + 1e-6, `${f}: free again`)
    assert.ok(r.hits.size > 5, `${f} hits`)
    if (f !== 'gale') {
      assert.deepEqual([...r.hits.keys()].sort((a, b) => a - b), [...runs[1].hits.keys()].sort((a, b) => a - b), `${f}: the same foes at any frame rate`)
      // each as the front comes to them, never before
      for (const [id, h] of r.hits) {
        const d = blastDistance(r.blast!.blast, r.foes[id])!, age = h.t - u.windup
        assert.ok(blastFront(f, age, u.reach) >= d - 1e-6)
        assert.ok(age <= dt * 1.01 || blastFront(f, age - dt * 1.01, u.reach) <= d + 1e-6, `${f}: late`)
      }
    }
  }
  // one long hitch: everybody in it is still met, once
  const s = full(f)
  s.unleash(at)
  const all = s.step(6, crowd())
  assert.equal(all.filter((e) => e.kind === 'blast').length, 1)
  assert.equal(all.filter((e) => e.kind === 'free').length, 1)
  assert.ok(all.filter((e) => e.kind === 'hit').length > 5)
  assert.ok(!s.busy && s.did('blow') > 0)
  // the front runs from nothing to the whole reach and never back
  let was = -1
  for (let t = -0.1; t < 3; t += 0.01) {
    const now = blastFront(f, t, 10)
    assert.ok(now >= was - 1e-9 && now <= 10)
    was = now
  }
  near(was, 10)
  assert.ok(u.delay + u.run < u.life)
}
// the vortex draws in, and stops short of the fighter
{
  const r = run(full('gale'), 1 / 60)
  const b = r.blast!.blast
  for (const id of r.hits.keys()) assert.ok(Math.hypot(r.foes[id].x - at.x, r.foes[id].z - at.z) >= 0.95, 'it does not pile them on the fighter')
  const far: Foe = { id: 0, x: at.x + 7, y: at.y, z: at.z }
  assert.ok(vortexPull(b, far, 0.2)!.x < 0)
  assert.equal(vortexPull(b, far, ULTIMATES.gale.delay), null)
  assert.equal(vortexPull(b, { ...far, x: at.x + 30 }, 0.2), null)
  assert.equal(vortexPull({ ...b, faction: 'flame' }, far, 0.2), null)
}
// shapes, strength
{
  const b = (faction: FactionId, drop = 0): Blast => ({ faction, x: 0, y: 0, z: 0, yaw: Math.PI / 2, drop })
  const p = (x: number, z: number, y = 0): Foe => ({ id: 1, x, y, z })
  assert.ok(blastDistance(b('tide'), p(8, 0)) !== null, 'ahead is +X at a quarter turn')
  assert.equal(blastDistance(b('tide'), p(-3, 0)), null, 'nobody behind the wave')
  assert.equal(blastDistance(b('tide'), p(2, blastHalf('tide', 2, 13) + 1)), null)
  assert.equal(blastDistance(b('flame'), p(0, 8.6)), null)
  assert.ok(blastDistance(b('flame', 6), p(0, 8.6)) !== null, 'further from high up')
  assert.equal(blastDistance(b('flame'), p(1, 0, ULTIMATE_HIGH + 0.1)), null, 'not up on the wall')
  assert.ok(blastReach('stone', 1000) <= ULTIMATES.stone.reach * (1 + FROM_HEIGHT.reachMost) + 1e-9)
  for (const f of FACTION_IDS) {
    const close = blastHit(b(f), p(1, 0), 0.6), edge = blastHit(b(f), p(ULTIMATES[f].reach, 0), ULTIMATES[f].reach)
    assert.ok(close.damage > edge.damage)
    near(edge.damage, ULTIMATES[f].damage * ULTIMATES[f].edge)
    near(Math.hypot(close.pushX, close.pushZ), ULTIMATES[f].push, 1e-6)
    assert.ok(close.pushX > 0)
    assert.ok(blastHit(b(f, 8), p(1, 0), 0.6).damage > close.damage)
    assert.ok(Number.isFinite(blastHit(b(f), p(0, 0), 0).pushX), 'somebody on the very spot')
  }
}
// knocked out of it, a new match
{
  const s = full('tide')
  s.unleash(at)
  s.step(0.3)
  assert.ok(s.gathered > 0.3 && s.gathered < 0.4)
  assert.ok(s.interrupt())
  near(s.meter.share, SURGE_METER.refund)
  assert.equal(s.step(2, crowd()).length, 0, 'no blow after it')
  const t = full('tide')
  t.unleash(at)
  t.step(1)
  assert.equal(t.interrupt(), false, 'too late')
  t.reset('gale')
  assert.equal(t.step(1, crowd()).length, 0)
  assert.equal(t.faction, 'gale')
  // pushed during the wind-up: the blow comes where they are now
  const v = full('stone')
  v.unleash(at)
  v.step(0.5, [], at)
  const e = v.step(0.5, [], { ...at, x: 9 }).find((q) => q.kind === 'blast')
  assert.ok(e && e.kind === 'blast' && e.blast.x === 9)
}

// ---- down off the walls: a wall walk 6 m up with merlons to 7.2 along its edge, the ground below, a house further on
const wall: DescentWorld = {
  top: (_x, z) => (z < 1 ? 6 : z < 1.6 ? 7.2 : z > 9 && z < 14 ? 5 : 0),
  free: (_x, z) => z > 2.2 && z < 30 && !(z > 8.6 && z < 14.4),
}
const up = { x: 0, y: 6, z: 0.3, yaw: 0 }
{
  const d = planDescent(up, 0, wall)!
  assert.ok(d)
  near(d.to.z - up.z, DESCENT.wish)
  near(d.drop, 6)
  let was = descentAt(d, 0).y
  for (let k = 0; k <= 200; k++) {
    const t = (d.time * k) / 200, p = descentAt(d, t)
    assert.ok(p.y >= wall.top(p.x, p.z) - 1e-6, `through the wall at ${p.z}`)
    if (k) near((p.y - was) / (d.time / 200), descentSpeed(d, t - d.time / 400), 0.05)
    was = p.y
  }
  assert.deepEqual(descentAt(d, d.time), d.to)
  assert.deepEqual(descentAt(d, 99), d.to)
  // from anywhere on the walk, right behind the battlement too
  for (let z = -1.5; z <= 0.7; z += 0.1) {
    const q = planDescent({ ...up, z }, 0, wall)!
    assert.ok(q, `no way down from ${z}`)
    for (let k = 0; k <= 100; k++) {
      const p = descentAt(q, (q.time * k) / 100)
      assert.ok(p.y >= wall.top(p.x, p.z) - 1e-6, `from ${z}: through the wall at ${p.z}`)
    }
  }
  // a wish on the house's roof is moved off it; nowhere to land, no drop, a wall in the way: none
  const e = planDescent(up, 0, wall, 10.5)!
  assert.ok(wall.free!(e.to.x, e.to.z))
  assert.equal(planDescent(up, 0, { ...wall, free: () => false }), null)
  assert.equal(planDescent(up, Math.PI, wall), null, 'the walk behind them is no drop')
  assert.equal(planDescent(up, 0, { top: (_x, z) => (z < 1 ? 6 : z < 2 ? 12 : 0) }), null)
  assert.equal(planDescent({ x: 0, y: 0, z: 5 }, 0, { top: () => 0 }), null)
}
for (const f of FACTION_IDS) {
  const s = full(f)
  assert.ok(s.unleash(up, wall))
  assert.ok(s.untouchable && !s.interrupt())
  let landed: Blast | null = null
  for (let i = 0; i < 200 && !landed; i++) {
    const p = s.diving()
    assert.ok(p)
    for (const e of s.step(1 / 60)) if (e.kind === 'blast') landed = e.blast
  }
  assert.ok(landed && landed.y === 0 && landed.drop === 6 && landed.z > 2.2)
  assert.equal(s.diving(), null)
  assert.ok(!s.untouchable)
  // with a world but no drop it is a cast on the spot
  const g = full(f)
  assert.ok(g.unleash({ x: 0, y: 0, z: 5, yaw: 0 }, { top: () => 0 }))
  assert.equal(g.phase, 'windup')
}

// ---- what is seen is where it hits
{
  for (const seed of [0, 0.31, 0.99]) {
    const ice = glacier(20, 13, seed)
    assert.ok(ice.length > 0 && ice.length <= 20)
    for (const b of ice) assert.ok(b.ahead <= 13 && Math.abs(b.left) <= blastHalf('tide', 13, 13) + 0.5)
    const rock = plates(24, 8.5, seed)
    assert.equal(rock.length, 24)
    for (const p of rock) assert.ok(p.out <= 8.5 * 1.05 && p.at <= ULTIMATES.stone.run && p.wide > 0)
    // each rears up as the front comes by
    for (const p of rock) if (p.out < 8.5) near(blastFront('stone', p.at, 8.5), p.out, 1e-6)
  }
}
console.log('elemental-ultimate-surge: ok')
