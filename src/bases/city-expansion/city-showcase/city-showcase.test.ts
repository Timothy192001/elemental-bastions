import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, FACTION_NAMES } from '../../core/index.ts'
import {
  CityShowcaseController, SHOWCASE_TIERS, cityFromShell, cityFromSkin, planFlight, playLevelUpFlyover, siteForTier, siteFromBlueprint,
  siteFromObject, type BlueprintLike, type CityRequest, type CitySite, type FlightKind, type ShowcaseCity, type ShowcaseTier,
} from './index.ts'
import { makeShot } from './flight.ts'
import { OrbitRig } from './orbit.ts'
import { bothSites, fitDistance } from './site.ts'

const close = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)

/** A walled town with a lane down its middle and a tall keep at the end of it. */
function plan(tier: number): BlueprintLike {
  const half = [38, 58, 86, 140, 196][tier - 1]
  const h = 4 + tier * 2.5
  const c = { a: { x: -half, z: half }, b: { x: half, z: half }, c: { x: half, z: -half }, d: { x: -half, z: -half } }
  const plots = []
  for (let x = 12; x < half - 8; x += 14) {
    for (let z = -half + 10; z < half - 8; z += 14) {
      for (const s of [-1, 1]) if (Math.hypot(x, z) > 24) plots.push({ x: x * s, z, y: 0, yaw: 0, width: 9, depth: 9, tall: 1 })
    }
  }
  return {
    tier, halfExtent: half, plots,
    walls: [{
      height: h, thickness: 3, runs: [
        { start: c.a, end: { x: -9, z: half } }, { start: { x: 9, z: half }, end: c.b }, { start: c.b, end: c.c }, { start: c.c, end: c.d }, { start: c.d, end: c.a },
      ],
    }],
    gates: [{ x: 0, z: half, yaw: 0, halfWidth: 9, depth: 6, height: h * 1.4 }],
    towers: [c.a, c.b, c.c, c.d].map((p) => ({ ...p, radius: 4, height: h * 1.6 })),
    structures: [{ x: 0, z: -4, yaw: 0, width: 18, depth: 16, height: 12 + tier * 5 }],
  }
}

// ---------- sites ----------
{
  const s = siteFromBlueprint(plan(3))
  assert.equal(s.half, 86)
  assert.equal(s.front, 86)
  assert.ok(s.ceiling(0, -4) >= 27 && s.ceiling(86, 10) >= 11.5 && s.ceiling(0, 86) >= 16)
  assert.equal(s.ceiling(0, 50), 0, 'the avenue is open')
  assert.equal(s.ceiling(400, 0), 0, 'and so is the land outside')
  // A wall that runs askew has no holes in it.
  const askew = siteFromBlueprint({ ...plan(1), walls: [{ height: 10, thickness: 2, runs: [{ start: { x: -30, z: -10 }, end: { x: 30, z: 25 } }] }], plots: [], structures: [], towers: [], gates: [] })
  for (let u = 0; u <= 1; u += 0.01) assert.ok(askew.ceiling(-30 + 60 * u, -10 + 35 * u) > 10)
  const both = bothSites(siteForTier(2), siteForTier(4))
  assert.equal(both.half, 140)
  assert.ok(fitDistance(100, 60, 0.46) <= 270 && fitDistance(100, 60, 2.16) >= 155)
}

// A built city is measured as it stands: instances, merged meshes and moved groups; mist is left out.
{
  const root = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial()
  const floor = new THREE.Mesh(new THREE.BoxGeometry(400, 0.2, 400), mat)
  const keep = new THREE.Mesh(new THREE.BoxGeometry(10, 30, 10), mat)
  const wing = new THREE.Group()
  wing.position.set(20, 0, -10)
  keep.position.y = 15
  wing.add(keep)
  const huts = new THREE.InstancedMesh(new THREE.BoxGeometry(6, 6, 6), mat, 2)
  huts.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-37, 3, 0))
  huts.setMatrixAt(1, new THREE.Matrix4().makeTranslation(37, 3, 37))
  const mist = new THREE.Mesh(new THREE.BoxGeometry(100, 90, 100), new THREE.MeshBasicMaterial({ transparent: true }))
  root.add(floor, wing, huts, mist)
  const s = siteFromObject(root)
  close(s.half, 40, 0.01, 'half')
  close(s.top, 30, 0.01, 'top')
  close(s.ceiling(20, -10), 30, 0.01, 'keep')
  close(s.ceiling(-37, 0), 6, 0.01, 'hut')
  assert.equal(s.ceiling(0, 20), 0)
  assert.equal(siteFromObject(new THREE.Group()).top, 0)
  let gone = 0
  const city = cityFromSkin({ group: root, dispose: () => void gone++ }, 2)
  assert.equal(city.siteOf!(2).half, s.half)
  assert.ok(city.siteOf!(3).half > s.half, 'the next tier is guessed to be bigger')
  city.dispose()
  assert.equal(gone, 1)
}

