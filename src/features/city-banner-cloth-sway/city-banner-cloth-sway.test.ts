// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-banner-cloth-sway/city-banner-cloth-sway.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { outpostLots, planCityDetails } from '../../bases/integration/city-details/plan.ts'
import type { FeatureContext } from '../types.ts'
import { clothGeometry } from './cloth.ts'
import { DETAIL, KINDS, LOOKS, SIZES, clothLength } from './looks.ts'
import { STAFF_BARE, planCloth, type Hang, type ViewId } from './places.ts'
import plugin from './register.ts'
import { FREE_LEAN, LOOP, SWAY_GLSL, WALL_LEAN, WAVES, swayOut } from './sway.ts'
import { COLUMNS, hemLine, weaveCloth, weaveRows, type ClothPixels } from './weave.ts'

const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) < by, `${what}: ${a} against ${b}`)

// the wind: nothing moves at the bar, wall cloth never goes into the wall, and the clock can go round unseen
for (let i = 1; i < 4000; i++) {
  const r = (k: number): number => (Math.sin(i * k) * 43758.5453) % 1
  const [across, down, phase, x, z, t] = [r(1.1) * 1.3, Math.abs(r(2.3)) * 6, r(3.7) * 7, r(4.1) * 40, r(5.3) * 40, Math.abs(r(6.9)) * LOOP]
  assert.equal(swayOut(across, 0, 0.1, WALL_LEAN, phase, x, z, t), 0)
  const out = swayOut(across, down, 0.1, WALL_LEAN, phase, x, z, t)
  assert.ok(out >= 0 && out < down * 0.2, `${out} m out at ${down} m down`)
  near(swayOut(across, down, 0.1, FREE_LEAN, phase, x, z, t + LOOP), swayOut(across, down, 0.1, FREE_LEAN, phase, x, z, t), 1e-6, 'the loop')
}
{
  const at = Array.from({ length: 40 }, (_, i) => swayOut(0.3, 3, 0.1, WALL_LEAN, 1, 0, 0, i / 10))
  assert.ok(Math.max(...at) - Math.min(...at) > 0.03, 'it moves')
  at.forEach((v, i) => { if (i) near(v, at[i - 1], 0.05, 'smoothly') })
  // the shader's sum is written from the same table
  for (const [d, a] of WAVES) assert.ok(SWAY_GLSL.includes(d.toFixed(5)) && SWAY_GLSL.includes(a.toFixed(5)))
}

// the woven pictures
const N = 512
const cloth = {} as Record<FactionId, ClothPixels>
for (const f of FACTION_IDS) {
  const rows = weaveRows(f, N)
  let step = rows.next()
  while (!step.done) step = rows.next()
  cloth[f] = step.value
}
const spread = (p: Uint8Array | Uint8ClampedArray, channel: number, from = 0, to = N): number => {
  let [n, sum, square] = [0, 0, 0]
  for (let y = 0; y < N; y++) for (let x = from; x < to; x++) {
    const v = p[(y * N + x) * 4 + channel]
    n++
    sum += v
    square += v * v
  }
  return Math.sqrt(square / n - (sum / n) ** 2)
}
for (const f of FACTION_IDS) {
  const { color, normal, surface } = cloth[f]
  assert.ok(spread(color, 0) + spread(color, 1) + spread(color, 2) > 20, `${f}: a picture`)
  assert.ok(spread(normal, 0) > 3 && spread(normal, 1) > 3, `${f}: threads in relief`)
  assert.ok(spread(surface, 1) > 8, `${f}: rough and smooth`)
  assert.ok(spread(surface, 2) > 20, `${f}: metal thread beside cloth`)
  for (const k of KINDS) {
    const [from, wide] = COLUMNS[k].map((v) => (v * N) / 1024)
    const mid = Math.round(from + wide / 2)
    const solid = (x: number, y: number): boolean => surface[(y * N + x) * 4] > 127
    let holes = 0
    // (between the loops over the bar, down to 0.14 m, there is none)
    for (let y = Math.ceil((0.14 / (SIZES[k].head + SIZES[k].middle + SIZES[k].hem)) * N); y < N * 0.5; y++) if (!solid(mid, y)) holes++
    assert.equal(holes, 0, `${f} ${k}: whole above the hem`)
    // the hem is cut to a shape and frayed
    const ends = new Set<number>()
    for (let x = Math.ceil(from) + 2; x < from + wide - 2; x++) {
      let y = N - 1
      while (y > 0 && !solid(x, y)) y--
      ends.add(y)
    }
    assert.ok(ends.size > 4, `${f} ${k}: a hem of ${ends.size} lengths`)
    // the middle repeats without a seam: its last rows are as the head's last
    const s = SIZES[k]
    const whole = s.head + s.middle + s.hem
    const [a, b] = [s.head, s.head + s.middle].map((v) => Math.round((v / whole) * N) - 2)
    let off = 0
    for (let x = Math.ceil(from) + 2; x < from + wide - 2; x++) off += Math.abs(color[(a * N + x) * 4] - color[(b * N + x) * 4])
    assert.ok(k === 'pennant' || off / wide < 16, `${f} ${k}: a seam of ${off / wide}`)
    for (let u = 0; u <= 1; u += 0.1) assert.ok(Number.isFinite(hemLine(f, k, u)))
  }
}
for (const a of FACTION_IDS) for (const b of FACTION_IDS) if (a < b) {
  let off = 0
  for (let i = 0; i < N * N * 4; i += 4) off += Math.abs(cloth[a].color[i] - cloth[b].color[i]) + Math.abs(cloth[a].color[i + 2] - cloth[b].color[i + 2])
  assert.ok(off / (N * N) > 12, `${a} and ${b} have cloth of their own`)
}
{
  const maps = await weaveCloth('gale', 512)
  let gone = 0
  const all = [maps.map, maps.normalMap, maps.surface]
  for (const t of all) t.addEventListener('dispose', () => gone++)
  maps.dispose()
  assert.equal(gone, 3)
}

