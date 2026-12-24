// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/forge-detail/forge-detail.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { buildShapes, pushOut } from '../../walker/index.ts'
import { MAX_TIER, SLOT_IDS, bestSlot, blueprintById, changedSlots, displayTiers, newBench, placeOrder, raiseOrder, refusalText, type Bench, type ForgeHost } from './bench.ts'
import { FX_MOST, ForgeFx } from './fx.ts'
import { addGear } from './gear.ts'
import { createBlacksmithForge, forgePlacement, planForge, triggerForgeSparkBurst, type BlacksmithForgeModule } from './index.ts'
import { GROUND, ROUND, SPOTS, USE_RANGE, WORK, blowsUpTo, collidersOf, cornersOf, dipsUpTo, hammerLift, toLocal, toWorld, workAt } from './plan.ts'
import { Kit, triangles } from './shapes.ts'
import { heatColor, paintSurface, pictureSets, SURFACE_IDS } from './surfaces.ts'

let done = 0
function test(name: string, run: () => void): void {
  try {
    run()
    done++
  } catch (e) {
    console.log('FAIL', name)
    throw e
  }
}
const SEEDS = Array.from({ length: 40 }, (_, i) => i * 37 + 1)

test('the same faction and seed give the same forge, another seed another one', () => {
  for (const f of FACTION_IDS) {
    assert.deepEqual(planForge(f, 5), planForge(f, 5))
    assert.notEqual(JSON.stringify(planForge(f, 5)), JSON.stringify(planForge(f, 6)))
  }
})

test('everything stands on its ground, and nothing in anything else', () => {
  for (const f of FACTION_IDS) for (const seed of SEEDS) {
    const { blocks } = planForge(f, seed)
    for (const b of blocks) for (const [x, z] of cornersOf(b)) assert.ok(Math.abs(x) <= GROUND.halfX && Math.abs(z) <= GROUND.halfZ, `${b.id} ${x} ${z}`)
    const loose = blocks.filter((b) => /^clutter|plinth|grindstone|^stand|^post/.test(b.id))
    for (const a of loose) for (const b of loose) {
      if (a.id >= b.id) continue
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > Math.min(a.halfX, a.halfZ) + Math.min(b.halfX, b.halfZ), `${a.id} in ${b.id}`)
    }
  }
})

test('a player walks from the street to the anvil, the plinth and the stands', () => {
  for (const f of FACTION_IDS) for (const seed of SEEDS) {
    const at = { position: { x: 0, z: 0 }, yaw: 0 }
    const shapes = buildShapes(collidersOf(planForge(f, seed), at))
    const free = (x: number, z: number): boolean => {
      const p = pushOut(shapes, x, z, 0.45)
      return Math.hypot(p.x - x, p.z - z) < 1e-6
    }
    // flood from the street over a quarter-metre grid
    const step = 0.25
    const seen = new Set<string>()
    const next: [number, number][] = [[-3, 33]]
    while (next.length) {
      const [i, k] = next.pop()!
      const key = `${i},${k}`
      if (seen.has(key) || Math.abs(i * step) > GROUND.halfX || k * step > 8.5 || k * step < -8 || !free(i * step, k * step)) continue
      seen.add(key)
      next.push([i + 1, k], [i - 1, k], [i, k + 1], [i, k - 1])
    }
    const near = (x: number, z: number, r: number): boolean => [...seen].some((s) => {
      const [i, k] = s.split(',').map(Number)
      return Math.hypot(i * step - x, k * step - z) < r
    })
    assert.ok(near(SPOTS.use.x, SPOTS.use.z, 0.3), `${f} ${seed}: the anvil`)
    assert.ok(near(SPOTS.plinth.x, SPOTS.plinth.z, 1.6), `${f} ${seed}: the plinth`)
    assert.ok(near(4.95, -2.9, 1.6), `${f} ${seed}: the stands`)
    assert.ok(near(-4.4, -6.8, 1.7), `${f} ${seed}: the weapons`)
  }
})

test('it fits every base, turned to the street', () => {
  for (const f of FACTION_IDS) for (const seed of [1, 2, 3]) {
    const layout = starterBaseLayout(f, seed)
    const at = forgePlacement(layout)
    const [x, z] = toWorld(at, 0, 5)
    assert.ok(Math.abs(x) < Math.abs(at.position.x), 'its open side looks to the middle')
    const [lx, lz] = toLocal(at, x, z)
    assert.ok(Math.abs(lx) < 1e-9 && Math.abs(lz - 5) < 1e-9)
  }
})