// ---------- flights ----------
const KINDS: readonly FlightKind[] = ['level-up', 'tour']
const SCREENS: readonly [number, number][] = [[60, 844 / 390], [60, 390 / 844], [45, 1.6]]
{
  const a = makeShot()
  const b = makeShot()
  let worstTurn = 0
  let planned = 0
  for (const tier of SHOWCASE_TIERS) {
    const sites: CitySite[] = [siteFromBlueprint(plan(tier)), siteForTier(tier)]
    for (const site of sites) for (const kind of KINDS) for (const faction of FACTION_IDS) for (const seed of [1, 7, 12345]) {
      for (const [fov, aspect] of SCREENS) {
        const o = { kind, site, tier, faction, seed, fov, aspect }
        const f = planFlight(o)
        planned++
        const what = `${kind} ${faction} ${tier} seed ${seed} aspect ${aspect.toFixed(2)}`
        assert.ok(f.duration > 8 && f.duration < 40, `${what}: ${f.duration} s`)
        assert.equal(f.grow !== null, kind === 'level-up')
        if (f.grow) assert.ok(f.grow.at + f.grow.seconds < f.duration, `${what}: grown before the last view`)
        const step = 1 / 30
        f.at(0, a)
        assert.equal(a.roll, 0)
        for (let t = step; t <= f.duration; t += step) {
          f.at(t, b)
          for (const v of Object.values(b)) assert.ok(Number.isFinite(v))
          assert.ok(b.y >= site.ceiling(b.x, b.z) + 1.5, `${what} at ${t.toFixed(1)} s: ${b.y.toFixed(1)} m over ${site.ceiling(b.x, b.z).toFixed(1)}`)
          const go = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / step
          // A capital is crossed faster than an outpost, but never in a rush.
          assert.ok(go < site.half * 1.15 + 25, `${what} at ${t.toFixed(1)} s: ${go.toFixed(0)} m/s`)
          const da = [a.tx - a.x, a.ty - a.y, a.tz - a.z]
          const db = [b.tx - b.x, b.ty - b.y, b.tz - b.z]
          const la = Math.hypot(...da)
          const lb = Math.hypot(...db)
          assert.ok(lb > 5, `${what}: the camera sits on what it looks at`)
          const turn = Math.acos(Math.min(1, (da[0] * db[0] + da[1] * db[1] + da[2] * db[2]) / (la * lb))) / step
          worstTurn = Math.max(worstTurn, turn)
          assert.ok(turn < 1.5, `${what} at ${t.toFixed(1)} s: turns ${(turn * 57.3).toFixed(0)} degrees a second`)
          assert.ok(Math.abs(b.roll) < 0.17)
          Object.assign(a, b)
        }
        assert.equal(b.roll < 0.01 && b.roll > -0.01, true, `${what}: level at the end`)
        // The same city is always flown over the same way.
        const again = planFlight(o)
        assert.deepEqual(again.at(5, makeShot()), f.at(5, makeShot()))
      }
    }
  }
  assert.ok(planned === 720)
  console.log(`flights: quickest turn ${(worstTurn * 57.3).toFixed(0)} degrees a second`)

  // Less motion: a few views, each of them still.
  const o = { kind: 'tour' as const, site: siteForTier(3), tier: 3 as const, faction: 'tide' as const, seed: 2, fov: 60, aspect: 2 }
  const still = planFlight({ ...o, stills: true })
  const views = new Set<string>()
  for (let t = 0; t <= still.duration; t += 0.05) views.add(JSON.stringify(still.at(t, a)))
  assert.equal(views.size, 6)
  const seeds = new Set([1, 2, 3, 4, 5].map((seed) => JSON.stringify(planFlight({ ...o, seed }).at(0, a))))
  assert.equal(seeds.size, 5, 'each seed has its own flight')
}

