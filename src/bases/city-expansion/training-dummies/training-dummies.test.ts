// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning <this file>
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { buildShapes } from '../../walker/index.ts'
import { SparringFx } from './fx.ts'
import { createTrainingTargets, hitTarget, targetsPlacement, type HitReport, type StrikeKind } from './index.ts'
import { BODY, FACE_Y, PLAN, planYard, standFor, type Box, type TargetKind } from './plan.ts'
import { sceneryShapes } from './scenery.ts'
import { Bout, SIM, aimShot, crossing, elementEdge, fallOf, land, newTarget, ringScore, stepTarget, type TargetState } from './sim.ts'
import { LAYER_IDS, paintLayer, surfacesHeld } from './surfaces.ts'
import { arrowShape, beadShape, elbowAngle, targetShape } from './targets.ts'

const near = (a: number, b: number, e: number, what: string): void => assert.ok(Math.abs(a - b) <= e, `${what}: ${a} is not ${b}`)
const KINDS: readonly TargetKind[] = ['dummy', 'armoured', 'quintain', 'core', 'butt', 'runner']

// ---- the plan ----
const inBox = (b: Box, x: number, z: number, r: number): boolean => {
  const dx = x - b.x
  const dz = z - b.z
  const u = Math.abs(dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw))
  const v = Math.abs(dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw))
  return Math.hypot(Math.max(0, u - b.hx), Math.max(0, v - b.hz)) < r
}
for (const faction of FACTION_IDS) {
  const sides = new Set<number>()
  for (let seed = 0; seed < 60; seed++) {
    for (const size of [PLAN.minSize, PLAN.size, PLAN.maxSize]) {
      const p = planYard(faction, seed, size, size)
      assert.deepEqual(p, planYard(faction, seed, size, size), 'the same seed gives the same yard')
      sides.add(p.side)
      assert.equal(new Set(p.targets.map((t) => t.id)).size, p.targets.length)
      for (const k of KINDS) if (k !== 'butt' || p.lanes.length > 1) assert.ok(p.targets.some((t) => t.kind === k), `${k} is there`)
      for (const t of p.targets) {
        assert.ok(Math.abs(t.x) + BODY[t.kind].radius < p.width / 2 && Math.abs(t.z) + 0.5 < p.depth / 2, `${t.id} is inside`)
        const s = standFor(p, t)
        for (const b of p.solids) assert.ok(!inBox(b, s.x, s.z, 0.35), `${faction} ${seed} ${size}: room to stand at ${t.id}`)
        for (const o of p.targets) if (o !== t) assert.ok(Math.hypot(o.x - t.x, o.z - t.z) > 1.9, `${t.id} and ${o.id} stand clear of each other`)
      }
      for (const l of p.lanes) {
        assert.ok(l.distance > 4.5, 'a lane is worth shooting down')
        for (const b of p.solids) {
          for (let z = l.lineZ - 0.2; z > l.lineZ - l.distance + 0.7; z -= 0.4) assert.ok(!inBox(b, l.x, z, 0.3), 'nothing stands in a lane')
        }
      }
      for (const b of p.solids) assert.ok(!inBox(b, (p.gate.x0 + p.gate.x1) / 2, p.depth / 2 - PLAN.edge, 0.9), 'the gate is open')
    }
  }
  assert.equal(sides.size, 2, 'the seed turns the yard about')
}
assert.ok(JSON.stringify(planYard('stone', 1)) !== JSON.stringify(planYard('stone', 2)))
assert.equal(planYard('tide', 1, 3, 900).width, PLAN.minSize)
assert.equal(planYard('tide', 1, 3, 900).depth, PLAN.maxSize)
assert.equal(planYard('tide', 1, NaN).width, PLAN.size)

