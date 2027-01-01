// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/base-harbor-caravan/base-harbor-caravan.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { loadProfile } from '../../bases/integration/stage2/profile.ts'
import { buildShapes, pushOut } from '../../bases/walker/index.ts'
import type { FeatureContext } from '../types.ts'
import { Harbor, solids } from './harbor.ts'
import plugin, { pay } from './register.ts'
import { BERTH, BUNDLE, Ledger, OWED_KEY, POLES, SKIFF, SiegeWatch, Voyage, bundleOf, loadOf, readOwed, words, type Bundle, type Phase, type RaidParts, type SiegeParts, type Store } from './rules.ts'
import { LOAD_TOP, landing, load, skiff } from './shapes.ts'

const DT = 1 / 30

// ---- the bundle
assert.deepEqual(bundleOf(1, true), { gold: 24, essence: 4, stone: 6 })
assert.deepEqual(bundleOf(1, false), { gold: 12, essence: 2, stone: 3 })
for (let l = 2; l <= 10; l++) assert.ok(bundleOf(l, true).gold > bundleOf(l - 1, true).gold)
for (const odd of [0, -3, NaN]) assert.deepEqual(bundleOf(odd, true), bundleOf(1, true))
assert.deepEqual(bundleOf(99, true), bundleOf(10, true))
assert.deepEqual(loadOf(1, [true, false]), { gold: 36, essence: 6, stone: 9 })
{
  const b = bundleOf(1, true)
  assert.equal(words('tide', b, b).title, 'Supplies from the Tide harbor')
  assert.equal(words('tide', b, b).gain, '+24 gold · +4 essence · +6 stone')
  assert.equal(words('tide', { gold: 0, essence: 0, stone: 6 }, b).gain, '+6 stone')
  assert.equal(words('tide', { gold: 0, essence: 0, stone: 6 }, b).more, 'The vault is full.')
}

// ---- what is owed is kept
const kept = new Map<string, string>()
let shut = false
const store: Store = {
  getItem: (k) => { if (shut) throw new Error('shut'); return kept.get(k) ?? null },
  setItem: (k, v) => { if (shut) throw new Error('full'); kept.set(k, v) },
}
{
  const l = new Ledger(store)
  l.add(true)
  assert.deepEqual(new Ledger(store).owed(), [true], 'there after a reload')
  for (let i = 0; i < 5; i++) l.add(false)
  assert.deepEqual(l.owed(), [true, false, false], `no more than ${BUNDLE.most} wait`)
  l.clear()
  shut = true
  l.add(true)
  shut = false
  assert.deepEqual(l.owed(), [true], 'kept while the page is open')
  l.clear()
  assert.deepEqual(new Ledger(store).owed(), [])
  for (const bad of [null, '', '{', '3', '[]', '{"owed":[true]}', '{"version":1,"owed":3}', '{"version":2,"owed":[true]}']) assert.deepEqual(readOwed(bad), [], String(bad))
  assert.deepEqual(readOwed('{"version":1,"owed":["x",true,null]}'), [true])
  const none = new Ledger(null)
  none.add(true)
  assert.equal(none.owed().length, 1)
}

// ---- which fights count, and each once
{
  const told: boolean[] = []
  const watch = new SiegeWatch((won) => told.push(won))
  const siege = (player: 'attacker' | 'defender' | null, winner: 'attacker' | 'defender' | null, reason = 'core-destroyed'): string => {
    told.length = 0
    const m = { o: { player }, result: winner && { winner, reason } } as SiegeParts
    for (let i = 0; i < 3; i++) watch.match(m)
    return told.join()
  }
  assert.equal(siege('attacker', null), '')
  assert.equal(siege('attacker', 'attacker'), 'true')
  assert.equal(siege('attacker', 'defender', 'time-up'), 'false')
  assert.equal(siege('defender', 'defender'), 'true')
  assert.equal(siege('attacker', 'defender', 'retreat'), '', 'given up')
  assert.equal(siege(null, 'attacker'), '', 'the computer against itself')
  const raid = (phase: string, wave: number): string => {
    told.length = 0
    const r = { raid: { over: false, phase: 'wave', wave: 1 } }
    watch.raid(r)
    Object.assign(r.raid, { over: true, phase, wave })
    for (let i = 0; i < 3; i++) watch.raid(r as RaidParts)
    return told.join()
  }
  assert.equal(raid('held', 5), 'true')
  assert.equal(raid('lost', 3), 'false')
  assert.equal(raid('lost', 1), '', 'lost before a wave was beaten')
  told.length = 0
  watch.raid({ raid: { over: true, phase: 'held', wave: 5 } })
  assert.equal(told.length, 0, 'one that was over already')
}