// ---------- by hand ----------
{
  const site = siteFromBlueprint(plan(4))
  const rig = new OrbitRig(site)
  const s = makeShot()
  rig.frame(site, 60, 2)
  rig.settle()
  const start = { ...rig.update(1 / 60, s) }
  for (let i = 0; i < 60; i++) rig.update(1 / 60, s)
  assert.ok(Math.hypot(s.x - start.x, s.z - start.z) > 1, 'it turns by itself')
  rig.turn(0.2, 0)
  for (let i = 0; i < 240; i++) rig.update(1 / 60, s)
  const rest = { ...s }
  rig.update(1 / 60, s)
  close(s.x, rest.x, 0.01, 'and rests once touched')
  // Whatever is done to it, it stays out of the ground and the roofs once it has settled.
  for (let i = 0; i < 300; i++) {
    const k = i % 5
    if (k === 0) rig.zoom(i % 2 ? 40 : 0.6)
    if (k === 1) rig.turn(((i * 7) % 10) / 5 - 1, ((i * 3) % 10) / 5 - 1)
    if (k === 2) rig.slide(((i * 3) % 10) / 5 - 1, ((i * 9) % 10) / 5 - 1)
    for (let j = 0; j < 90; j++) rig.update(1 / 60, s)
    assert.ok(s.y >= site.ceiling(s.x, s.z) + 1, `view ${i} is ${s.y} m up`)
    assert.ok(Math.abs(s.tx) <= site.half + 1 && Math.abs(s.tz) <= site.half + 1)
  }
  rig.zoom(Number.NaN)
  rig.zoom(0)
  assert.ok(Number.isFinite(rig.update(0.016, s).x))
  const from = { x: 50, y: 40, z: 60, tx: 0, ty: 5, tz: 0, roll: 0 }
  rig.startFrom(from)
  rig.update(0, s)
  for (const k of ['x', 'y', 'z'] as const) close(s[k], from[k], 1e-6, `taken over at ${k}`)
}

// ---------- the level-up flyover ----------
const makeCamera = (): THREE.PerspectiveCamera => {
  const c = new THREE.PerspectiveCamera(60, 844 / 390, 0.1, 300)
  c.position.set(3, 4, 30)
  c.lookAt(0, 2, 0)
  return c
}
{
  const camera = makeCamera()
  const p = camera.position.clone()
  const q = camera.quaternion.clone()
  const log: string[] = []
  const fly = playLevelUpFlyover({
    camera, faction: 'stone', seed: 3, fromTier: 1, toTier: 2, onGrow: (s) => log.push(s > 3 ? 'grow' : 'at once'), onEnd: (how) => log.push(how),
  })
  fly.update(1 / 60)
  assert.ok(camera.position.distanceTo(p) < 0.2, 'it starts from the player\'s own view')
  assert.ok(camera.far > 400)
  let last = camera.position.clone()
  for (let i = 0; i < 60 * 30 && fly.active; i++) {
    fly.update(1 / 60)
    assert.ok(camera.position.distanceTo(last) < 5, 'no jumps on the way')
    last = camera.position.clone()
  }
  assert.ok(!fly.active)
  assert.deepEqual(log, ['grow', 'done'])
  assert.ok(camera.position.equals(p) && camera.quaternion.equals(q) && camera.far === 300, 'the camera is handed back')
  assert.equal(await fly.finished, 'done')

  log.length = 0
  const skipped = playLevelUpFlyover({ camera, faction: 'gale', seed: 3, fromTier: 4, toTier: 5, onGrow: (s) => log.push(`${s}`), onEnd: (how) => log.push(how) })
  skipped.update(0.05)
  skipped.skip()
  skipped.skip()
  assert.deepEqual(log, ['0', 'skipped'], 'the city still grows when the flight is skipped')
  assert.ok(camera.position.equals(p))

  log.length = 0
  const dropped = playLevelUpFlyover({ camera, faction: 'gale', seed: 3, fromTier: 4, toTier: 5, onGrow: () => log.push('grow'), onEnd: (how) => log.push(how) })
  dropped.dispose()
  dropped.update(1)
  assert.deepEqual(log, ['cancelled'])
}

