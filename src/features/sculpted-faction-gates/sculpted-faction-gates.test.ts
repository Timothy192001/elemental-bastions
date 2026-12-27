// node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/sculpted-faction-gates/sculpted-faction-gates.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, makeRng } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { buildShapes, pushOut, type BaseCollider } from '../../bases/walker/index.ts'
import type { FeatureContext } from '../types.ts'
import { drawLeaf } from './doors.ts'
import { raisedTo, ratchet, stepGrate } from './grate.ts'
import { ALCOVE, BRAZIER, BUDGET, GATE_LOOKS, GRATE } from './looks.ts'
import plugin from './register.ts'
import { halfOf, Sculptor } from './sculpt.ts'

const { heapUsed, gc } = {
  heapUsed: () => (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process.memoryUsage().heapUsed,
  gc: (globalThis as unknown as { gc?: () => void }).gc,
}

// ---- no two factions share a carved shape
for (const part of ['stud', 'strap', 'field', 'alcoveRoof', 'tooth'] as const) assert.equal(new Set(FACTION_IDS.map((f) => GATE_LOOKS[f][part])).size, FACTION_IDS.length, part)

// ---- the portcullis: up before anybody can be under it, down only behind shut doors, at any frame rate
for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.1]) {
  const g = { up: 0, shut: 0 }
  let t = 0
  while (g.up < 1) {
    stepGrate(g, 1e-9, dt)
    t += dt
    assert.ok(t < 5)
  }
  assert.ok(Math.abs(t - GRATE.up) <= dt + 1e-6, `up in ${t}`)
  // the doors begin to open 17 m from the gate's middle: a sprint at 9 m/s is not at the iron before it is up
  assert.ok(t < (17 - 1.5) / 9)
  for (let i = 0; i < 100; i++) stepGrate(g, 0.4, dt)
  assert.equal(g.up, 1, 'it waits while the doors move')
  stepGrate(g, 0, dt)
  assert.equal(g.up, 1, 'and a moment longer')
  for (t = 0; g.up > 0; t += dt) stepGrate(g, 0, dt)
  assert.ok(t > GRATE.down && t < GRATE.down + GRATE.rest + 2 * dt)
}
for (const calm of [false, true]) {
  let last = 0
  for (let i = 0; i <= 500; i++) {
    const at = ratchet(i / 500, calm)
    assert.ok(at >= last - 1e-9 && at <= 1, 'never back down on the way up')
    last = at
  }
  assert.equal(ratchet(0, calm), 0)
  assert.equal(ratchet(1, calm), 1)
}
assert.equal(ratchet(0.3, true), 0.3)
// raised it is over people's heads, and its top stays inside the deck
for (const [crown, deck] of [[4.8, 7.5], [7.86, 13.5]]) {
  const y = raisedTo(crown, deck)
  assert.ok(y > 3.2 && y * 2 + 0.1 < deck, `${y}`)
}

// ---- the tools
{
  const right = halfOf(new THREE.BoxGeometry(2, 1, 1), 1)
  const left = halfOf(new THREE.BoxGeometry(2, 1, 1), -1)
  for (const [g, s] of [[right, 1], [left, -1]] as const) {
    g.computeBoundingBox()
    const { min, max } = g.boundingBox!
    assert.deepEqual([min.x, max.x], s > 0 ? [0, 1] : [-1, 0])
  }
}
/** Corners finite, no triangle without area, and every face looking the way its normal says. */
function sound(g: THREE.BufferGeometry, what: string): number {
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const [a, b, c, m] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  let turned = 0
  for (let i = 0; i < p.count; i += 3) {
    ;[a, b, c].forEach((v, k) => v.fromBufferAttribute(p, i + k))
    m.fromBufferAttribute(n, i)
    const area = b.sub(a).cross(c.sub(a))
    if (!(area.length() > 1e-8)) throw new Error(`${what}: a flat triangle at ${a.toArray()}`)
    if (area.dot(m) < 0) turned++
  }
  assert.equal(turned, 0, `${what}: ${turned} faces inside out`)
  // the walls' own meshes have a colour of four bytes: any other would be a shader more
  assert.equal(g.getAttribute('color').itemSize, 4)
  return p.count / 3
}
for (const f of FACTION_IDS) for (const lite of [true, false]) {
  const leaf = { width: 5.12, height: 5 }
  const boxes = ([-1, 1] as const).map((side) => {
    const s = new Sculptor(lite)
    drawLeaf(s, f, side, leaf, makeRng(4))
    const box = new THREE.Box3()
    for (const [slot, g] of s.done()) {
      sound(g, `${f} door ${slot}`)
      g.computeBoundingBox()
      box.union(g.boundingBox!)
      const p = g.getAttribute('position')
      // near its edges the leaf lies behind the arch (0.2 m before the hinge line)
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.15 || p.getY(i) > leaf.height - 0.12) assert.ok(p.getZ(i) < 0.2, `${f}: ${slot} in the arch, ${p.getZ(i)}`)
    }
    return box
  })
  // the left one reaches right, the right one left, and neither past the middle
  assert.ok(boxes[0].max.x <= leaf.width + 0.001 && boxes[0].max.x > leaf.width - 0.05, `${f}: ${boxes[0].max.x}`)
  assert.ok(boxes[1].min.x >= -leaf.width - 0.001 && boxes[1].min.x < -leaf.width + 0.05)
  assert.ok(boxes.every((b) => b.min.y > -0.01 && b.max.y < leaf.height + 0.02))
}