// ---- how a target takes a blow ----
const spot = (kind: TargetKind) => planYard('flame', 4).targets.find((t) => t.kind === kind)!
const fresh = (kind: TargetKind): TargetState => newTarget({ ...spot(kind), yaw: 0 })
const lean = (s: TargetState): number => Math.hypot(s.tx, s.tz)
function peak(kind: TargetKind, strike: StrikeKind, dt = 1 / 60): number {
  const s = fresh(kind)
  land(s, { power: 20, strike }, 'flame')
  let most = 0
  for (let t = 0; t < 1; t += dt) {
    stepTarget(s, dt)
    most = Math.max(most, lean(s))
  }
  return most
}
{
  const s = fresh('dummy')
  assert.ok(land(s, { power: 20 }, 'flame'))
  stepTarget(s, 0.05)
  assert.ok(s.tz < -0.05 && Math.abs(s.tx) < 0.01, 'it leans the way it was struck')
  assert.ok(peak('dummy', 'light') < peak('dummy', 'heavy') && peak('dummy', 'heavy') < peak('dummy', 'finisher'), 'harder blows throw it further')
  assert.ok(peak('dummy', 'light') > 0.12 && peak('dummy', 'finisher') <= SIM.most + 1e-6)
  assert.ok(peak('armoured', 'heavy') < peak('dummy', 'heavy'))
  near(peak('dummy', 'heavy', 1 / 30), peak('dummy', 'heavy', 1 / 120), 0.03, 'the frame rate does not change it')
  for (let t = 0; t < 12; t += 1 / 60) stepTarget(s, 1 / 60)
  assert.ok(!s.awake && lean(s) === 0 && s.hp === s.maxHp, 'left alone it stands still and mends')
  assert.equal(land(s, { power: NaN }, 'flame'), null)
  assert.equal(land(s, { power: -5 }, 'flame'), null)
  assert.ok(!s.awake)
}
{
  // struck off its middle it turns, away from the blow; the free beam goes on turning
  const q = fresh('quintain')
  land(q, { power: 20, point: { x: q.spot.x + 0.86, y: 1.3, z: q.spot.z }, dir: { x: 0, z: -1 } }, 'flame')
  assert.ok(q.spin > 3, 'its shield goes back: about y, that is a turn the positive way')
  for (let i = 0; i < 60; i++) stepTarget(q, 1 / 60)
  assert.ok(q.turn > 1.5)
}
{
  // beaten down, it lies, cannot be struck, and gets up whole
  const s = fresh('dummy')
  const l = land(s, { power: 1e4, dir: { x: 1, z: 0 } }, 'flame')
  assert.ok(l?.downed)
  assert.equal(land(s, { power: 5 }, 'flame'), null)
  for (let t = 0; t < 1.4; t += 1 / 60) stepTarget(s, 1 / 60)
  assert.ok(s.tx > 1.1, 'flat on the ground')
  for (let t = 0; t < 2.4; t += 1 / 60) stepTarget(s, 1 / 60)
  assert.ok(s.down === 0 && s.hp === s.maxHp && lean(s) < 0.2)
}
{
  // elements: marks, and the core's two edges
  const s = fresh('dummy')
  land(s, { power: 10, element: 'flame', strike: 'heavy' }, 'flame')
  const burnt = s.scorch
  assert.ok(burnt > 0.3)
  land(s, { power: 10, element: 'tide' }, 'flame')
  assert.ok(s.wet > 0.2)
  land(s, { power: 10, element: 'stone' }, 'flame')
  assert.ok(s.dust > 0.1)
  land(s, { power: 10, element: 'gale', strike: 'heavy' }, 'flame')
  assert.equal(s.dust, 0)
  assert.equal(elementEdge('core', 'flame', 'tide'), SIM.weak)
  assert.equal(elementEdge('core', 'flame', 'gale'), SIM.strong)
  assert.equal(elementEdge('core', 'flame', null), 1)
  assert.equal(elementEdge('dummy', 'flame', 'tide'), 1)
  for (const f of FACTION_IDS) assert.equal(FACTION_IDS.filter((e) => elementEdge('core', f, e) > 1).length, 1)
}
assert.equal(ringScore(0, 0.6), 10)
assert.equal(ringScore(0.59, 0.6), 1)
assert.equal(ringScore(0.61, 0.6), 0)
assert.equal(ringScore(NaN, 0.6), 0)

