// The hub's rules, in all four cities: every station can be walked to, the stairs go up and down in one run, prompts and
// panels come and go by distance. Run:
//   node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/walkable-hub/walkable-hub.test.ts
import assert from 'node:assert/strict'
import { CITY } from '../../../game/base-plan.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { WALKER, moveCircle, pushOut } from '../../walker/index.ts'
import { FollowCamera } from './followCamera.ts'
import { GROUND, HubGround } from './ground.ts'
import { HUB_PACE, type HubInput, HubWalker } from './hubWalker.ts'
import { ProximityTriggers, TRIGGER } from './proximityTriggers.ts'
import { type HubSite, matchCitySite } from './site.ts'
import { STATIONS, STATION_IDS } from './stations.ts'

const DT = 1 / 60
const stand: HubInput = { moveX: 0, moveY: 0, sprint: false, jump: false }

/** Runs to a point in a straight line; true once there. */
function runTo(w: HubWalker, x: number, z: number, sprint = false, seconds = 20, each?: () => void): boolean {
  for (let t = 0; t < seconds; t += DT) {
    const d = Math.hypot(x - w.x, z - w.z)
    if (d < 0.25) return true
    const k = Math.min(1, d) / d
    w.update(DT, { ...stand, sprint }, 0, [(x - w.x) * k, (z - w.z) * k])
    each?.()
  }
  return false
}

/** Every half metre of the floor that can be walked to from the spawn. */
function flood(site: HubSite, ground: HubGround): Set<string> {
  const G = 0.5
  const seen = new Set<string>()
  const key = (i: number, j: number): string => `${i},${j}`
  const list: [number, number][] = [[0, 0]]
  seen.add(key(0, 0))
  while (list.length) {
    const [i, j] = list.pop() as [number, number]
    const x = site.spawn.x + i * G
    const z = site.spawn.z + j * G
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = key(i + di, j + dj)
      if (seen.has(k)) continue
      const to = moveCircle(ground.wallsFor(x, z, 0), x, z, di * G, dj * G, WALKER.radius)
      if (Math.hypot(to.x - x - di * G, to.z - z - dj * G) > 0.05) continue
      seen.add(k)
      list.push([i + di, j + dj])
    }
  }
  return seen
}

for (const id of STATION_IDS) {
  assert.equal(STATIONS[id].id, id)
  assert.ok(id === 'ramparts' || STATIONS[id].actions.length >= 2, id)
}
assert.ok(!/avatar|bending/i.test(JSON.stringify(STATIONS)), 'original terms only')