// what hangs where
for (const f of FACTION_IDS) for (const seed of [1, 2, 7]) {
  const plan = planCityDetails(f, seed)
  for (const view of ['outpost', 'city'] as ViewId[]) {
    const hangs = planCloth(plan.layout, view, view === 'city' ? plan.lots : outpostLots(plan))
    assert.equal(new Set(hangs.map((h) => h.id)).size, hangs.length)
    const kinds = new Set(hangs.map((h) => h.kind))
    assert.ok(kinds.has('tapestry') && kinds.has('pennant') && (view === 'outpost' || kinds.has('banner')), `${f} ${view}: ${[...kinds]}`)
    for (const h of hangs) {
      assert.ok(h.y - clothLength(h.kind, h.scale, h.middles) > 1.2, `${f} ${h.id} is out of reach`)
      assert.ok((h.rake === undefined) !== (h.back === undefined), `${h.id}: on a wall or on a staff`)
      assert.ok(h.kind !== 'pennant' || h.middles === 1, `${h.id}: chevrons cut in two`)
    }
    for (const q of ['low', 'medium', 'high'] as const) {
      const g = clothGeometry(f, hangs, q)
      const n = g.getAttribute('position').count
      const tris = g.index!.count / 3
      for (const name of ['normal', 'uv', 'aSway', 'aLean']) assert.equal(g.getAttribute(name).count, n)
      assert.ok(g.getAttribute('position').array.every(Number.isFinite))
      assert.ok(tris < { low: 16000, medium: 40000, high: 60000 }[q], `${f} ${view} ${q}: ${tris} triangles`)
      g.dispose()
    }
  }
}
assert.ok(DETAIL.low.picture < DETAIL.high.picture)
assert.equal(new Set(FACTION_IDS.map((f) => LOOKS[f].field)).size, 4)