// ---------- the showcase ----------
class FakeCity implements ShowcaseCity {
  readonly root = new THREE.Group()
  readonly made: CityRequest
  grown: number[] = []
  disposed = 0
  updates = 0
  grows: boolean
  constructor(made: CityRequest, grows: boolean) {
    this.made = made
    this.grows = grows
  }
  growTo(tier: ShowcaseTier): boolean {
    if (this.grows) this.grown.push(tier)
    return this.grows
  }
  update(): void { this.updates++ }
  dispose(): void { this.disposed++ }
}
const run = (c: CityShowcaseController, seconds: number): void => {
  for (let i = 0; i < Math.round(seconds * 30); i++) c.update(1 / 30)
}
{
  const scene = new THREE.Scene()
  const camera = makeCamera()
  const home = camera.position.clone()
  const made: FakeCity[] = []
  const c = new CityShowcaseController({
    scene, camera, faction: 'tide', tier: 2, seed: 9, origin: { x: 100, y: 5, z: 0 },
    buildCity: (r) => { const city = new FakeCity(r, true); made.push(city); return city },
  })
  assert.equal(made.length, 0, 'nothing is built before the page had a frame')
  assert.ok(!c.tour() && !c.levelUp() && c.state.loading)
  run(c, 0.5)
  assert.deepEqual(made.map((m) => m.made), [{ faction: 'tide', tier: 2, seed: 9 }])
  assert.equal(scene.children.length, 1)
  assert.equal(made[0].root.position.x, 100)
  assert.ok(made[0].updates > 0 && !c.state.loading)

  // The slider: only where it comes to rest, and the city grows in place.
  for (const t of [3, 4, 5]) { c.setTier(t); c.update(1 / 60) }
  run(c, 0.5)
  assert.deepEqual(made[0].grown, [5])
  assert.equal(made.length, 1)
  assert.ok(!c.levelUp(), 'a capital is the last tier')

  // Every faction, one at a time, with never more than one city standing.
  for (const f of FACTION_IDS) {
    c.setFaction(f)
    run(c, 0.4)
    assert.equal(c.state.faction, f)
    assert.equal(scene.children.length, 1)
    assert.equal(made.filter((m) => !m.disposed).length, 1)
    assert.ok(FACTION_NAMES[f])
  }
  c.setSeed(10)
  run(c, 0.4)
  assert.equal(made[made.length - 1].made.seed, 10)

  // A tour from start to end, and back to looking by hand from the same spot.
  assert.ok(c.tour())
  assert.equal(c.state.mode, 'tour')
  const labels = new Set<string>()
  const off = c.onChange((s) => labels.add(s.label))
  let last = camera.position.clone()
  for (let i = 0; i < 30 * 50; i++) {
    c.update(1 / 30)
    assert.ok(camera.position.distanceTo(last) < 16, 'no jumps in or out of a tour')
    last = camera.position.clone()
  }
  off()
  assert.equal(c.state.mode, 'inspect')
  assert.ok(labels.has('The Citadel') && labels.has('The avenue'))

  // A level-up grows the city on the way, or at once when it is skipped.
  c.setTier(1)
  run(c, 0.5)
  const city = made[made.length - 1]
  assert.ok(c.levelUp())
  run(c, 4)
  assert.equal(c.state.tier, 2)
  assert.equal(city.grown[city.grown.length - 1], 2)
  run(c, 20)
  assert.ok(c.levelUp())
  c.skip()
  assert.equal(c.state.tier, 3)
  assert.equal(c.state.mode, 'inspect')

  // Another choice ends a flight.
  c.tour()
  c.setFaction('flame')
  assert.equal(c.state.mode, 'inspect')
  run(c, 0.5)

  c.dispose()
  c.dispose()
  c.update(1)
  assert.equal(scene.children.length, 0)
  assert.ok(made.every((m) => m.disposed === 1), 'every city was let go once')
  assert.ok(camera.position.equals(home) && camera.far === 300)
}

// Cities that arrive late, cannot grow, or cannot be built.
{
  const camera = makeCamera()
  const scene = new THREE.Scene()
  const made: FakeCity[] = []
  const wait: (() => void)[] = []
  const c = new CityShowcaseController({
    scene, camera, reduceMotion: true,
    buildCity: (r) => new Promise((done) => wait.push(() => { const city = new FakeCity(r, false); made.push(city); done(city) })),
  })
  run(c, 0.3)
  assert.equal(wait.length, 1)
  c.setFaction('gale')
  run(c, 0.3)
  assert.equal(wait.length, 1, 'one at a time')
  wait[0]()
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(made[0].disposed, 1, 'the late one is not wanted any more')
  run(c, 0.3)
  wait[1]()
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(c.current?.root, made[1].root)
  assert.equal(made[1].made.faction, 'gale')
  assert.ok(c.levelUp())
  run(c, 4)
  assert.equal(wait.length, 3, 'a city that cannot grow is built anew under the flight')
  c.dispose()
  wait[2]()
  await Promise.resolve()
  await Promise.resolve()
  assert.ok(made.every((m) => m.disposed === 1), 'also the one that came after closing')

  let fail = true
  const errors: unknown[] = []
  const d = new CityShowcaseController({
    scene, camera, onError: (e) => errors.push(e),
    buildCity: (r) => { if (fail) throw new Error('no memory'); return new FakeCity(r, true) },
  })
  run(d, 1)
  assert.equal(errors.length, 1)
  assert.ok(d.state.failed)
  fail = false
  d.retry()
  run(d, 0.3)
  assert.ok(!d.state.failed && d.ready)
  d.dispose()
}

// The growing shell's adapter.
{
  const calls: string[] = []
  const shell = {
    root: new THREE.Group(), tier: 1,
    upgradeTo(t: ShowcaseTier, o?: { seconds?: number }) { calls.push(`${t} in ${o?.seconds}`); this.tier = t },
    update: () => {}, dispose: () => void calls.push('gone'),
  }
  let plans = 0
  const city = cityFromShell(shell, (t) => { plans++; return plan(t) })
  assert.equal(city.siteOf!(3).half, 86)
  city.siteOf!(3)
  assert.equal(plans, 1)
  assert.ok(city.growTo!(2, 5) && city.growTo!(2, 5))
  city.dispose()
  assert.deepEqual(calls, ['2 in 5', 'gone'])
}

console.log('city showcase: all good')
