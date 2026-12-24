import assert from 'node:assert/strict'
import * as THREE from 'three'
import { HORDE, H_FREE, newHorde, orderLine, rankSpots, spawnHorde, stepHorde, type HordeFoe } from '../../game/horde.ts'
import { paceOf } from './hud.ts'
import { HORDE_KEYS, LOAD, LodInstances, NearBand, SIEGE_LIMITS, SiegeLoad, SiegePerf, SlotPool, SmoothView, StepPacer, UpdateThrottle, auditScene, detectTier, updateInterval, type DeviceHints } from './index.ts'

const near = (a: number, b: number, e: number, m: string) => assert(Math.abs(a - b) <= e, `${m}: ${a} is not ${b}`)
const F = 1 / 60

// ---- tiers ----
{
  const d = (o: Partial<DeviceHints>): DeviceHints => ({ touch: false, cores: 8, memory: 0, gpu: '', ...o })
  assert.equal(detectTier(d({})).tier, 'high')
  assert.equal(detectTier(d({ gpu: 'ANGLE (Intel, Intel(R) UHD Graphics 620)' })).tier, 'medium')
  assert.equal(detectTier(d({ gpu: 'Google SwiftShader' })).tier, 'low')
  // phones: never High, whatever they say
  assert.equal(detectTier(d({ touch: true, cores: 6, gpu: 'Apple GPU' })).tier, 'medium')
  assert.equal(detectTier(d({ touch: true, memory: 8, gpu: 'Adreno (TM) 740' })).tier, 'medium')
  assert.equal(detectTier(d({ touch: true, memory: 8, gpu: 'Mali-G78' })).tier, 'medium')
  assert.equal(detectTier(d({ touch: true, memory: 4, gpu: 'Adreno (TM) 506' })).tier, 'low')
  assert.equal(detectTier(d({ touch: true, gpu: 'Mali-T830' })).tier, 'low')
  assert.equal(detectTier(d({ touch: true, memory: 2 })).tier, 'low')
  // (a browser that says nothing is not a weak phone)
  assert.equal(detectTier(d({ touch: true, cores: 0 })).tier, 'medium')
  assert.equal(SIEGE_LIMITS.medium.soldiers, HORDE.cap.phone)
  assert.equal(SIEGE_LIMITS.high.soldiers, HORDE.cap.desktop)
  for (const k of ['soldiers', 'near', 'shots', 'simHz', 'drawCalls', 'triangles'] as const) assert(SIEGE_LIMITS.low[k] <= SIEGE_LIMITS.medium[k] && SIEGE_LIMITS.medium[k] <= SIEGE_LIMITS.high[k], k)
  assert.deepEqual([paceOf(60), paceOf(45), paceOf(20)], ['good', 'late', 'slow'])
}

// ---- throttle: near ones every frame, far ones in turns, nobody loses time ----
{
  assert.equal(updateInterval(5), 0)
  assert(updateInterval(5, false) > 0, 'out of view waits')
  assert(updateInterval(30) < updateInterval(60) && updateInterval(60) < updateInterval(200))
  assert.equal(updateInterval(5, true, 3), 0, 'load never slows the near ones')
  const N = 120, t = new UpdateThrottle(N)
  const got = new Float64Array(N), turns = new Uint16Array(N)
  let most = 0
  for (let f = 0; f < 600; f++) {
    t.begin(F, 0, 0)
    for (let i = 0; i < N; i++) {
      const dt = t.due(i, i < 20 ? 5 : 100, 0)
      got[i] += dt
      if (dt > 0) turns[i]++
    }
    assert.equal(t.ran + t.held, N)
    if (f > 0) most = Math.max(most, t.ran)
  }
  for (let i = 0; i < N; i++) near(got[i], 10, i < 20 ? 1e-3 : 0.14, `time of ${i}`)
  assert.equal(turns[0], 600)
  near(turns[50], 80, 2, 'a far one runs 8 times a second')
  assert(most < 20 + 22, `far ones share the frames: ${most} at once`)
  // struck: next frame, with the time it is owed
  for (let f = 0; f < 3; f++) { t.begin(F, 0, 0); t.due(60, 100, 0) }
  t.wake(60)
  t.begin(F, 0, 0)
  assert(t.due(60, 100, 0) > 0)
  // coming near ends the wait at once
  t.begin(F, 0, 0)
  assert(t.due(60, 3, 0) > 0)
  t.begin(1, 0, 0); t.due(61, 100, 0); t.reset(61); t.begin(F, 0, 0)
  assert(t.due(61, 100, 0) <= F + 1e-6, 'a new unit owes nothing')
}

// ---- pacer ----
{
  for (const fps of [30, 60, 90, 120]) {
    const p = new StepPacer()
    let n = 0, time = 0
    for (let f = 0; f < fps * 10; f++) { n += p.run(1 / fps, 30, (dt) => (time += dt)); assert(p.alpha >= 0 && p.alpha <= 1) }
    near(n, 300, 1, `30 steps a second at ${fps} fps`)
    near(time, 10, 0.05, 'and all the time')
  }
  const p = new StepPacer()
  assert.equal(p.run(5, 30, () => {}), 3)
  assert.equal(p.run(F / 4, 30, () => {}), 0, 'a stall is not made up for')
}