// ---- the bout ----
{
  const b = new Bout()
  const l = land(fresh('dummy'), { power: 30 }, 'flame')!
  for (let i = 1; i <= 4; i++) {
    assert.equal(b.add(l, false), i)
    b.update(0.4)
  }
  assert.equal(b.read().combo, 4)
  near(b.read().dps, 120 / 1.6, 0.01, 'damage a second')
  b.update(SIM.combo)
  assert.equal(b.read().combo, 0)
  assert.equal(b.read().bestCombo, 4)
  b.update(10)
  assert.equal(b.read().dps, 0)
  b.reset()
  assert.deepEqual(b.read(), Bout.empty())
}

// ---- shots ----
for (const e of [null, ...FACTION_IDS]) {
  const a = { x: 0, y: 1.5, z: 0 }
  const to = { x: 0.4, y: 1.1, z: -13 }
  const w = aimShot(a, to, e)
  near(a.y + w.vy * w.time - (fallOf(e) * w.time ** 2) / 2, to.y, 1e-9, 'an aimed shot comes down on its mark')
}
{
  const s = fresh('butt')
  const { x, z } = s.spot
  assert.ok(crossing(s, x, FACE_Y.butt, z + 3, x, FACE_Y.butt, z - 3) > 0)
  assert.equal(crossing(s, x + 0.7, FACE_Y.butt, z + 3, x + 0.7, FACE_Y.butt, z - 3), -1)
  assert.equal(crossing(s, x, FACE_Y.butt, z - 3, x, FACE_Y.butt, z + 3), -1, 'not from behind')
  const d = fresh('dummy')
  assert.ok(crossing(d, d.spot.x, 1.2, d.spot.z + 2, d.spot.x, 1.2, d.spot.z - 2) > 0)
  assert.equal(crossing(d, d.spot.x, 2.5, d.spot.z + 2, d.spot.x, 2.5, d.spot.z - 2), -1, 'over its head')
}

// ---- shapes ----
for (const side of [-1, 1] as const) for (const high of [0, 1]) {
  const a = elbowAngle(side, high)
  assert.ok(a > 60 && a < 135, `an elbow bends like an elbow: ${a.toFixed(0)}`)
}
function checkShape(g: THREE.BufferGeometry, name: string, folds = 0): void {
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const l = g.getAttribute('aLayer')
  const ix = g.getIndex()!
  for (const a of ['position', 'normal', 'uv', 'color', 'aLayer']) for (const v of g.getAttribute(a).array) if (!Number.isFinite(v)) throw new Error(`${name}: ${a} holds ${v}`)
  for (const v of l.array) assert.ok(Number.isInteger(v) && v >= 0 && v < LAYER_IDS.length)
  const [a, b, c, e, f, m] = Array.from({ length: 6 }, () => new THREE.Vector3())
  let wrong = 0
  for (let i = 0; i < ix.count; i += 3) {
    const [i0, i1, i2] = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]
    a.fromBufferAttribute(p, i0)
    e.fromBufferAttribute(p, i1).sub(a)
    f.fromBufferAttribute(p, i2).sub(a)
    e.cross(f)
    if (e.length() < 1e-9) continue
    m.fromBufferAttribute(n, i0).add(b.fromBufferAttribute(n, i1)).add(c.fromBufferAttribute(n, i2))
    if (e.dot(m) < 0) wrong++
  }
  assert.ok(wrong <= folds, `${name}: ${wrong} of ${ix.count / 3} faces look the other way than they are lit`)
}
for (const f of FACTION_IDS) {
  for (const k of KINDS) {
    const g = targetShape(k, f, 3)
    // (padding folds into itself inside a bent elbow, out of sight)
    checkShape(g, `${f} ${k}`, k === 'dummy' || k === 'armoured' ? 45 : 0)
    g.computeBoundingBox()
    const b = g.boundingBox!
    assert.ok(b.min.y > -0.05 && b.max.y < 2.25, `${f} ${k} stands ${b.min.y} to ${b.max.y}`)
    if (k === 'dummy') assert.ok(b.max.y > 1.7 && b.max.y < 1.9, 'as tall as a person')
    const small = targetShape(k, f, 3, 0.55)
    assert.ok(small.getIndex()!.count < g.getIndex()!.count, 'fewer triangles on a phone')
  }
  const s = sceneryShapes(planYard(f, 3))
  checkShape(s.flat, `${f} floor`)
  checkShape(s.upright, `${f} scenery`)
}
checkShape(arrowShape('tide'), 'arrow')
checkShape(beadShape('tide'), 'bead')