test('the smith strikes, quenches and heats, always as often', () => {
  assert.equal(blowsUpTo(ROUND * 5), WORK.blows * 5)
  let last = 0
  let hits = 0
  for (let t = 0; t < ROUND * 3; t += 1 / 60) {
    const n = blowsUpTo(t)
    assert.ok(n === last || n === last + 1)
    if (n > last) {
      hits++
      const w = workAt(t)
      assert.ok(w.from === 'anvil' && w.to === 'anvil' && w.lift < 0.12 && w.swing > 0.95, 'it lands on the work')
    }
    last = n
  }
  assert.equal(hits, WORK.blows * 3)
  assert.equal(dipsUpTo(ROUND * 4) - dipsUpTo(0), 4)
  // nothing jumps
  let was = workAt(0)
  for (let t = 1 / 120; t < ROUND * 2; t += 1 / 120) {
    const w = workAt(t)
    assert.ok(Math.abs(w.lift * w.swing - was.lift * was.swing) < 0.16, `hammer at ${t}`)
    assert.ok(Math.abs(w.blow - was.blow) < 0.2, `bellows at ${t}`)
    was = w
  }
  assert.ok(hammerLift(0.45) > 0.95)
})

test('what is owned is what is shown', () => {
  const b: Bench = { ...newBench('tide'), items: { 'tide-hero-weapon': { tier: 2, design: 'even' }, 'tide-army-armor': { tier: 5, design: 'even' }, 'flame-hero-armor': { tier: 4, design: 'even' } } }
  const t = displayTiers(b)
  assert.equal(t['hero-weapon'], 2)
  assert.equal(t['army-armor'], 5)
  assert.equal(t['hero-armor'], 0)
  assert.equal(bestSlot(t), 'army-armor')
  assert.equal(bestSlot(displayTiers(newBench('tide'))), null)
  assert.deepEqual(changedSlots(displayTiers(newBench('tide')), t), ['hero-weapon', 'army-armor'].sort((a, c) => SLOT_IDS.indexOf(a as never) - SLOT_IDS.indexOf(c as never)))
})

test('an order costs Gold and Essence once, and a refused one nothing', () => {
  let bench = newBench('flame', { gold: 5000, essence: 1000 }, 10)
  let writes = 0
  const host: ForgeHost = { read: () => bench, write: (b) => { bench = b; writes++ } }
  const id = 'flame-hero-weapon'
  for (let tier = 1; tier <= MAX_TIER; tier++) {
    const before = bench.resources
    const r = placeOrder(host, raiseOrder(bench, id))
    assert.ok(r.ok && r.tier === tier)
    assert.ok(bench.resources.gold < before.gold)
  }
  assert.equal(writes, MAX_TIER)
  const top = placeOrder(host, raiseOrder(bench, id))
  assert.ok(!top.ok && refusalText(top.refusal, 5).length > 0)
  bench = newBench('flame', { gold: 1, essence: 0 }, 10)
  const poor = placeOrder(host, raiseOrder(bench, id))
  assert.ok(!poor.ok && bench.resources.gold === 1)
  assert.equal(writes, MAX_TIER)
})

test('every piece has a shape, and each tier another', () => {
  for (const f of FACTION_IDS) for (const slot of SLOT_IDS) {
    assert.ok(blueprintById(`${f}-${slot}`))
    const looks = new Set<string>()
    for (let tier = 1; tier <= MAX_TIER; tier++) {
      const k = new Kit()
      addGear(k, f, slot, tier)
      const shapes = k.build()
      let sum = 0
      let mark = ''
      for (const [id, g] of shapes) {
        const p = g.getAttribute('position').array
        for (const v of p) assert.ok(Number.isFinite(v), `${f} ${slot} ${tier}`)
        sum += triangles(g)
        const c = Array.from(g.getAttribute('color').array)
        mark += `${id} ${p.length} ${c.reduce((a, v) => a + v, 0).toFixed(2)};`
      }
      assert.ok(sum > 40 && sum < 10000, `${f} ${slot} ${tier}: ${sum} triangles`)
      looks.add(mark)
    }
    assert.equal(looks.size, MAX_TIER, `${f} ${slot}`)
  }
})