for (const f of FACTION_IDS) {
  const site = matchCitySite(f)
  const ground = new HubGround(site.solids, site.decks)
  const top = site.stairs?.rise ?? 0
  assert.ok(top > CITY.wallH.air, `${f}: the walk is on top of the wall`)

  // everything asked for is there, once (the stairs at both ends)
  assert.deepEqual([...new Set(site.spots.map((s) => s.station))].sort(), [...STATION_IDS].sort(), f)
  assert.equal(site.spots.length, STATION_IDS.length + 1)

  // the spawn is free and in no ring
  const at = pushOut(ground.wallsFor(site.spawn.x, site.spawn.z, 0), site.spawn.x, site.spawn.z, WALKER.radius)
  assert.ok(Math.hypot(at.x - site.spawn.x, at.z - site.spawn.z) < 1e-6, `${f}: spawn blocked`)
  assert.ok(site.spots.every((s) => Math.hypot(s.x - site.spawn.x, s.z - site.spawn.z) > s.ring + 0.5), `${f}: spawned in a ring`)

  // every ring on the ground can be walked to and stood in; nobody walks out of the city
  const seen = flood(site, ground)
  const cells = [...seen].map((k) => k.split(',').map(Number)).map(([i, j]) => [site.spawn.x + i * 0.5, site.spawn.z + j * 0.5])
  for (const s of site.spots) {
    if (s.y > 0) continue
    assert.ok(cells.some(([x, z]) => Math.hypot(x - s.x, z - s.z) < 0.4), `${f}: ${s.key} cannot be reached`)
    const p = pushOut(ground.wallsFor(s.x, s.z, 0), s.x, s.z, WALKER.radius)
    assert.ok(Math.hypot(p.x - s.x, p.z - s.z) < 1e-6, `${f}: ${s.key} stands in something`)
  }
  const far = Math.max(...cells.map(([x, z]) => Math.hypot(x - site.center.x, z - site.center.z)))
  assert.ok(far < CITY.wallR, `${f}: the wall leaks (${far.toFixed(1)} m)`)
  assert.ok(cells.length > 6000, `${f}: only ${cells.length} cells of street`)

  // the avenue is open from the spawn to the war gate
  const gate = site.spots.find((s) => s.key === 'war-gate')
  assert.ok(gate)
  const runner = new HubWalker(ground, site.spawn)
  assert.ok(runTo(runner, gate!.x, gate!.z, true, 6), `${f}: spawn to gate in one run`)

  // the stairs: up in one run and down again, feet always on the ground
  const foot = site.spots.find((s) => s.key === 'ramparts-foot')!
  const head = site.spots.find((s) => s.key === 'ramparts-top')!
  const w = new HubWalker(ground, { ...foot, yaw: foot.yaw })
  let air = 0
  let jolt = 0
  let last = w.feet
  const watch = (): void => {
    if (!w.mv.grounded) air++
    jolt = Math.max(jolt, Math.abs(w.feet - last))
    last = w.feet
  }
  for (const [x, z] of foot.route!) assert.ok(runTo(w, x, z, false, 12, watch), `${f}: up the stairs`)
  assert.ok(Math.abs(w.feet - top) < 1e-6 && Math.abs(head.y - top) < 1e-6, `${f}: on the wall at ${w.feet}`)
  for (const [x, z] of head.route!) assert.ok(runTo(w, x, z, true, 12, watch), `${f}: down the stairs`)
  assert.equal(w.feet, 0)
  assert.equal(air, 0, `${f}: left the ground on the stairs`)
  assert.ok(jolt < 0.12, `${f}: a jolt of ${jolt.toFixed(2)} m`)

  // the walk goes from tower to tower, and off neither edge
  const dir = site.stairs!.dir
  for (const side of [-1, 1]) {
    const v = new HubWalker(ground, { x: head.x, z: head.z, y: top, yaw: 0 })
    for (let t = 0; t < 4; t += DT) v.update(DT, { ...stand, sprint: true }, 0, [dir[1] * side, -dir[0] * side])
    assert.ok(Math.hypot(v.x - head.x, v.z - head.z) > 6 && Math.abs(v.feet - top) < 1e-6, `${f}: along the wall`)
    for (let t = 0; t < 3; t += DT) v.update(DT, { ...stand, sprint: true }, 0, [dir[0], dir[1]])
    assert.ok(Math.abs(v.feet - top) < 1e-6 && Math.hypot(v.x - site.center.x, v.z - site.center.z) < 47, `${f}: over the outer edge`)
  }

  // over the inner rail with a jump: a fall, a landing, and the street again
  const j = new HubWalker(ground, { ...site.walks[1], x: site.walks[1].x - Math.sin(site.walks[1].yaw) * 1, z: site.walks[1].z - Math.cos(site.walks[1].yaw) * 1, y: top, yaw: 0 })
  assert.ok(Math.abs(j.feet - top) < 1e-6)
  const inward = [-Math.sin(site.walks[1].yaw), -Math.cos(site.walks[1].yaw)] as const
  let fell = 0
  for (let t = 0; t < 4; t += DT) {
    j.update(DT, { ...stand, jump: t === 0 }, 0, t < 1 ? inward : [0, 0])
    fell = Math.max(fell, j.moves.landed)
  }
  assert.ok(j.feet === 0 && j.mv.grounded && fell > 12, `${f}: down from the wall (${j.feet}, ${fell})`)
  assert.ok(Math.hypot(j.x - site.center.x, j.z - site.center.z) < CITY.wallR - 1.7)

  // from the street the stairs' flanks are walls
  const st = site.stairs!
  const flank = [st.from[0] + dir[0] * 12 + dir[1] * 3.1, st.from[1] + dir[1] * 12 - dir[0] * 3.1]
  const e = new HubWalker(ground, { x: flank[0], z: flank[1], yaw: 0 })
  for (let t = 0; t < 1; t += DT) e.update(DT, stand, 0, [-dir[1], dir[0]])
  assert.equal(e.feet, 0, `${f}: through the side of the stairs`)

  // the camera never sinks into the stairs or the wall
  const cam = new FollowCamera(ground, foot.yaw)
  const c = new HubWalker(ground, { ...head, yaw: head.yaw })
  cam.reset(head.yaw)
  runTo(c, st.from[0], st.from[1], false, 12, () => {
    const p = cam.update(DT, { x: c.x, z: c.z, base: c.base, lift: c.mv.y, speed: c.speed, runYaw: 0, lookX: 0, lookY: 0, wheel: 0, assist: 'off', aside: false })
    assert.ok(p.y > ground.heightAt(p.x, p.z, p.y) + 0.3, `${f}: camera in the stairs`)
    assert.ok(Math.hypot(p.x - c.x, p.z - c.z) < 7)
  })
}