// ---- the timetable and the way
{
  const v = new Voyage(true)
  const seen: string[] = []
  let landed = 0
  let t = 0
  let [px, py, pz, pyaw] = [0, 0, 0, 0]
  while (t < SKIFF.soon + SKIFF.in + SKIFF.lower + SKIFF.port + SKIFF.out + 1) {
    const was = v.phase
    if (v.step(DT, 100)) {
      landed++
      assert.ok(v.x === BERTH.x && v.z === BERTH.z && v.y === SKIFF.hover && v.drop === 1)
    }
    t += DT
    if (v.phase !== was) seen.push(v.phase)
    if (v.phase === 'away') continue
    if (was !== 'away') {
      const step = Math.hypot(v.x - px, v.y - py, v.z - pz)
      assert.ok(step < 48 * DT, `${v.phase}: ${step / DT} m/s`)
      const turn = Math.abs(Math.atan2(Math.sin(v.yaw - pyaw), Math.cos(v.yaw - pyaw)))
      assert.ok(turn < 1.2 * DT, `${v.phase}: it turns ${turn / DT} a second`)
    }
    ;[px, py, pz, pyaw] = [v.x, v.y, v.z, v.yaw]
    // the load hangs clear of the quarter's roofs (9 m), of the ramparts' tops (5 to 6 m) and of the gate road
    const foot = v.y - SKIFF.slung
    if (v.z > 56) assert.ok(foot > 10.5, `${v.phase}: ${foot} over the roofs at ${v.x}, ${v.z}`)
    if (Math.abs(v.x) > 34) assert.ok(foot > 6.5, `${v.phase}: ${foot} over the side rampart`)
    if (Math.abs(v.x) < 4) assert.ok(foot > 5, `${v.phase}: ${foot} over the gate road`)
    assert.ok(v.z > 51, 'never over the yard')
  }
  assert.deepEqual(seen, ['in', 'lower', 'port', 'out', 'away'])
  assert.equal(landed, 1)
  assert.equal(v.load, 'none', 'carried off once nobody is near')
  // between two calls, and one that is brought forward
  for (t = 0; v.phase === 'away'; t += DT) v.step(DT, 0)
  assert.ok(t > SKIFF.every - 2 && t < SKIFF.every + 1)
  const w = new Voyage(false)
  w.step(DT, 0)
  w.soon()
  const waits = (): number => { let s = 0; while (w.phase === 'away') { w.step(DT, 0); s += DT } return s }
  assert.ok(Math.abs(waits() - SKIFF.soon) < 0.2)
  const until = (p: Phase): void => { while (w.phase !== p) w.step(DT, 0) }
  until('port')
  w.soon()
  until('away')
  assert.equal(w.load, 'landed', 'left standing before the player’s eyes')
  assert.ok(Math.abs(waits() - SKIFF.soon) < 0.2, 'back at once if a siege ended meanwhile')
}