test('surfaces are painted: colour, relief and gloss all vary', () => {
  for (const id of SURFACE_IDS) {
    const m = paintSurface(id, 'gale', 64)
    for (const t of [m.normalMap, m.roughnessMap]) {
      const d = t.image.data as Uint8Array
      const seen = new Set<number>()
      for (let i = 1; i < d.length; i += 4) seen.add(d[i])
      assert.ok(seen.size > (id === 'cloth' && t === m.roughnessMap ? 0 : 6), `${id}`)
    }
  }
  const cold = heatColor(0, new THREE.Color())
  const hot = heatColor(1, new THREE.Color())
  assert.ok(cold.r === 0 && hot.r > hot.g && hot.g > hot.b && hot.b > 0)
})

test('fire and sparks stay within their pool and go out', () => {
  for (const q of ['low', 'high'] as const) {
    const fx = new ForgeFx(3, q)
    for (let i = 0; i < 400; i++) {
      fx.sparks(4)
      fx.quench(2)
      fx.update(1 / 30, 1)
      assert.ok(fx.count <= FX_MOST[q] && fx.drawn === fx.count)
    }
    for (let i = 0; i < 300; i++) fx.update(1 / 30, 0)
    assert.ok(fx.count > 10 && fx.count < FX_MOST[q] * 0.7, `${q} ${fx.count}`)
    // (a page that slept for an hour)
    fx.update(3600, 0)
    assert.ok(fx.count <= FX_MOST[q])
    for (const v of fx.mesh.geometry.getAttribute('aPlace').array) assert.ok(Number.isFinite(v))
    fx.dispose()
  }
})

test('two forges share their pictures, follow their save, and leave nothing behind', () => {
  let bench: Bench = { ...newBench('stone', { gold: 3000, essence: 500 }, 10) }
  const made: string[] = []
  const at = { position: { x: 40, z: -12 }, yaw: Math.PI / 2 }
  const forge: BlacksmithForgeModule = createBlacksmithForge({ faction: 'stone', seed: 1, quality: 'low', smith: false, ...at, host: { read: () => bench, write: (b) => void (bench = b) }, onForged: (p) => made.push(`${p.slot} ${p.tier} ${p.spent.gold > 0}`) })
  const other = createBlacksmithForge({ faction: 'stone', seed: 2, quality: 'low', smith: false })
  assert.equal(pictureSets(), 1)
  assert.equal(forge.info().shown.slot, null)
  const p = forge.interactionPoint()
  const [x, z] = toWorld(at, SPOTS.use.x, SPOTS.use.z)
  assert.ok(p.zoneId === 'blacksmith' && p.x === x && p.z === z && p.range === USE_RANGE)
  assert.ok(forge.order(raiseOrder(bench, 'stone-gadget-ward')).ok)
  assert.deepEqual(made, ['gadget-ward 1 true'])
  assert.ok(forge.info().tiers['gadget-ward'] === 1 && forge.info().shown.heat === 1)
  // the save changes elsewhere
  bench = { ...bench, items: { ...bench.items, 'stone-hero-armor': { tier: 3, design: 'ward' as never } } }
  for (let i = 0; i < 30; i++) forge.update(1 / 60, { x, z })
  assert.ok(forge.info().tiers['hero-armor'] === 3 && forge.info().shown.slot === 'hero-armor')
  assert.ok(triggerForgeSparkBurst(forge) > 5)
  const cost = forge.info()
  assert.ok(cost.draws <= 45 && cost.triangles < 110000, `${cost.draws} draws ${cost.triangles} triangles`)
  // far off the fire rests
  forge.update(1 / 60, { x: 300, z: 300 })
  assert.equal(forge.group.getObjectByName('forge-fx')!.visible, false)
  forge.dispose()
  assert.equal(pictureSets(), 1)
  other.dispose()
  other.dispose()
  assert.equal(pictureSets(), 0)
  assert.equal(triggerForgeSparkBurst(forge), 0)
  assert.throws(() => createBlacksmithForge({ faction: 'gale', seed: 1, host: { read: () => bench, write: () => {} } }))
})

console.log(`forge-detail: ${done} tests passed`)
