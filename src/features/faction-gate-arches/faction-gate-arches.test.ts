// node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/faction-gate-arches/faction-gate-arches.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { outpostWaypoints } from '../../bases/integration/city-details/plan.ts'
import { buildShapes, pushOut, type BaseCollider } from '../../bases/walker/index.ts'
import { BRAZIERS } from '../city-ambient-interactables/places.ts'
import { planCloth } from '../city-banner-cloth-sway/places.ts'
import sculpted from '../sculpted-faction-gates/register.ts'
import type { FeatureContext } from '../types.ts'
import { carveArch, carveMedal } from './arches.ts'
import { paintBanner, REACH, WarBanners } from './cloth.ts'
import { flameMatrix } from './fires.ts'
import { BANNER, BUDGET, HEARTH, MEDAL, PILASTER, PLANE, SITE, underside, welcome, WELCOME } from './looks.ts'
import plugin from './register.ts'

const { heapUsed, gc } = {
  heapUsed: () => (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process.memoryUsage().heapUsed,
  gc: (globalThis as unknown as { gc?: () => void }).gc,
}

// ---- the shapes
const [a, b, c, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
/** Whole numbers, unit normals, no triangle without area; returns how many there are. */
function sound(g: THREE.BufferGeometry, what: string): number {
  const p = g.getAttribute('position')
  const q = g.getAttribute('normal')
  assert.ok((p.array as Float32Array).every(Number.isFinite), `${what}: a corner is nowhere`)
  for (let i = 0; i < q.count; i++) assert.ok(Math.abs(n.fromBufferAttribute(q, i).length() - 1) < 0.02, `${what}: normal ${i}`)
  const index = g.index!
  let flat = 0
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(p, index.getX(i))
    b.fromBufferAttribute(p, index.getX(i + 1)).sub(a)
    c.fromBufferAttribute(p, index.getX(i + 2)).sub(a)
    if (b.cross(c).length() < 1e-9) flat++
  }
  assert.ok(flat < index.count / 300, `${what}: ${flat} triangles without area`)
  return index.count / 3
}

for (const faction of FACTION_IDS) {
  const parts = carveArch(faction, 1)
  let triangles = sound(carveMedal(faction, 1, 1), `${faction} medal`) * 2
  for (const [slot, g] of parts) {
    triangles += sound(g, `${faction} ${slot}`)
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [Math.abs(p.getX(i)), p.getY(i), PLANE - p.getZ(i)]
      // the doors swing through here, and people walk under the arch
      if (z > 34) assert.ok(x >= SITE.doors.half || y > SITE.doors.top, `${faction} ${slot}: in the doors' way at ${x}, ${y}, ${z}`)
      assert.ok(y >= -0.001, `${faction} ${slot}: under the ground`)
      if (z <= 34) assert.ok(x > SITE.pier.inner, `${faction} ${slot}: on the avenue`)
    }
  }
  assert.ok(triangles < BUDGET.triangles, `${faction}: ${triangles} triangles`)
  const again = carveArch(faction, 1)
  for (const [slot, g] of parts) assert.deepEqual(again.get(slot)!.getAttribute('position').array, g.getAttribute('position').array, 'the same seed, the same stones')

  const picture = paintBanner(faction, 64, 160, 1)
  assert.ok(new Set(picture.filter((_, i) => i % 4 === 0)).size > 20, 'cloth, thread and trim')
}

// the cloth stays clear of the arch and of the doors, whatever the wind
for (const calm of [false, true]) {
  const cloth = new WarBanners('flame', 1, true, calm)
  const { position, normal } = cloth.mesh.geometry.attributes
  sound(cloth.mesh.geometry, 'cloth')
  for (let t = 0; t < 40; t += 0.13) {
    cloth.update(t)
    for (let i = 0; i < position.count; i++) assert.ok(Math.abs(position.getZ(i) - BANNER.z) < REACH && normal.getZ(i) > 0.5)
  }
  cloth.dispose()
}
assert.ok(PLANE - BANNER.z + REACH < 35.2, 'in front of an open door')
assert.ok(BANNER.top - BANNER.length > 4.4, 'over everybody’s head')
assert.ok(underside(BANNER.x + BANNER.width / 2) > BANNER.top)

// the fires rise as somebody comes
assert.equal(welcome(60), WELCOME.least)
assert.equal(welcome(5), 1)
for (let d = 5; d < 40; d++) assert.ok(welcome(d) >= welcome(d + 1))
const tall = (warm: number, calm: boolean): number[] => Array.from({ length: 200 }, (_, i) => flameMatrix(new THREE.Matrix4(), 0, i * 0.05, warm, calm).elements[5])
const dim = tall(WELCOME.least, false)
assert.ok(tall(1, false).every((h, i) => h > dim[i]), 'every flame stands taller for a guest, at any moment')
const swing = (v: number[]): number => Math.max(...v) - Math.min(...v)
assert.ok(swing(tall(1, true)) < swing(tall(1, false)) / 4, 'Reduce motion')