// ---- drawn between the steps ----
{
  const run = (paced: boolean) => {
    const h = newHorde(200, 'samurai', 3)
    for (const [k, s] of rankSpots(0, 40, Math.PI, 180, 20, 1.6).entries()) spawnHorde(h, k % 10 < 3 ? 'bow' : 'sword', 0, s.x, s.z, Math.PI)
    orderLine(h, 0, 'charge', 0, 0)
    const foes: HordeFoe[] = [{ x: 0, z: 0, y: 0, alive: true }]
    const v = new SmoothView(h, HORDE_KEYS), p = new StepPacer()
    let jump = 0, moved = 0, still = 0, damage = 0
    const last = new Float32Array(200)
    for (let f = 0; f < 60 * 8; f++) {
      if (paced) p.run(F, 30, (dt) => { stepHorde(h, dt, foes); for (let k = 0; k < h.hitCount; k++) damage += h.hits[k].damage }, () => v.keep())
      else { v.keep(); stepHorde(h, F, foes); for (let k = 0; k < h.hitCount; k++) damage += h.hits[k].damage }
      v.blend(paced ? p.alpha : 1)
      for (let i = 0; i < 180; i++) {
        const d = Math.abs(v.view.z[i] - last[i])
        if (f > 60 && f < 240) { jump = Math.max(jump, d); if (d > 1e-4) moved++; else still++ }
        last[i] = v.view.z[i]
      }
    }
    return { jump, moved: moved / (moved + still), damage, v, h }
  }
  const a = run(false), b = run(true)
  assert(b.moved > 0.95 * a.moved, `paced soldiers move in every frame: ${b.moved} against ${a.moved}`)
  assert(b.jump < a.jump * 1.6 + 0.01, `and no further at once: ${b.jump} against ${a.jump}`)
  assert(a.damage > 0 && b.damage > a.damage * 0.6 && b.damage < a.damage * 1.6, `the fight is as hard: ${b.damage} against ${a.damage}`)
  // reads through; the real one is untouched
  assert.equal(b.v.view.alive, b.h.alive)
  assert(b.v.view.state === b.h.state && b.v.view.x !== b.h.x)
  // a new owner of a slot does not slide across the field; angles turn the short way
  const s = { x: new Float32Array([0, 0]), yaw: new Float32Array([3, 0]), time: 1 }
  const w = new SmoothView(s, { line: { x: 1 }, turn: ['yaw'], clock: ['time'] })
  s.x[0] = 0.5; s.x[1] = 40; s.yaw[0] = -3; s.time = 2
  w.blend(0.5)
  near(w.view.x[0], 0.25, 1e-6, 'half way')
  assert.equal(w.view.x[1], 40)
  near(w.view.yaw[0], Math.PI, 0.01, 'the short way round')
  assert.equal(w.view.time, 1.5)
  assert.equal(s.time, 2)
  assert.throws(() => new SmoothView({ a: 1 }, { line: { a: 1 } }))
  assert(H_FREE > 0)
}

// ---- near band ----
{
  const b = new NearBand()
  const frame = (n: number, spread: number, least = 4) => {
    b.begin(0, 0, 20)
    for (let i = 0; i < n; i++) b.add(((i + 0.5) / n) * spread, 0)
    return b.end(F, 28, least)
  }
  assert.equal(frame(10, 20), 20, 'an open field: as far as it goes')
  const d = frame(200, 20, 1)
  let inside = 0
  for (let i = 0; i < 200; i++) if (((i + 0.5) / 200) * 20 < d) inside++
  assert(inside <= 28 && inside > 18, `a breach: ${inside} in detail`)
  assert.equal(frame(500, 3), 4, 'never nearer than that')
  const next = frame(10, 20)
  assert(next > 4 && next < 4.2, 'out again slowly')
}

// ---- load ----
{
  const l = new SiegeLoad()
  const go = (s: number, ms: number) => { for (let t = 0; t < s; t += F) l.frame(F, ms, 7) }
  go(5, 5); assert.equal(l.step, 0)
  l.frame(F, 400, 7); go(1, 5); assert.equal(l.step, 0, 'one stall is nothing')
  go(4, 12); assert.equal(l.step, LOAD.steps.length - 1)
  go(1, 12); assert.equal(l.step, LOAD.steps.length - 1)
  go(3, 5); assert.equal(l.step, LOAD.steps.length - 1, 'near the limit it stays')
  go(30, 1); assert.equal(l.step, 0)
  // work that only fits with less: no see-saw
  let changes = 0
  for (let t = 0; t < 60; t += F) if (l.frame(F, l.step === 0 ? 9 : 3.5, 7)) changes++
  assert(changes <= 9, `${changes} changes in a minute`)
}