// ---- in the real cities
interface Inside { districts: Record<'outpost' | 'city', { root: THREE.Object3D; walls: { group: THREE.Object3D } }> }
const { build } = CityWorld.prototype
const ctx = { mode: 'city' } as unknown as FeatureContext
const eye = new THREE.PerspectiveCamera()
const canvas = { toneMappingExposure: 1 } as unknown as THREE.WebGLRenderer
const ours = (o: THREE.Object3D): THREE.Mesh[] => {
  const out: THREE.Mesh[] = []
  o.traverse((c) => { if (c instanceof THREE.Mesh && c.name.startsWith('sculpted-gate:')) out.push(c) })
  return out
}

// (Tide's is the heaviest gate: at both levels of detail)
let bytes = 0
const CITIES = [['stone', 'low'], ['flame', 'low'], ['gale', 'medium'], ['tide', 'medium'], ['tide', 'low']] as const
assert.ok(FACTION_IDS.every((f) => CITIES.some(([c]) => c === f)))
for (const [faction, quality] of CITIES) {
  const cleanup = plugin.mount!(ctx)!
  const world = new CityWorld({ faction, seed: 1, quality, time: 'midday' })
  const { districts } = world as unknown as Inside
  try {
    assert.ok(await world.build(async () => {}))
    // (the sky's mirror wants a real renderer)
    ;(world as unknown as { sky: { mirror(): void } }).sky.mirror = () => undefined
    const gates = plugin.gates!
    assert.ok(gates, `${faction}: built`)
    assert.equal(gates.info().gates, 2)
    for (const g of world.scene.getObjectsByProperty('type', 'Group')) if (g.name.startsWith('sculpted-gate')) g.traverse((o) => assert.ok(!(o instanceof THREE.Light), 'no light: it would compile the whole city again'))

    for (const view of ['outpost', 'city'] as const) {
      if (view === 'city') world.switchView('city', { x: 0, z: 17 })
      const { root, walls } = districts[view]
      root.updateMatrixWorld(true)
      const made = ours(root)
      const slots = made.map((m) => m.name.slice(14)).sort()
      assert.deepEqual(slots, ['door-metal', 'door-metal', 'door-timber', 'door-timber', 'flames', 'portcullis-metal', 'still-glow', 'still-metal', 'still-stone'], `${faction} ${view}`)
      assert.ok(made.length <= BUDGET.calls)
      let triangles = 0
      for (const m of made) triangles += m instanceof THREE.InstancedMesh ? 12 : sound(m.geometry, `${faction} ${view} ${m.name}`)
      assert.ok(triangles < BUDGET.triangles[quality === 'low' ? 'lite' : 'full'], `${faction} ${view}: ${triangles} triangles`)
      // all but the metal is the walls' own material
      const worn = new Set<unknown>()
      walls.group.traverse((o) => { if (o instanceof THREE.Mesh && !o.name.startsWith('sculpted-gate:')) worn.add(o.material) })
      for (const m of made) if (!m.name.endsWith('metal')) assert.ok(worn.has(m.material), m.name)
      // the plain leaves and iron are out of sight, all of them and nothing else (7 meshes; 10 where the studs are their own)
      let hidden = 0
      walls.group.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || o.name.startsWith('sculpted-gate:')) return
        const plain = ['war-gate-leaf-left', 'war-gate-leaf-right', 'war-gate-portcullis'].includes(o.parent?.name ?? '')
        assert.equal(o.visible, !plain, `${faction} ${view}: ${o.parent?.name} ${o.name}`)
        if (plain) hidden++
      })
      assert.ok(hidden >= 7 && made.length - hidden <= 2, `${faction} ${view}: ${hidden}`)

      // shut: iron on the sill, and the doors' sign whole across both leaves
      const run = (seconds: number, z: number): void => {
        for (let t = 0; t < seconds; t += 1 / 30) world.update(1 / 30, { x: 0, y: 0, z }, eye, canvas)
      }
      run(6, 0)
      const down = gates.info()
      assert.ok(down.up === 0 && down.grate < 0.1, `${faction} ${view}: ${JSON.stringify(down)}`)
      const grate = new THREE.Box3().setFromObject(made.find((m) => m.name.includes('portcullis'))!)
      assert.ok(grate.min.y > 0 && grate.min.y < 0.12 && grate.max.x < 5.02 && grate.min.x > -5.02)
      // somebody comes: the iron is up before the doors let them through
      let free = -1
      for (let t = 0; t < 4 && free < 0; t += 1 / 30) {
        run(1 / 60, 57)
        const at = pushOut(buildShapes(world.colliders()), 0, 40.4, 0.4)
        if (at.x === 0 && at.z === 40.4) free = gates.info().up
      }
      assert.equal(free, 1, `${faction} ${view}: the way is free with the iron at ${free}`)
      const { grate: high } = gates.info()
      assert.ok(high > 3.2, `${high}`)

      // what stands there is solid, on open ground, and leaves the road and the ways of the people free
      const all = world.colliders()
      const mine = all.slice(-4) as Extract<BaseCollider, { kind: 'box' }>[]
      const rest = buildShapes(all.slice(0, -4))
      const whole = buildShapes(all)
      for (const b of mine) {
        assert.ok(Math.min(Math.abs(b.minX), Math.abs(b.maxX)) > 6.5, 'clear of the road')
        const [x, z] = [(b.minX + b.maxX) / 2, b.maxZ - 0.35]
        const at = pushOut(rest, x, z, 0.3)
        assert.ok(at.x === x && at.z === z, `${faction} ${view}: something stood at ${x}, ${z} already`)
        const now = pushOut(whole, x, z, 0.3)
        assert.ok(now.x !== x || now.z !== z, 'solid')
        // and a walker fits past in front
        const by = pushOut(whole, x, b.maxZ + 0.7, 0.4)
        assert.ok(by.free && by.x === x, `${faction} ${view}: no way round at ${x}`)
      }
      for (const x of [-3, 0, 3]) for (let z = 36; z < 50; z += 0.5) {
        const before = pushOut(rest, x, z, 0.4)
        const after = pushOut(whole, x, z, 0.4)
        assert.deepEqual([after.x, after.z], [before.x, before.z], 'the gate road is as it was')
      }
      assert.ok(mine.every((b) => (b.height ?? 0) >= Math.min(ALCOVE.height, BRAZIER.top)))
    }

    // a frame leaves no garbage, with the iron going up and down and the fires burning
    if (gc) {
      const own = gates as unknown as { step(dt: number): void; gates: Map<string, { hinge: THREE.Object3D; state: { up: number } }> }
      const { hinge, state } = own.gates.get(world.view)!
      const stood = hinge.rotation.y
      let least = 1
      let most = 0
      const frames = (n: number): void => {
        for (let i = 0; i < n; i++) {
          if (i % 200 === 0) hinge.rotation.y = i % 400 ? 0 : 1
          own.step(1 / 60)
          least = Math.min(least, state.up)
          most = Math.max(most, state.up)
        }
      }
      frames(3000)
      assert.deepEqual([least, most], [0, 1], 'the iron went all the way, both ways')
      const samples = [0, 1, 2, 3, 4].map(() => {
        gc()
        const from = heapUsed()
        frames(400)
        return (heapUsed() - from) / 400
      }).sort((x, y) => x - y)
      assert.ok(samples[2] < 400, `${faction}: ${samples[2]} bytes a frame`)
      bytes = Math.max(bytes, samples[2])
      hinge.rotation.y = stood
    }

    // everything goes, once, whoever goes first: the city, the mode or the feature
    let freed = 0
    const owned = new Set<THREE.EventDispatcher<{ dispose: object }>>()
    const others = new Set<THREE.EventDispatcher<{ dispose: object }>>()
    let lent = 0
    for (const m of ours(world.scene)) {
      owned.add(m.geometry)
      if (m.name.endsWith('metal')) owned.add(m.material as THREE.Material)
      else others.add(m.material as THREE.Material)
    }
    for (const o of owned) o.addEventListener('dispose', () => { freed++ })
    for (const o of others) o.addEventListener('dispose', () => { lent++ })
    assert.equal(owned.size, 2 * 9 + 1)
    const solids = world.colliders().length
    const wallsOf = [districts.outpost.walls.group, districts.city.walls.group]
    let told = 0
    world.onColliders = () => { told++ }
    if (faction === 'stone') world.dispose()
    else if (faction === 'tide') cleanup()
    else plugin.onModeChange!(ctx, 'menu')
    assert.equal(freed, owned.size, `${faction}: ${freed} of ${owned.size} freed`)
    assert.equal(plugin.gates, null)
    if (faction !== 'stone') {
      assert.equal(lent, 0, 'the walls keep their materials')
      assert.equal(ours(world.scene).length, 0)
      assert.equal(world.colliders().length, solids - 4)
      assert.ok(told > 0, 'the walker hears of it')
      for (const w of wallsOf) w.traverse((o) => assert.ok(o.visible, `${o.name} is back`))
      assert.ok(!Object.hasOwn(world, 'update') || world.update === CityWorld.prototype.update)
      world.update(1 / 30, { x: 0, y: 0, z: 0 }, eye, canvas)
    }
    plugin.onModeChange!(ctx, 'menu')
    assert.equal(freed, owned.size)
  } finally {
    cleanup()
    world.dispose()
  }
  assert.equal(CityWorld.prototype.build, build, 'the city builds as it did')
}

console.log(`sculpted faction gates: ok${gc ? ` (${Math.round(bytes)} bytes a frame)` : ''}`)