// ---- the painted layers ----
for (const id of LAYER_IDS) {
  const n = 32
  const { colour, relief } = paintLayer(id, n)
  let lo = 255
  let hi = 0
  for (let i = 0; i < n * n; i++) {
    lo = Math.min(lo, colour[i * 4 + 1])
    hi = Math.max(hi, colour[i * 4 + 1])
    assert.ok(relief[i * 4 + 2] > 5, `${id} is no mirror`)
  }
  assert.ok(hi - lo > 12, `${id} is not one flat colour`)
}
assert.ok(paintLayer('iron', 32).relief.some((v, i) => i % 4 === 3 && v > 200))
assert.ok(paintLayer('wood', 32).relief.every((v, i) => i % 4 !== 3 || v === 0))

// ---- the whole yard ----
const run = (m: { update(dt: number): void }, seconds: number, dt = 1 / 60): void => {
  for (let t = 0; t < seconds; t += dt) m.update(dt)
}
for (const faction of FACTION_IDS) {
  const got: HitReport[] = []
  const m = createTrainingTargets({ faction, seed: 5, quality: 'low', position: { x: 40, y: 2, z: -12 }, yaw: 1.1, onHit: (r) => got.push(r) })
  const info = m.info()
  assert.ok(info.draws <= 11 && info.triangles < 60000, `${faction}: ${info.draws} draws, ${info.triangles} triangles`)
  // where a fight thinks a target is, is where it is drawn
  m.group.updateMatrixWorld(true)
  for (const u of m.units) {
    const t = m.plan.targets.find((o) => o.id === u.id)!
    const w = new THREE.Vector3(t.x, 0, t.z).applyMatrix4(m.group.matrixWorld)
    if (t.travel === 0) near(Math.hypot(w.x - u.x, w.z - u.z), 0, 1e-6, 'units are in the world')
  }
  const d = m.units.find((u) => u.id === 'dummy-1')!
  const r = hitTarget(m, 'dummy-1', { element: 'flame', power: 30, strike: 'heavy' })
  assert.ok(r && r.damage === 30 && r.combo === 1 && r.hp === r.maxHp - 30)
  assert.ok(Math.hypot(r!.point.x - d.x, r!.point.z - d.z) < 0.6 && r!.point.y > 3, 'reported in the world')
  assert.equal(hitTarget(m, 'nobody', { power: 30 }), null)
  assert.equal(hitTarget(m, 'dummy-1', { power: 30, point: { x: NaN, y: 0, z: 0 } }), null)
  assert.ok(m.info().bursts > 5)

  // every practice spot: a sweep from there strikes its target and nothing behind one's back
  for (const s of m.practiceSpots()) {
    const own = m.plan.targets.find((t) => t.id === s.target)!
    if (own.lane >= 0) continue
    run(m, 0.1)
    const hits = m.strike(s, s.yaw, { power: 10 })
    assert.deepEqual(hits.map((h) => h.id), [s.target])
    assert.equal(m.strike(s, s.yaw + Math.PI, { power: 10 }).length, 0)
  }

  // the lanes, with arrows and every element, the runner's too; a wide one goes into the logs
  m.reset()
  got.length = 0
  let sent = 0
  for (const e of [null, ...FACTION_IDS]) {
    for (let i = 0; i < m.laneCount; i++) {
      assert.ok(m.volley(i, { element: e, power: 5 }))
      sent++
    }
    run(m, 1.3)
  }
  assert.equal(got.length, sent, `${faction}: aimed shots strike`)
  assert.ok(got.every((h) => h.strike === 'shot' && h.score !== null && h.score >= 8), `near the middle: ${got.map((h) => h.score)}`)
  assert.equal(m.stats().shots, sent)
  assert.equal(m.stats().struck, sent)
  assert.equal(m.info().arrows, m.laneCount, 'arrows stay in the straw, bolts do not')
  assert.ok(m.volley(0, {}, { x: 0.95, y: 0 }))
  run(m, 1.5, 1 / 20)
  assert.equal(got.length, sent, 'a wide one misses')
  assert.equal(m.info().shots, 0)
  assert.equal(m.volley(9), false)
  run(m, 27, 0.1)
  assert.equal(m.info().arrows, 0, 'and are gathered up after a while')

  // the player's own shot, from anywhere
  const c = m.units.find((u) => u.id === 'core-1')!
  got.length = 0
  m.shoot({ x: c.x + 3, y: c.aimY, z: c.z }, { x: -1, y: 0, z: 0 }, { element: 'tide', power: 100 })
  run(m, 1)
  assert.deepEqual(got.map((h) => h.id), ['core-1'])
  m.shoot({ x: c.x, y: c.aimY, z: c.z }, { x: 0, y: 0, z: 0 })
  assert.equal(m.info().shots, 0)

  assert.ok(buildShapes(m.colliders()).every((s) => Number.isFinite(s.minX) && s.maxX > s.minX))
  // a long bout keeps every number a number and its pools their size
  for (let i = 0; i < 400; i++) {
    for (const u of m.units) m.hitTarget(u.id, { power: 40, element: FACTION_IDS[i % 4], strike: 'finisher' })
    m.volley(i % m.laneCount, { element: i % 2 ? null : faction })
    m.update(i % 50 ? 1 / 60 : 3)
  }
  m.group.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) assert.ok(o.instanceMatrix.array.every(Number.isFinite))
  })
  m.update(NaN)
  m.update(1 / 60, { x: 1e4, z: 0 })
  assert.equal(m.group.visible, false, 'far off it is not drawn')

  // all it holds is let go, once
  const parent = new THREE.Group()
  parent.add(m.group)
  let let_go = 0
  m.group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.addEventListener('dispose', () => let_go++)
  })
  const twin = createTrainingTargets({ faction, seed: 6, quality: 'low' })
  m.dispose()
  m.dispose()
  assert.equal(let_go, info.draws + (info.draws < 11 ? 1 : 0))
  assert.equal(parent.children.length, 0)
  assert.equal(surfacesHeld(), 1, 'a second yard keeps the pictures they share')
  twin.dispose()
  assert.equal(surfacesHeld(), 0)
  m.update(0.1)
}