// ---- pool ----
{
  const p = new SlotPool(4)
  const s = [p.take(), p.take(), p.take(), p.take()]
  assert.equal(new Set(s).size, 4)
  assert.equal(p.take(false), -1)
  assert.equal(p.take(), s[0], 'full: the oldest gives way')
  assert.equal(p.take(), s[1])
  p.free(s[2]); p.free(s[2]); p.free(99)
  assert.equal(p.count, 3)
  assert(!p.has(s[2]) && p.has(s[3]))
  assert.equal(p.take(true, 3), s[3], 'a tier may use less of it')
  for (let k = p.count - 1; k >= 0; k--) p.free(p.live[k])
  assert.equal(p.count, 0)
  // a long siege: always the same places
  for (let i = 0; i < 5000; i++) { p.take(); if (i % 3 === 0) p.free(p.live[i % p.count]) ; assert(p.count <= 4) }
  assert.equal(new Set(p.live).size, 4)
}

// ---- copies, and the audit ----
{
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 2, 0.1, 500)
  cam.position.set(0, 2, 0); cam.lookAt(0, 2, 10); cam.updateMatrixWorld()
  const fine = new THREE.SphereGeometry(1, 16, 12), rough = new THREE.SphereGeometry(1, 6, 4), mat = new THREE.MeshBasicMaterial()
  const L = new LodInstances(scene, [{ geometry: fine, to: 20, shadow: true }, { geometry: rough, to: 100 }], mat, 50)
  L.place(0, 0, 2, 10); L.place(1, 0, 2, 50, 1, 2); L.place(2, 0, 2, -30); L.place(3, 0, 2, 200)
  L.update(cam)
  assert.deepEqual([L.meshes[0].count, L.meshes[1].count, L.drawn, L.culled], [1, 1, 2, 2])
  const m = new THREE.Matrix4()
  L.meshes[1].getMatrixAt(0, m)
  near(m.elements[14], 50, 1e-4, 'packed to the front')
  near(new THREE.Vector3().setFromMatrixScale(m).x, 2, 1e-4, 'with its size')
  // no flicker at the edge
  L.place(0, 0, 2, 20.5); L.update(cam); assert.equal(L.meshes[1].count, 2)
  L.place(0, 0, 2, 19.5); L.update(cam); assert.equal(L.meshes[1].count, 2)
  L.place(0, 0, 2, 17); L.update(cam); assert.equal(L.meshes[0].count, 1)
  L.hide(0); L.update(cam); assert(!L.meshes[0].visible)
  assert.equal(L.meshes[0].instanceMatrix.updateRanges.length, 1, 'ranges do not pile up')

  assert.equal(auditScene(scene, cam, SIEGE_LIMITS.low).rows.length, 0)
  const crates = new THREE.Group()
  crates.name = 'crates'
  for (let i = 0; i < 12; i++) { const c = new THREE.Mesh(rough, mat); c.position.set(i - 6, 2, 30); crates.add(c) }
  const lost = new THREE.InstancedMesh(rough, mat, 60)
  lost.name = 'lost'
  for (let i = 0; i < 60; i++) lost.setMatrixAt(i, m.makeTranslation(i, 0, -50))
  scene.add(crates, lost)
  const a = auditScene(scene, cam, { ...SIEGE_LIMITS.low, drawCalls: 5 })
  const row = (what: string) => a.rows.find((r) => r.what === what)
  assert.equal(row('instance these')?.name, 'crates')
  assert.equal(row('instance these')?.n, 12)
  assert.equal(row('copies off screen')?.name, 'lost')
  assert(row('too many draw calls'))
  assert.equal(a.calls, 14)
  assert.equal(a.shadowCalls, 0)
  L.dispose()
  assert.equal(L.group.parent, null)
}

// ---- all together ----
{
  let clock = 0
  const s = new SiegePerf({ device: { touch: true, cores: 8, memory: 0, gpu: '' }, now: () => clock })
  const cam = new THREE.PerspectiveCamera()
  s.setTier('high')
  assert.equal(s.tier, 'medium', 'a phone stays a phone')
  let steps = 0
  const frame = (ms: number) => { s.begin(F, cam); s.rules(() => { steps++ }); for (let i = 0; i < 100; i++) s.soldier(i / 10, 0); const d = s.crowdFrom(); clock += ms; s.end(); return d }
  for (let i = 0; i < 60; i++) frame(2)
  near(steps, 30, 1, 'half the frames step the rules')
  const calm = frame(2)
  steps = 0
  for (let i = 0; i < 300; i++) frame(15)
  assert(s.load.step === LOAD.steps.length - 1 && steps < 130, 'busy: fewer steps')
  assert(frame(15) <= calm, 'and less in detail')
  s.setTier('low')
  assert.equal(s.load.step, 0)
  assert.equal(s.tier, 'low')
}

console.log('perf.test.ts ok')