// Trial 2's pace, jump, boost and flip
{
  const w = new HubWalker(new HubGround([]), { x: 0, z: 0, yaw: 0 })
  for (let i = 0; i < 90; i++) w.update(DT, { ...stand, moveY: 1 }, 0)
  assert.ok(Math.abs(w.speed - HUB_PACE.walk) < 0.05, String(w.speed))
  for (let i = 0; i < 60; i++) w.update(DT, { ...stand, moveY: 1, sprint: true }, 0)
  assert.ok(Math.abs(w.speed - HUB_PACE.sprint) < 0.05, String(w.speed))
  const seen: string[] = []
  for (let i = 0; i < 180; i++) {
    w.update(DT, { ...stand, moveX: -1, jump: i === 0 || i === 20 || i === 40 }, 0)
    if (w.moves.jumped) seen.push('jump')
    if (w.moves.boosted) seen.push('boost')
    if (w.moves.flipped) seen.push(`flip ${w.mv.flipDir}`)
    if (w.moves.landed) seen.push('land')
  }
  assert.deepEqual(seen, ['jump', 'boost', 'flip left', 'land'])
}

// a low wall stops the feet, not a jump; a step is taken in stride
{
  const g = new HubGround(
    [{ kind: 'box', minX: 2, maxX: 2.3, minZ: -5, maxZ: 5, height: 0.9, low: true }, { kind: 'box', minX: 6, maxX: 9, minZ: -5, maxZ: 5, height: 0.4, low: true }],
    [{ points: [[6, -5], [9, -5], [9, 5], [6, 5]], y0: 0.4, y1: 0.4, surface: 'wood' }],
  )
  const w = new HubWalker(g, { x: 0, z: 0, yaw: 0 })
  assert.ok(!runTo(w, 4, 0, false, 2) && w.x < 1.61)
  w.place(0, 0, 0, 0)
  for (let i = 0; i < 120 && w.x < 4; i++) w.update(DT, { ...stand, jump: i === 5 }, 0, [1, 0])
  assert.ok(w.x >= 4, 'over the low wall')
  assert.ok(runTo(w, 7.5, 0, false, 3))
  assert.equal(w.feet, 0.4)
  assert.equal(g.surfaceAt(7.5, 0, 0.4), 'wood')
  assert.equal(g.surfaceAt(4, 0, 0), null)
  assert.ok(GROUND.step < 0.9)
}

// prompts and panels
{
  const site = matchCitySite('flame')
  const s = site.spots.find((p) => p.key === 'blacksmith')!
  // away from the other stations
  const ux = Math.sin(s.yaw)
  const uz = Math.cos(s.yaw)
  const t = new ProximityTriggers([s])
  const at = (d: number, use = false, y = 0): string[] => t.update({ x: s.x - ux * d, y, z: s.z - uz * d, use }).map((e) => (e.kind === 'near' ? `near ${e.spot?.key ?? '-'}` : e.kind === 'route' ? 'route' : `${e.kind} ${e.by}`))
  assert.equal(TRIGGER.near, 4.5)
  assert.deepEqual(at(4.6), [])
  assert.deepEqual(at(4.4), ['near blacksmith'])
  assert.deepEqual(at(4.7), [], 'no flicker on the line')
  assert.deepEqual(at(3), [])
  assert.deepEqual(at(3, true), ['open use'])
  assert.deepEqual(at(3, true), [], 'already open')
  assert.equal(t.close()?.kind, 'close')
  assert.deepEqual(at(3), [])
  assert.deepEqual(at(1), ['open step'], 'walked into')
  t.close()
  assert.deepEqual(at(1), [], 'shut by hand it stays shut in its ring')
  assert.deepEqual(at(1, true), ['open use'], '... but can be asked for')
  t.close()
  assert.deepEqual(at(3), [])
  assert.deepEqual(at(1), ['open step'], 'walked in anew')
  assert.deepEqual(at(4.9), [], 'still open at arm\'s length')
  assert.deepEqual(at(5.1), ['close left', 'near -'])
  assert.deepEqual(at(1, false, 6), [], 'another floor')

  // spawned in a ring: it waits to be walked into
  const born = new ProximityTriggers([s])
  assert.deepEqual(born.update({ x: s.x, y: 0, z: s.z, use: false }).map((e) => e.kind), ['near'])

  // the stairs walk you instead, and nothing opens on the way
  const all = new ProximityTriggers(site.spots)
  const foot = site.spots.find((p) => p.key === 'ramparts-foot')!
  assert.deepEqual(all.update({ x: foot.x, y: 0, z: foot.z, use: true }).map((e) => e.kind), ['near', 'route'])
  assert.deepEqual(all.update({ x: s.x, y: 0, z: s.z, use: false, passing: true }).map((e) => e.kind), ['near'])
}

console.log('walkable-hub ok')