// ---- the shapes
let most = 0
for (const f of FACTION_IDS) {
  const ship = skiff(f)
  const pad = landing(f)
  const cargo = load(f)
  let triangles = 0
  for (const [name, g] of Object.entries({ hull: ship.wood, sails: ship.cloth, lights: ship.glow, pad: pad.wood, banners: pad.cloth, load: cargo })) {
    const n = g.getAttribute('normal')
    for (const a of Object.values(g.attributes)) assert.ok((a.array as Float32Array).every(Number.isFinite), `${f} ${name}`)
    for (const i of g.index!.array) assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 0.02, `${f} ${name}: normal ${i}`)
    triangles += g.index!.count / 3
    g.computeBoundingBox()
  }
  most = Math.max(most, triangles)
  assert.ok(triangles < 16000, `${f}: ${triangles} triangles`)
  const hull = ship.wood.boundingBox!
  assert.ok(hull.min.y > -0.5 && hull.max.y < 8 && hull.max.z < 6 && hull.min.z > -6 && hull.max.x < 3.5, `${f}: ${JSON.stringify(hull)}`)
  const box = cargo.boundingBox!
  assert.ok(box.min.y > -0.01 && box.max.y < LOAD_TOP + 0.1 && Math.max(box.max.x, box.max.z, -box.min.x, -box.min.z) < BERTH.foot * 0.75, 'the load fits on the pad')
  assert.ok(pad.cloth.boundingBox!.min.y > 1.6, 'one walks under the banners')
  // outward: the hull's planks face away from its middle line
  const { position: p, normal: n } = ship.wood.attributes
  let [out, all] = [0, 0]
  for (let i = 0; i < 18 * 7 * 6; i++) if (Math.abs(p.getX(i)) > 0.4) { all++; if (p.getX(i) * n.getX(i) > 0) out++ }
  assert.ok(all > 200 && out === all, `${f}: ${out} of ${all} corners of the first side face outward`)
}

console.log(`base-harbor-caravan: ${most} triangles at most`)

// ---- in the real bases
Object.assign(globalThis, { localStorage: store })
/** Only for as long as the feature is put on: the bases are built as in any node test, without a page. */
const mount = (ctx: FeatureContext): (() => void) => {
  const el = (): object => ({ append() {}, remove() {} })
  Object.assign(globalThis, { document: { createElement: el, head: el(), getElementsByClassName: () => [] } })
  try {
    return plugin.mount!(ctx) as () => void
  } finally {
    delete (globalThis as { document?: unknown }).document
  }
}
const now = { mode: 'city', siege: null as SiegeParts | null }
const ctx = { get mode() { return now.mode }, hook: (n: string) => (n === 'siegeMatch' ? now.siege : null) } as unknown as FeatureContext
const { build } = CityWorld.prototype
const shown = (w: CityWorld): THREE.Object3D | undefined => w.scene.getObjectByName('base-harbor-caravan')