// ---- in the real cities
interface Inside { districts: Record<'outpost' | 'city', { root: THREE.Object3D; crown: { group: THREE.Object3D }; walls: { group: THREE.Object3D } }> }
const { build } = CityWorld.prototype
const ctx = { mode: 'city' } as unknown as FeatureContext
const eye = new THREE.PerspectiveCamera()
const canvas = { toneMappingExposure: 1 } as unknown as THREE.WebGLRenderer
const ours = (o: THREE.Object3D): THREE.Mesh[] => {
  const out: THREE.Mesh[] = []
  o.traverse((m) => { if (m instanceof THREE.Mesh && m.name.startsWith('gate-arch:')) out.push(m) })
  return out
}
const seen = (o: THREE.Object3D | null): boolean => !o || (o.visible && seen(o.parent))

let bytes = 0
for (const faction of FACTION_IDS) {
  // in the order the registry mounts them: the other gate feature hides what hangs on the doors' hinges
  const cleanup = plugin.mount!(ctx) as () => void
  const others = sculpted.mount!(ctx) as () => void
  const world = new CityWorld({ faction, seed: 1, quality: 'low', time: 'midday' })
  const { districts } = world as unknown as Inside
  try {
    assert.ok(await world.build(async () => {}))
    ;(world as unknown as { sky: { mirror(): void } }).sky.mirror = () => undefined
    assert.ok(plugin.arches && sculpted.gates, `${faction}: built`)
    const { root, crown, walls } = districts.outpost
    root.updateMatrixWorld(true)
    const made = ours(world.scene)
    assert.equal(made.length, ours(root).length, 'all of it in the starter base’s own group')
    assert.ok(made.length <= BUDGET.calls, `${made.length} draw calls`)
    assert.ok(made.every(seen))
    world.scene.traverse((o) => { if (o.name.startsWith('faction-gate-arch')) o.traverse((l) => assert.ok(!(l instanceof THREE.Light), 'no light: it would compile the whole city again')) })

    // the site is as looks.ts has it
    const pier = world.plan.layout.solids.find((s) => s.id === 'gate-tower-right')!
    const [xs, zs] = [pier.area.map((p) => p.x), pier.area.map((p) => p.z)]
    assert.deepEqual([Math.min(...xs), Math.max(...xs)], [SITE.pier.inner, SITE.pier.outer])
    assert.ok(Math.abs(Math.min(...zs) - SITE.pier.face) < 0.25)
    const doors = new THREE.Box3().setFromObject(walls.group.getObjectByName('war-gate-leaf-left')!)
    assert.ok(doors.max.y <= SITE.doors.top && -doors.min.x < SITE.doors.half)
    const over = new THREE.Box3().setFromObject(crown.group.children.find((o) => o.name.endsWith('inner'))!)
    assert.ok(over.min.y >= SITE.doors.top - 0.05 && over.min.y < SITE.crown + 0.1, 'the pilasters reach the crown')

    // the stones are the crown's, the fire the walls': nothing new to compile for them
    const worn = new Set<unknown>()
    for (const g of [crown.group, walls.group]) g.traverse((o) => { if (o instanceof THREE.Mesh) worn.add(o.material) })
    const fresh = made.filter((m) => !worn.has(m.material)).map((m) => m.name)
    assert.deepEqual(fresh.sort(), ['gate-arch:banners', 'gate-arch:glow-light'])

    // solid, on free ground, and nobody's way or handle is taken
    const all = world.colliders()
    const boxes = all.filter((q): q is Extract<BaseCollider, { kind: 'box' }> => q.kind === 'box')
    const mine = boxes.filter((q) => (q.height === 1.6 && Math.abs(Math.abs(q.minX + q.maxX) / 2 - HEARTH.x) < 1e-6) || (q.height === 5 && Math.abs(Math.min(Math.abs(q.minX), Math.abs(q.maxX)) - PILASTER.x0) < 1e-6 && q.minZ > 38))
    assert.equal(mine.length, 4)
    const rest = buildShapes(all.filter((q) => !(mine as BaseCollider[]).includes(q)))
    const whole = buildShapes(all)
    for (const q of mine.filter((m) => m.height === 1.6)) {
      const [x, z] = [(q.minX + q.maxX) / 2, (q.minZ + q.maxZ) / 2]
      const free = pushOut(rest, x, z, HEARTH.half)
      assert.ok(free.x === x && free.z === z, `${faction}: something stood at ${x}, ${z}`)
      const now = pushOut(whole, x, z, 0.3)
      assert.ok(now.x !== x || now.z !== z, 'solid')
      for (const w of [...outpostWaypoints(world.plan), ...world.plan.points, ...BRAZIERS]) assert.ok(Math.hypot(w.x - x, w.z - z) > 1.4, `${faction}: at ${w.x}, ${w.z}`)
      for (const h of planCloth(world.plan.layout, 'outpost', [])) if (h.y < 5) assert.ok(Math.hypot(h.x - x, h.z - z) > 0.9, `${faction}: a fire under the cloth ${h.id}`)
    }
    for (const x of [-4, 0, 4]) for (let z = 14; z < 40; z += 0.5) {
      const [was, is] = [pushOut(rest, x, z, 0.4), pushOut(whole, x, z, 0.4)]
      assert.deepEqual([is.x, is.z], [was.x, was.z], 'the way to the doors is as it was')
    }

    // the signs go with the doors
    const run = (seconds: number, z: number): void => {
      for (let t = 0; t < seconds; t += 1 / 30) world.update(1 / 30, { x: 0, y: 0, z }, eye, canvas)
    }
    run(4, 0)
    const arches = plugin.arches!
    const cool = arches.info().warm
    run(6, 30)
    assert.ok(cool < 0.4 && arches.info().warm > 0.95, 'the fires rise')
    root.updateMatrixWorld(true)
    for (const m of made.filter((o) => o.name === 'gate-arch:door')) {
      const box = new THREE.Box3().setFromObject(m)
      const side = Math.sign(box.min.x)
      assert.ok(Math.max(Math.abs(box.min.x), Math.abs(box.max.x)) < SITE.pier.inner - 0.3 && Math.abs(box.min.x * side) > 5, 'an open door’s sign is beside the way, clear of the pier')
      assert.ok(Math.abs((box.min.z + box.max.z) / 2 - (40.35 - MEDAL.x)) < 0.1)
    }

    // a frame of ours allocates (as good as) nothing
    const step = (plugin.arches as unknown as { step(dt: number, p: { x: number; z: number }): void })
    const player = { x: 0, z: 20 }
    for (let i = 0; i < 3000; i++) step.step(1 / 60, player)
    if (gc) {
      const samples = [0, 1, 2, 3, 4].map(() => {
        gc()
        const from = heapUsed()
        for (let i = 0; i < 400; i++) step.step(1 / 60, player)
        return (heapUsed() - from) / 400
      }).sort((x, y) => x - y)
      assert.ok(samples[2] < 400, `${samples[2]} bytes a frame`)
      bytes = Math.max(bytes, samples[2])
    }

    // the Giant City has its own great gate: nothing of ours is seen, nothing is solid
    world.switchView('city', { x: 0, z: 17 })
    assert.ok(!made.some(seen))
    assert.ok(!world.colliders().some((q) => q.kind === 'box' && q.height === 1.6 && Math.abs(Math.abs(q.minX + q.maxX) / 2 - HEARTH.x) < 1e-6))
    world.switchView('outpost', { x: 0, z: 17 })
    assert.ok(made.every(seen))

    // everything goes, once, whoever goes first: the city, the mode or the feature
    let freed = 0
    let lent = 0
    const owned = new Set<THREE.EventDispatcher<{ dispose: object }>>()
    for (const m of made) {
      owned.add(m.geometry)
      if (!worn.has(m.material)) owned.add(m.material as THREE.Material)
      else (m.material as THREE.Material).addEventListener('dispose', () => { lent++ })
    }
    for (const o of owned) o.addEventListener('dispose', () => { freed++ })
    const before = world.colliders()
    assert.equal(mine.filter((q) => before.includes(q)).length, 4)
    let told = 0
    world.onColliders = () => { told++ }
    if (faction === 'stone') world.dispose()
    else if (faction === 'tide') cleanup()
    else plugin.onModeChange!(ctx, 'menu')
    assert.equal(freed, owned.size, `${faction}: ${freed} of ${owned.size} freed`)
    assert.equal(plugin.arches, null)
    if (faction !== 'stone') {
      assert.equal(lent, 0, 'the crown and the walls keep their materials')
      assert.equal(ours(world.scene).length, 0)
      assert.equal(world.colliders().length, before.length - 4)
      assert.ok(told > 0, 'the walker hears of it')
      run(0.1, 0)
    }
    plugin.onModeChange!(ctx, 'menu')
    assert.equal(freed, owned.size)
  } finally {
    others()
    cleanup()
    world.dispose()
  }
  assert.equal(CityWorld.prototype.build, build, 'the city builds as it did')
}

console.log(`faction gate arches: ok (${Math.round(bytes)} bytes a frame)`)