/** Which cloth has a triangle of `view` in it: from its bar to its hem, and as far out as it hangs in a calm. */
function blocked(root: THREE.Object3D, hangs: readonly Hang[]): string[] {
  const boxes = hangs.map((h) => {
    const width = SIZES[h.kind].width * h.scale
    const long = clothLength(h.kind, h.scale, h.middles)
    const staff = h.rake !== undefined
    const facing = staff ? h.yaw - Math.PI / 2 : h.yaw
    const half = width / 2 + 0.05
    const middle = staff ? STAFF_BARE + width / 2 : 0
    return { h, c: Math.cos(facing), s: Math.sin(facing), r: middle + half + 0.4, long, box: new THREE.Box3(new THREE.Vector3(middle - half, -long, staff ? -0.12 : 0), new THREE.Vector3(middle + half, 0.05, 0.14)), hit: false }
  })
  const m = new THREE.Matrix4()
  const own = new THREE.Matrix4()
  const t = new THREE.Triangle()
  const p = [t.a, t.b, t.c]
  root.updateWorldMatrix(true, true)
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || /^banner-cloth/.test(o.name) || (o.parent instanceof THREE.LOD && o.parent.levels[0].object !== o)) return
    const mat = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.Material
    if (mat.transparent) return
    const g = o.geometry as THREE.BufferGeometry
    const at = g.getAttribute('position')
    const ix = g.index
    g.computeBoundingSphere()
    const ball = new THREE.Sphere()
    const many = o instanceof THREE.InstancedMesh ? o.count : 1
    for (let k = 0; k < many; k++) {
      m.copy(o.matrixWorld)
      if (o instanceof THREE.InstancedMesh) m.multiply((o.getMatrixAt(k, own), own))
      ball.copy(g.boundingSphere!).applyMatrix4(m)
      const by = boxes.filter((b) => !b.hit && Math.hypot(ball.center.x - b.h.x, ball.center.z - b.h.z) < ball.radius + b.r)
      if (!by.length) continue
      for (let i = 0; i < (ix ? ix.count : at.count); i += 3) {
        p.forEach((v, j) => v.fromBufferAttribute(at, ix ? ix.getX(i + j) : i + j).applyMatrix4(m))
        const [x0, x1, z0, z1] = [Math.min(t.a.x, t.b.x, t.c.x), Math.max(t.a.x, t.b.x, t.c.x), Math.min(t.a.z, t.b.z, t.c.z), Math.max(t.a.z, t.b.z, t.c.z)]
        for (const b of by) {
          const { h, r, c, s } = b
          if (b.hit || x0 > h.x + r || x1 < h.x - r || z0 > h.z + r || z1 < h.z - r) continue
          const [q0, q1, q2] = p.map((v) => {
            const [dx, dz] = [v.x - h.x, v.z - h.z]
            const across = dx * c - dz * s
            return new THREE.Vector3(across, v.y - h.y - (h.rake ?? 0) * across, dx * s + dz * c)
          })
          if (b.box.intersectsTriangle(new THREE.Triangle(q0, q1, q2))) b.hit = true
        }
      }
    }
  })
  return boxes.filter((b) => b.hit).map((b) => b.h.id)
}

// the real cities: hung clear of stone and trees, one mesh a view, gone with the city or with the feature
const { build } = CityWorld.prototype
const ctx = { mode: 'city', hook: () => null } as unknown as FeatureContext
const leave = plugin.mount!(ctx) as () => void
assert.notEqual(CityWorld.prototype.build, build)
const clothOf = (w: CityWorld): THREE.Mesh[] => {
  const all: THREE.Mesh[] = []
  w.scene.traverse((o) => { if (/^banner-cloth/.test(o.name)) all.push(o as THREE.Mesh) })
  return all
}
for (const [i, faction] of FACTION_IDS.entries()) {
  const world = new CityWorld({ faction, seed: 1, quality: 'low', time: 'goldenHour' })
  assert.ok(await world.build(async () => {}))
  const meshes = clothOf(world)
  assert.deepEqual(meshes.map((m) => m.name).sort(), ['banner-cloth-city', 'banner-cloth-outpost'])
  assert.equal(meshes[0].material, meshes[1].material, 'one material')
  const material = meshes[0].material as THREE.MeshStandardMaterial
  const s = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }
  material.onBeforeCompile(s as never, null as never)
  assert.ok(s.vertexShader.includes('ebcsSway(position.xz).x') && s.vertexShader.includes('ebcsAt.y') && s.fragmentShader.includes('texture2D(roughnessMap'))
  const clock = s.uniforms.uSway as { value: number }
  const was = clock.value
  plugin.update!(ctx, 0.5)
  assert.ok(clock.value > was, 'the wind blows')
  for (const view of ['outpost', 'city'] as ViewId[]) {
    const root = world.scene.children.find((o) => o.name === view)!
    const { trees, accents } = (await import('../../bases/city-details/flora-foliage/index.ts')).planFlora({ faction, seed: 1 }, world.plan.site, 'low')
    const hangs = planCloth(world.plan.layout, view, view === 'city' ? world.plan.lots : outpostLots(world.plan), view === 'city' ? [...trees, ...accents] : [])
    assert.ok(hangs.length > (view === 'city' ? 25 : 10), `${faction} ${view}: ${hangs.length} hang`)
    assert.deepEqual(blocked(root, hangs), [], `${faction} ${view}: in the stone`)
  }
  let gone = 0
  for (const thing of [material, material.map!, material.normalMap!, material.roughnessMap!, meshes[0].customDepthMaterial!, ...meshes.map((m) => m.geometry)]) {
    (thing as THREE.EventDispatcher<{ dispose: object }>).addEventListener('dispose', () => gone++)
  }
  // (the last one goes with the feature, the others with their city)
  if (i === FACTION_IDS.length - 1) leave()
  else world.dispose()
  assert.equal(gone, 7, `${faction}: everything is given back`)
  assert.equal(clothOf(world).length, 0)
  assert.ok(!Object.hasOwn(world, 'dispose'), 'the city closes its own way again')
  if (i === FACTION_IDS.length - 1) world.dispose()
}
assert.equal(CityWorld.prototype.build, build)

console.log('city-banner-cloth-sway: ok')