// ---- in a starter base ----
for (const faction of FACTION_IDS) {
  for (let seed = 0; seed < 8; seed++) {
    const layout = starterBaseLayout(faction, seed)
    const place = targetsPlacement(layout)
    const zone = layout.zones.find((z) => z.id === 'training-ground')!
    const p = planYard(faction, seed, place.width, place.depth)
    // (turned a quarter)
    assert.ok(p.width <= zone.bounds.maxZ - zone.bounds.minZ + 1e-6 && p.depth <= zone.bounds.maxX - zone.bounds.minX + 1e-6, 'it fits its zone')
    const gate = { x: place.position.x + (Math.sin(place.yaw) * p.depth) / 2, z: place.position.z }
    assert.ok(Math.abs(gate.x) < Math.abs(place.position.x), 'its gate looks at the street')
  }
}

// ---- effects ----
{
  const fx = new SparringFx('low', 1, 0, 10)
  for (let i = 0; i < 300; i++) fx.burst({ x: 0, y: 1, z: 0, dx: 0, dy: 0, dz: -1, element: FACTION_IDS[i % 4], strike: 'finisher', body: 'soft' })
  assert.ok(fx.born > fx.cards, 'the pool goes round')
  fx.update(0.016)
  assert.ok(fx.live)
  for (let i = 0; i < 200; i++) fx.update(0.05)
  assert.ok(!fx.live)
  fx.dispose()
}
console.log('training-dummies ok')