for (const faction of FACTION_IDS) {
  const cleanup = mount(ctx)
  const world = new CityWorld({ faction, seed: 1, quality: 'low', time: 'midday' })
  try {
    kept.clear()
    assert.ok(await world.build(async () => {}))
    const harbor = plugin.running!.harbor!
    assert.ok(harbor instanceof Harbor && shown(world), faction)

    // on free ground
    const all = world.colliders()
    const mine = new Set(all.slice(-3).map((c) => JSON.stringify(c)))
    assert.deepEqual([...mine], solids().map((c) => JSON.stringify(c)))
    const rest = buildShapes(all.slice(0, -3))
    const whole = buildShapes(all)
    for (const [x, z, r] of [[BERTH.x, BERTH.z, BERTH.foot + 1], ...POLES.map((p) => [p.x, p.z, 1])]) {
      const at = pushOut(rest, x, z, r)
      assert.ok(at.x === x && at.z === z, `${faction}: something stands at ${x}, ${z}`)
    }
    for (let z = 40; z < 66; z += 0.5) for (const x of [-3, 0, 3]) assert.deepEqual(pushOut(whole, x, z, 0.4), pushOut(rest, x, z, 0.4), 'the gate road')
    assert.notEqual(pushOut(whole, BERTH.x + 0.5, BERTH.z, 0.4).x, BERTH.x + 0.5, 'solid')

    // a siege is fought, and the player comes home
    now.mode = 'siege'
    now.siege = { o: { player: 'attacker' }, result: { winner: 'attacker', reason: 'core-destroyed' } }
    plugin.update!(ctx, DT)
    plugin.update!(ctx, DT)
    assert.equal(kept.get(OWED_KEY), '{"version":1,"owed":[true]}')
    now.mode = 'city'
    const before = loadProfile(Date.now())
    const player = { x: 0, z: 15 }
    for (let t = 0; t < SKIFF.soon + SKIFF.in + SKIFF.lower + 1; t += DT) harbor.update(DT, player)
    const after = loadProfile(Date.now())
    assert.deepEqual([after.wallet.gold - before.wallet.gold, after.wallet.essence - before.wallet.essence, after.stone - before.stone], [24, 4, 6], faction)
    assert.equal(after.wallet.history.at(-1)?.reason, 'Supply skiff')
    assert.deepEqual(plugin.running!.ledger.owed(), [], 'once')
    // the next call brings its crates and nothing for the purse
    for (let t = 0; t < SKIFF.port + SKIFF.out + SKIFF.every + SKIFF.in + SKIFF.lower + 2; t += DT) harbor.update(DT, player)
    assert.equal(harbor.voyage.calls, 2)
    assert.equal(loadProfile(Date.now()).wallet.gold, after.wallet.gold)

    // raiders cross that ground: it is put away, and the skiff waits
    if (faction === 'stone') {
      world.switchView('defend', { x: 0, z: 17 })
      const { x } = harbor.voyage
      for (let i = 0; i < 300; i++) harbor.update(DT, player)
      assert.ok(!shown(world)!.visible && harbor.voyage.x === x)
      assert.ok(!world.colliders().some((c) => mine.has(JSON.stringify(c))))
      world.switchView('city', { x: 0, z: 17 })
      harbor.update(DT, player)
      assert.ok(shown(world)!.visible && world.colliders().some((c) => mine.has(JSON.stringify(c))), 'in the Giant City too')

      // nothing is allocated for it
      plugin.running!.note.hush()
      const { gc } = globalThis as { gc?: () => void }
      const { process } = globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }
      if (gc) {
        const N = 6000
        const run = (): number => {
          gc()
          const from = process.memoryUsage().heapUsed
          for (let i = 0; i < N; i++) {
            harbor.update(DT, player)
            plugin.update!(ctx, DT)
          }
          return (process.memoryUsage().heapUsed - from) / N
        }
        run()
        const bytes = [run(), run(), run()].sort((a, b) => a - b)[1]
        assert.ok(bytes < 200, `${bytes} bytes a tick`)
        console.log(`base-harbor-caravan: ${bytes.toFixed(0)} bytes a tick; the motion graph is not touched`)
      }
    }

    // everything goes, once, whoever goes first
    const owned = new Set<THREE.EventDispatcher<{ dispose: object }>>()
    let drawn = 0
    shown(world)!.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      drawn++
      owned.add(o.geometry).add(o.material as THREE.Material)
    })
    assert.equal(drawn, 7, 'draw calls at most')
    let freed = 0
    for (const o of owned) o.addEventListener('dispose', () => { freed++ })
    let told = 0
    world.onColliders = () => { told++ }
    if (faction === 'stone' || faction === 'gale') world.dispose()
    else {
      cleanup()
      assert.ok(told > 0 && !shown(world) && world.colliders().length === all.length - 3)
    }
    assert.equal(freed, owned.size)
    assert.ok(!plugin.running?.harbor)
  } finally {
    cleanup()
    world.dispose()
    now.siege = null
  }
  assert.equal(CityWorld.prototype.build, build)
}

// ---- a vault without room: stone still comes; with room for nothing at all, it waits
{
  const l = new Ledger(store)
  const { wallet, ...p } = loadProfile(Date.now())
  const put = (stone: number): void => void kept.set('elemental-bases-progress-v1', JSON.stringify({ ...p, wallet: { ...wallet, gold: 9e5, essence: 9e5 }, stone, version: 2 }))
  let got: Bundle | null = null
  l.add(true)
  put(9999)
  pay(l, (g) => { got = g })
  assert.deepEqual([got, l.owed()], [{ gold: 0, essence: 0, stone: 0 }, [true]])
  put(10)
  pay(l, (g) => { got = g })
  assert.deepEqual([got, l.owed()], [{ gold: 0, essence: 0, stone: 6 }, []])
  got = null
  pay(l, (g) => { got = g })
  assert.equal(got, null, 'nothing owed, nothing said')
}

// in somebody else's base there is none
{
  now.mode = 'visit'
  const cleanup = mount(ctx)
  const world = new CityWorld({ faction: 'stone', seed: 1, quality: 'low', time: 'midday' })
  await world.build(async () => {})
  assert.ok(!shown(world))
  world.dispose()
  cleanup()
}

console.log('base-harbor-caravan: ok')
