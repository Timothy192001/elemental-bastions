import assert from 'node:assert/strict'
import { Group, Mesh, PerspectiveCamera } from 'three'
import { FACTION_IDS, makeRng } from '../../core/index.ts'
import { distanceToPolygon, isWalkable, starterBaseLayout } from '../../layout/index.ts'
import { BLOW, SMITH, heatOf, pumpAt } from './blacksmithMotion.ts'
import { makePersonShapes } from './figure.ts'
import { MERCHANTS, BROWSE, Strollers, TALK } from './merchantStallLife.ts'
import { AT, BODY, GAIT, JOINT, POSE_SIZE, STAND, makeBones, mirror, passed, sample, solve, walk, type Track } from './pose.ts'
import { RANGE, lifeAt, stationsOf, type Circle, type Place } from './site.ts'
import { createStationLife, type StationEvent } from './index.ts'
import { KATA, SPAR, SPAR_GAP } from './trainingSparMotion.ts'

type P3 = [number, number, number]
const p = new Float32Array(POSE_SIZE)
const bones = makeBones()
const gap = (a: P3, b: P3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
/** Where a modelled point is once a joint has moved it. */
const at = (joint: number, x: number, y: number, z: number): P3 => [0, 1, 2].map((r) => {
  const o = joint * 12 + r * 4
  return bones.m[o] * x + bones.m[o + 1] * y + bones.m[o + 2] * z + bones.m[o + 3]
}) as P3
const hand = (s: 0 | 1): P3 => [...bones.hand.subarray(s * 3, s * 3 + 3)] as P3

// ----- bodies -----
solve(STAND, bones)
assert.ok([...bones.m].every(Number.isFinite))
assert.deepEqual([...mirror(mirror(SMITH.keys[2].pose))].map((v) => v + 0), [...SMITH.keys[2].pose].map((v) => v + 0), 'a mirror of a mirror')
const tracks: [string, Track][] = [['smith', SMITH], ['talk', TALK], ['browse', BROWSE], ['spar', SPAR], ...MERCHANTS.map((t, i): [string, Track] => [`merchant ${i}`, t]), ...FACTION_IDS.map((f): [string, Track] => [f, KATA[f]])]
for (const [name, t] of tracks) {
  let was: number[] | null = null
  assert.ok(t.keys.every((k, i) => i === 0 || k.at >= t.keys[i - 1].at) && t.length >= t.keys[t.keys.length - 1].at, `${name}: in order`)
  // twice round, so that the seam is walked over as well
  for (let time = 0; time < t.length * 2; time += 1 / 120) {
    solve(sample(t, time, p), bones)
    for (const [thigh, shin, foot, s, want] of [[JOINT.thighL, JOINT.shinL, JOINT.footL, 1, AT.fL], [JOINT.thighR, JOINT.shinR, JOINT.footR, -1, AT.fR]] as const) {
      const ankle = at(foot, s * BODY.hipX, BODY.ankleY, 0)
      assert.ok(gap(ankle, [p[want], p[want + 1], p[want + 2]]) < 0.045, `${name} ${time.toFixed(2)}: the foot is where it belongs (${gap(ankle, [p[want], p[want + 1], p[want + 2]]).toFixed(3)})`)
      assert.ok(gap(at(shin, s * BODY.hipX, BODY.ankleY + 0.01, 0), ankle) < 0.03, `${name}: shin and foot hold together`)
      assert.ok(gap(at(thigh, s * BODY.hipX, BODY.hipY - BODY.thigh, 0), at(shin, s * BODY.hipX, BODY.hipY - BODY.thigh, 0)) < 1e-3, `${name}: the knee holds together`)
      assert.ok(ankle[1] > 0.05, `${name}: no foot in the ground`)
    }
    const now = [...hand(0), ...hand(1)]
    // 14 m/s is a very fast fist
    if (was) assert.ok(now.every((v, i) => Math.abs(v - was![i]) < 14 / 120), `${name} ${time.toFixed(2)}: nothing jumps`)
    was = now
  }
}

// ----- the smith: every blow lands on the hot iron, and the iron lies on the anvil -----
const toolEnd = (s: 0 | 1, reach: number): P3 => { const h = hand(s); return [0, 1, 2].map((i) => h[i] + bones.hand[6 + s * 3 + i] * reach) as P3 }
assert.equal(SMITH.hits.length, 6)
for (const h of SMITH.hits) {
  solve(sample(SMITH, h.at, p), bones)
  const face = at(JOINT.handR, 0, 0.35, 0.07)
  assert.ok(gap(face, [BLOW.x, BLOW.y, BLOW.z]) < 0.05, `the hammer meets the iron (${face.map((v) => v.toFixed(3))})`)
  const iron = toolEnd(0, 0.47)
  assert.ok(gap(iron, [BLOW.x, BLOW.y, BLOW.z]) < 0.05, `the iron is under it (${iron.map((v) => v.toFixed(3))})`)
}
assert.ok(heatOf(SMITH.hits[0].at) > heatOf(SMITH.hits[5].at) + 0.2, 'the iron cools as it is beaten')
for (let t = 0; t < SMITH.length; t += 0.01) assert.ok(Math.abs(heatOf(t) - heatOf(t + 0.01)) < 0.05 && heatOf(t) >= 0.4 && heatOf(t) <= 1 && pumpAt(t) >= 0 && pumpAt(t) <= 1)

// ----- the pair: blows are met -----
for (const h of SPAR.hits) {
  solve(sample(SPAR, h.at, p), bones)
  const hit: P3 = h.limb === 'foot' ? at(JOINT.footR, -BODY.hipX, 0.05, 0.05) : hand(h.limb === 'L' ? 0 : 1)
  // as the other one sees it
  const seen: P3 = [-hit[0], hit[1], SPAR_GAP - hit[2]]
  solve(sample(SPAR, h.at + SPAR.length / 2, p), bones)
  let near = Infinity
  for (const [joint, s] of [[JOINT.foreL, 1], [JOINT.foreR, -1]] as const) {
    for (let k = 0; k <= 1; k += 0.1) near = Math.min(near, gap(seen, at(joint, s * BODY.shoulderX, BODY.shoulderY - BODY.upper - BODY.fore * k, 0)))
  }
  assert.ok(near < 0.13, `${h.limb} at ${h.at.toFixed(2)} is blocked (${near.toFixed(3)} m off)`)
  assert.ok(gap(seen, at(JOINT.head, 0, 1.65, 0)) > 0.22 && gap(seen, at(JOINT.chest, 0, 1.25, 0)) > 0.22, 'and does not get through')
}

// ----- walking: a foot on the ground stays there -----
for (let d = 0; d < GAIT.stride; d += 0.01) {
  const [a, b] = [new Float32Array(STAND), new Float32Array(STAND)]
  walk(a, d, 1)
  walk(b, d + 0.01, 1)
  let planted = 0
  for (const f of [AT.fL, AT.fR]) if (Math.abs(a[f + 2] - b[f + 2] - 0.01) < 1e-4) planted++
  assert.ok(planted >= 1, `somebody who walks stands on a foot (${d.toFixed(2)})`)
}

// ----- every starter base -----
const clear = (list: readonly Circle[], x: number, z: number, r: number): boolean => list.every((c) => Math.hypot(c.x - x, c.z - z) >= c.r + r)
for (const faction of FACTION_IDS) for (let seed = 0; seed < 12; seed++) {
  const base = starterBaseLayout(faction, seed)
  const sites = stationsOf(base)
  const life = createStationLife({ faction, layout: base, seed })
  life.update(0.016, new PerspectiveCamera(), { x: 25, y: 0, z: 0 })
  const all = life.colliders().filter((c) => !c.moves)
  const name = `${faction} ${seed}`
  const strolling = new Strollers(sites.marketplace!.stalls, 1, makeRng(1)).round
  for (const use of base.interactions) {
    assert.ok(clear(all, use.x, use.z, 0.5), `${name}: room to stand at ${use.id}`)
    const o: Place = { x: 0, z: 0, yaw: 0 }
    if (use.zone === 'marketplace') for (let d = 0; d < strolling.length; d += 0.2) { strolling.on(d, o); assert.ok(isWalkable(base, o.x, o.z, 0.3), `${name}: buyers keep to the market (${o.x.toFixed(1)}, ${o.z.toFixed(1)})`) }
  }
  for (const w of base.paths) for (let k = 0; k <= 1; k += 0.05) {
    const [x, z] = [w.start.x + (w.end.x - w.start.x) * k, w.start.z + (w.end.z - w.start.z) * k]
    assert.ok(clear(all, x, z, 1), `${name}: ${w.id} is free`)
  }
  for (const s of [sites.training!.squad, sites.training!.spar, sites.marketplace!.chat!]) assert.ok(isWalkable(base, s.x, s.z), `${name}: on open ground`)
  const h = sites.blacksmith!.hearth
  assert.ok(distanceToPolygon(base.solids.find((s) => s.id === 'smithy')!.area, h.x, h.z) < 0.56, `${name}: the hearth is built onto the smithy`)
  life.dispose()
}

// ----- buyers: ten minutes, with a player who gets in the way -----
{
  const stalls = stationsOf(starterBaseLayout('stone', 1)).marketplace!.stalls
  const s = new Strollers(stalls, 6, makeRng(4))
  const from = s.all.map((b) => b.d)
  let halts = 0
  let closest = Infinity
  for (let t = 0; t < 600; t += 1 / 30) {
    const player = t > 200 && t < 300 ? { x: s.all[0].x + 0.4, z: s.all[0].z + 0.3 } : null
    s.step(1 / 30, 6, player)
    halts += s.all.filter((b) => b.wait > 0).length
    for (let i = 0; i < 6; i++) for (let j = 0; j < i; j++) closest = Math.min(closest, Math.hypot(s.all[i].x - s.all[j].x, s.all[i].z - s.all[j].z))
  }
  assert.ok(closest > 0.62, `nobody walks through anybody (${closest.toFixed(2)})`)
  assert.ok(s.all.every((b, i) => b.d > from[i] + s.round.length * 3), 'nobody is stuck')
  assert.ok(halts > 600, 'and they do stop to look')
}

// ----- awake, asleep, gone -----
assert.equal(lifeAt(5, 'gone', 'medium'), 'full')
assert.equal(lifeAt(30, 'gone', 'medium'), 'half')
assert.equal(lifeAt(RANGE.medium.awake + 2, 'half', 'medium'), 'half')
assert.equal(lifeAt(RANGE.medium.awake + 2, 'asleep', 'medium'), 'asleep')
assert.equal(lifeAt(500, 'full', 'high'), 'gone')
assert.ok(passed(10.01, 0.02, 0, 10) && !passed(10.05, 0.02, 0, 10) && !passed(3, 0, 3, 10))
{
  const said: StationEvent[] = []
  const base = starterBaseLayout('flame', 3)
  const life = createStationLife({ faction: 'flame', layout: base, quality: 'high', onEvent: (e) => said.push(e) })
  const parent = new Group().add(life.root)
  parent.position.set(100, 5, -40)
  parent.rotation.y = 1
  const cam = new PerspectiveCamera(60, 1, 0.1, 500)
  const put = (x: number, z: number): { x: number; y: number; z: number } => {
    parent.updateMatrixWorld()
    const v = life.root.localToWorld(cam.position.clone().set(x, 1.7, z))
    cam.position.copy(v)
    return { x: v.x, y: v.y - 1.7, z: v.z }
  }
  const stall = stationsOf(base).marketplace!.stalls[1]
  const near = put(stall.x + Math.sin(stall.yaw) * 1.8, stall.z)
  for (let t = 0; t < 30; t += 1 / 60) life.update(1 / 60, cam, near)
  assert.equal(life.info().stations.marketplace, 'full', 'also when the city stands elsewhere')
  assert.equal(said.filter((e) => e.kind === 'hail').length, 3, 'each merchant hails a visitor once')
  const plaza = put(0, -4)
  for (let t = 0; t < 20; t += 1 / 60) life.update(1 / 60, cam, plaza)
  assert.ok(['anvil', 'bellows', 'kata', 'spar'].every((k) => said.some((e) => e.kind === k)), 'everything can be heard')
  const away = put(0, 900)
  life.update(1 / 60, cam, away)
  for (let i = 0; i < 600; i++) life.update(1 / 60, cam, away)
  const n = said.length
  for (let i = 0; i < 600; i++) life.update(1 / 60, cam, away)
  assert.deepEqual([said.length, life.info().posed, life.info().motes], [n, 0, 0], 'far away nothing moves')
  let gone = 0
  let meshes = 0
  life.root.traverse((o) => { if (o instanceof Mesh) { meshes++; o.geometry.addEventListener('dispose', () => gone++); (o.material as unknown as Group).addEventListener('dispose' as never, () => gone++) } })
  life.dispose()
  life.dispose()
  life.update(1, cam)
  assert.equal(gone, meshes * 2, 'everything is given back')
  assert.equal(parent.children.length, 0)
}
const shapes = makePersonShapes()
const tris = [shapes.near, shapes.far].map((g) => g.index!.count / 3)
assert.ok(tris[0] < 9000 && tris[1] < 3600, `triangles of a person with everything on: ${tris}`)
console.log(`station life: ok (a person's shape: ${tris[0]} / ${tris[1]} triangles)`)
