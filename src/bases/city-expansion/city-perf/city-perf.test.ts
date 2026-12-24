// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-perf/city-perf.test.ts
import assert from 'node:assert/strict'
import {
  BoxGeometry, DataTexture, Group, InstancedMesh, Matrix4, Mesh, MeshDepthMaterial, MeshStandardMaterial, PerspectiveCamera, Quaternion, RedFormat, SphereGeometry, Texture, TorusKnotGeometry, Vector3,
} from 'three'
import { FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'
import { QUALITY_STEPS, KIND_RULES } from './config.ts'
import {
  CityFrustum, CityPerfManager, InstanceBatcher, TextureMemoryTracker, dispose, getCityPerfStats, makeCityLevels, registerCityLodGroup, startCityPerf, textureBytes, update,
  type CityLodHandle, type CityLodKind,
} from './index.ts'
import { errorAt, textureSheets, trianglesOf } from './levels.ts'
import { BudgetFit, fitShare, ownShare, pickCityLod, settleFit } from './lod.ts'
import { FrameScaler, SCALER } from './scaler.ts'

const near = (a: number, b: number, e: number, m: string): void => assert.ok(Math.abs(a - b) <= e, `${m}: ${a} against ${b}`)
const DT = 1 / 60
const phone = (): PerspectiveCamera => {
  const c = new PerspectiveCamera(55, 844 / 390, 0.1, 700)
  c.position.set(0, 4, 0)
  c.lookAt(0, 3, -50)
  return c
}
const at = (x: number, z: number, y = 0): Matrix4 => new Matrix4().makeTranslation(x, y, z)

// ---- levels by distance ----
{
  const reach = [20, 50, 90]
  assert.deepEqual([5, 19, 21, 49, 51, 89, 91].map((d) => pickCityLod(d, reach, 1, 3)), [0, 0, 1, 1, 2, 2, 3].map((l, i) => (i === 1 || i === 3 || i === 5 ? l + 1 : l)), 'finer only well inside the line')
  assert.equal(pickCityLod(19, reach, 1, 0), 0)
  assert.equal(pickCityLod(19, reach, 1, 1), 1, 'stays where it was at the line')
  assert.equal(pickCityLod(18, reach, 1, 1), 0)
  assert.equal(pickCityLod(5000, KIND_RULES.building.reach, 0.3, 2), 2, 'a house never goes')
  // Walking to and fro across the line does not flicker.
  let level = pickCityLod(18, reach, 1, 0)
  let changes = 0
  for (let i = 0; i < 200; i++) {
    const next = pickCityLod(20 + Math.sin(i) * 0.7, reach, 1, level)
    if (next !== level) changes++
    level = next
  }
  assert.ok(changes <= 1, `${changes} changes`)
}

// ---- the budget fit agrees with trying every share ----
{
  const rng = makeRng(5)
  for (let round = 0; round < 40; round++) {
    const things = Array.from({ length: 60 }, () => ({ d: rng() * 120, costs: [900 + rng() * 900, 200 + rng() * 300, rng() * 90] }))
    const reach = [20, 50, 90]
    const limit = 4000 + rng() * 60000
    const cost = (share: number): number => things.reduce((n, t) => n + (t.d < reach[0] * share ? t.costs[0] : t.d < reach[1] * share ? t.costs[1] : t.d < reach[2] * share ? t.costs[2] : 0), 0)
    const fit = new BudgetFit()
    fit.clear()
    for (const t of things) fit.add(t.d, reach, 1, t.costs)
    const best = fit.best(limit)
    const least = cost(fitShare(0))
    assert.ok(cost(fitShare(best)) <= Math.max(limit, least) + 1e-6, 'inside the limit')
    if (best < 55) assert.ok(cost(fitShare(best + 1)) > Math.max(limit, least) - 1e-6 || cost(fitShare(best + 1)) === cost(fitShare(best)), 'and no share is wasted')
  }
  assert.equal(settleFit(30, 20), 20)
  assert.equal(settleFit(30, 31), 30)
  assert.equal(settleFit(30, 34), 34)
  assert.equal(settleFit(54, 55), 55)
}

// ---- the frustum, and shadows from outside it ----
{
  const f = new CityFrustum()
  const cam = phone()
  f.update(cam)
  assert.equal(f.sees(0, 3, -30, 1, false), 2)
  assert.equal(f.sees(0, 3, 30, 1, false), 0, 'behind')
  assert.equal(f.sees(0, 4, 0.5, 1, false), 1, 'across the near plane')
  assert.equal(f.sees(0, 3, 6, 1, true), 0)
  f.setSun(new Vector3(0, 0.15, 1), 14)
  f.update(cam)
  assert.equal(f.sees(0, 3, 6, 1, true), 1, 'its shadow falls into view')
  assert.equal(f.sees(0, 3, 6, 1, false), 0)
  assert.equal(f.sees(0, 3, 40, 1, true), 0)
  assert.ok(f.zoom > 1 && f.zoom < 1.2)
}

// ---- levels made from one ----
{
  const g = new TorusKnotGeometry(1, 0.3, 500, 48)
  const m = new MeshStandardMaterial()
  const { shapes, made } = makeCityLevels([{ geometry: g, material: m }], 'building')
  const n = shapes.map((s) => trianglesOf(s![0].geometry))
  assert.ok(n[1] < n[0] * 0.75 && n[2] < n[1] * 0.75, `lighter each time: ${n}`)
  assert.equal(made.length, 2)
  assert.equal(shapes[2]![0].geometry.attributes.position, g.attributes.position, 'borrows the vertices')
  assert.equal(shapes[2]![0].material, m)
  assert.ok(errorAt(42) < 0.12, 'moves nothing one could see')
  // Two strips edge to edge with the tiled texture starting anew between them: no corner takes the other strip's place.
  const quad = (x: number, u: number): number[][] => [[x, 0, u], [x + 0.05, 0, u + 1], [x + 0.05, 1, u + 1], [x, 1, u]]
  const corners = [...quad(0, 0), ...quad(0.05, 7)]
  const sheets = textureSheets(Float32Array.from(corners.flatMap(([x, y]) => [x, y, 0])), Float32Array.from(corners.flatMap(([, y, u]) => [u, y])), [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7])
  assert.equal(new Set(sheets.slice(0, 4)).size, 1)
  assert.equal(new Set(sheets).size, 2)
  const box = makeCityLevels([{ geometry: new BoxGeometry(6, 5, 6), material: m }], 'building')
  assert.equal(box.made.length, 0, 'nothing to save on a box')
  assert.equal(box.shapes[1], box.shapes[0])
}

// ---- the batcher ----
{
  const box = new BoxGeometry(1, 1, 1)
  const mat = new MeshStandardMaterial()
  const full = [{ geometry: new SphereGeometry(1), material: mat }, { geometry: box, material: mat }]
  const matrices = new Float32Array(5 * 16)
  for (let i = 0; i < 5; i++) at(i * 10, 0).toArray(matrices, i * 16)
  const b = new InstanceBatcher({ shapes: [full, full, null], matrices, cast: [true, false, false], receive: true, name: 'b' })
  assert.equal(b.group.children.length, 2, 'levels that look alike share a mesh')
  const out = { calls: 0, shadowCalls: 0, uploaded: 0 }
  const show = (...copies: number[]): typeof out => {
    Object.assign(out, { calls: 0, shadowCalls: 0, uploaded: 0 })
    b.begin()
    for (const i of copies) b.put(i, i % 2 ? 1 : 0)
    b.end(out)
    return { ...out }
  }
  const mesh = b.group.children[0] as InstancedMesh
  const xs = (): number[] => Array.from({ length: mesh.count }, (_, i) => mesh.instanceMatrix.array[i * 16 + 12])
  assert.deepEqual(show(0, 1, 2, 3, 4), { calls: 2, shadowCalls: 2, uploaded: 5 * 64 })
  assert.equal(show(0, 1, 2, 3, 4).uploaded, 0, 'nothing sent when nothing changed')
  assert.equal(show(0, 1).uploaded, 0, 'nor when only the last ones go')
  assert.equal(show(0, 1, 2, 3, 4).uploaded, 5 * 64, 'those that come back are sent')
  show(1, 4)
  assert.deepEqual(xs(), [10, 40])
  b.setMatrixAt(4, at(-300, 0))
  assert.ok(show(1, 4).uploaded > 0)
  assert.deepEqual(xs(), [10, -300])
  b.follow()
  assert.ok(b.bound.containsPoint(new Vector3(-300, 0, 0)), 'the whole knows where its copies went')
  show()
  assert.equal(mesh.visible, false)
  assert.throws(() => b.setMatrixAt(9, at(0, 0)))
  b.dispose()
}

// ---- texture memory ----
{
  const t = new TextureMemoryTracker()
  const colour = new DataTexture(new Uint8Array(4), 1024, 1024)
  colour.generateMipmaps = true
  const rough = new DataTexture(new Uint8Array(1), 512, 512, RedFormat)
  assert.equal(textureBytes(colour), Math.round((1024 * 1024 * 4 * 4) / 3))
  assert.equal(textureBytes(rough), 512 * 512)
  assert.equal(textureBytes(new Texture()), 0, 'still loading')
  const again = colour.clone()
  const a = t.track(new MeshStandardMaterial({ map: colour, roughnessMap: rough }))
  const b = t.track(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map: again })))
  assert.deepEqual(t.total(), { bytes: textureBytes(colour) + textureBytes(rough), count: 2 }, 'a shared picture counts once')
  assert.equal(t.edgeFor(1e9), null)
  assert.equal(t.edgeFor(2_000_000), 512)
  a()
  assert.equal(t.total().count, 1)
  b()
  b()
  assert.equal(t.total().count, 0)
}

// ---- the quality scaler against phones of different speed ----
{
  /** `cost` gives a frame's time at a quality step; frames wait for the screen's next refresh. */
  const play = (s: FrameScaler, seconds: number, cost: (step: number) => number): number => {
    let changes = 0
    for (let t = 0; t < seconds;) {
      const dt = Math.max(1, Math.ceil((cost(s.step) - 1e-6) * 60)) / 60
      if (s.frame(dt)) changes++
      t += dt
    }
    return changes
  }
  const fast = new FrameScaler()
  assert.equal(play(fast, 60, () => 0.012), 0)
  assert.equal(fast.step, 0)
  const mid = new FrameScaler()
  play(mid, 12, (q) => 0.024 * QUALITY_STEPS[q].distance)
  assert.ok(mid.step >= 2 && mid.step < 5, `settles in the middle: ${mid.step}`)
  assert.ok(mid.average < SCALER.goal * 1.1, 'at 60 a second')
  assert.ok(play(mid, 180, (q) => 0.024 * QUALITY_STEPS[q].distance) <= 14, 'without see-sawing')
  play(mid, 400, () => 0.01)
  assert.equal(mid.step, 0, 'comes back when there is room')
  const saver = new FrameScaler()
  play(saver, 25, () => 1 / 30)
  assert.equal(saver.step, 0, 'a phone held at 30 keeps its picture')
  assert.equal(saver.capped, true)
  const stall = new FrameScaler()
  play(stall, 5, () => 0.01)
  for (let i = 0; i < 20; i++) stall.frame(2)
  assert.equal(stall.step, 0, 'stalls are not judged')
}

// ---- a Level 5 giant city ----
interface Town {
  city: CityPerfManager
  camera: PerspectiveCamera
  soldiers: CityLodHandle
}
/** Shapes with the triangle counts of the real kits; what they look like does not matter here. */
const shape = (triangles: number, size: number) => {
  const n = Math.max(3, Math.round(Math.sqrt(triangles / 2)))
  return [{ geometry: new SphereGeometry(size, n, n), material: new MeshStandardMaterial() }]
}
function giantCity(faction: FactionId, seed: number, budget = {}): Town {
  const camera = phone()
  const city = new CityPerfManager({ faction, seed, camera, budget, towardSun: new Vector3(0.5, 0.7, 0.4) })
  const rng = makeRng(seed)
  const strew = (n: number, half: number): Matrix4[] => Array.from({ length: n }, () =>
    new Matrix4().compose(new Vector3((rng() - 0.5) * 2 * half, 0, (rng() - 0.5) * 2 * half), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rng() * 6.28), new Vector3(1, 1, 1)))
  const add = (id: string, kind: CityLodKind, n: number, levels: [number, number, number], size: number): CityLodHandle =>
    city.registerCityLodGroup({ id, kind, shapes: [shape(levels[0], size), shape(levels[1], size), shape(levels[2], size)], placements: strew(n, 170) })
  for (let i = 0; i < 6; i++) add(`house-${i}`, 'building', 40, [9000, 2600, 500], 5)
  for (let i = 0; i < 10; i++) add(`prop-${i}`, 'prop', 90, [1600, 400, 90], 0.8)
  for (let i = 0; i < 3; i++) add(`tree-${i}`, 'foliage', 200, [2400, 600, 120], 3)
  const soldiers = add('garrison', 'soldier', 300, [5200, 1500, 320], 1)
  return { city, camera, soldiers }
}
{
  for (const faction of FACTION_IDS) {
    const { city, camera } = giantCity(faction, 11)
    let slowest = 0
    let least = 1
    for (let i = 0; i < 240; i++) {
      camera.position.set(Math.sin(i / 60) * 90, 4, Math.cos(i / 60) * 90)
      camera.rotation.set(0, i / 25, 0)
      city.update(DT)
      const s = city.getCityPerfStats()
      if (i > 60) slowest = Math.max(slowest, s.updateMs)
      least = Math.min(least, s.budgetFit)
      assert.ok(!s.overBudget, `${faction}, frame ${i}: ${s.drawCalls} calls, ${s.triangles} triangles at fit ${s.budgetFit}`)
      assert.equal(s.kinds.soldier.total, 300)
      assert.equal(s.drawn + s.culled, s.copies)
      // What the manager says it draws is what the meshes hold.
      let held = 0
      city.root.traverse((o) => { if (o instanceof InstancedMesh && o.visible) held += o.count })
      assert.equal(held, s.drawn)
    }
    assert.ok(least < 1, 'the budget had to be fought for')
    assert.ok(slowest < 12, `an update takes ${slowest} ms`)
    city.dispose()
  }
}

// ---- the same seed, the same city; soldiers and houses are never thinned ----
{
  const a = giantCity('tide', 3)
  const b = giantCity('tide', 3)
  const c = giantCity('tide', 4)
  for (const t of [a, b, c]) {
    t.city.setQuality(5)
    t.city.update(DT)
  }
  const print = (t: Town): string => JSON.stringify([t.city.getCityPerfStats().kinds, Array.from({ length: 300 }, (_, i) => t.soldiers.levelOf(i))])
  assert.equal(print(a), print(b))
  assert.notEqual(print(a), print(c))
  assert.notEqual(ownShare(1, 1), ownShare(1, 2))
  const reach = (faction: FactionId): number => {
    const t = giantCity(faction, 3, { triangles: 1e9, drawCalls: 1e6 })
    t.city.update(DT)
    const n = t.city.getCityPerfStats().triangles
    t.city.dispose()
    return n
  }
  assert.ok(reach('gale') > reach('flame'), 'clear air shows more')
  const roomy = giantCity('stone', 9, { triangles: 1e9, drawCalls: 1e6 })
  const count = (): number[] => {
    roomy.city.update(DT)
    const { kinds } = roomy.city.getCityPerfStats()
    return [kinds.soldier.drawn, kinds.building.drawn, kinds.foliage.drawn]
  }
  const best = count()
  roomy.city.setQuality(5)
  const worst = count()
  assert.equal(worst[1], best[1])
  assert.ok(worst[2] < best[2] * 0.7)
  roomy.soldiers.setVisible(false)
  assert.equal(count()[0], 0)
  assert.equal(roomy.soldiers.levelOf(0), -1)
  for (const t of [a, b, c, roomy]) t.city.dispose()
}

// ---- soldiers on the move, whole objects, kits that sort themselves ----
{
  const camera = phone()
  const city = new CityPerfManager({ faction: 'gale', seed: 1, camera, adaptive: false })
  const walker = city.registerCityLodGroup({ id: 'walker', kind: 'soldier', shapes: [shape(500, 1), shape(200, 1), shape(50, 1)], placements: [at(0, -5, 3)] })
  city.update(DT)
  assert.equal(walker.levelOf(), 0)
  walker.setPlacement(0, at(0, -30, 3))
  city.update(DT)
  assert.equal(walker.levelOf(), 1)
  walker.setPlacement(0, at(0, 60))
  city.update(DT)
  assert.equal(walker.levelOf(), -1)

  const scene = new Group()
  const [close, mid, far] = [4000, 900, 100].map((n) => new Mesh(shape(n, 10)[0].geometry, new MeshStandardMaterial()))
  for (const o of [close, mid, far]) {
    o.position.set(0, 5, -100)
    scene.add(o)
  }
  const citadel = city.registerCityLodGroup({ id: 'citadel', kind: 'building', levels: [close, mid, far] })
  const seen = (): boolean[] => {
    city.update(DT)
    return [close.visible, mid.visible, far.visible]
  }
  assert.deepEqual(seen(), [false, true, false])
  camera.position.z = -60
  assert.deepEqual(seen(), [true, false, false])
  camera.position.z = 150
  assert.deepEqual(seen(), [false, false, true])
  camera.rotation.y = Math.PI
  assert.deepEqual(seen(), [false, false, false])
  citadel.release()
  assert.deepEqual([close.visible, mid.visible, far.visible], [true, true, true], 'left as it was found')

  const kit = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
  kit.position.set(0, 3, 155)
  scene.add(kit)
  const steps: number[] = []
  const before = city.getCityPerfStats().drawCalls
  city.registerCityLodGroup({ id: 'garrison', kind: 'soldier', selfManaged: kit, onQuality: (q) => steps.push(q.distance) })
  scene.updateMatrixWorld(true)
  city.update(DT)
  assert.equal(city.getCityPerfStats().drawCalls, before + 1)
  city.setQuality(2)
  city.setQuality(2)
  assert.deepEqual(steps, [QUALITY_STEPS[2].distance])
  assert.throws(() => city.registerCityLodGroup({ id: 'garrison', kind: 'soldier', selfManaged: kit }))
  city.dispose()
  city.dispose()
  city.update(DT)
  assert.throws(() => city.registerCityLodGroup({ id: 'x', kind: 'soldier', selfManaged: kit }))
}

// ---- taking over a kit built one mesh at a time ----
{
  const g = new SphereGeometry(2, 48, 48)
  const mat = new MeshStandardMaterial({ map: new DataTexture(new Uint8Array(4), 256, 256) })
  const kit = new Group()
  kit.position.set(0, 0, -40)
  const depth = new MeshDepthMaterial()
  const lamps = Array.from({ length: 8 }, (_, i) => {
    const m = new Mesh(g, mat)
    m.position.set(i * 5 - 20, 2, 0)
    m.customDepthMaterial = depth
    kit.add(m)
    return m
  })
  const child = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
  lamps[0].add(child)
  const mirrored = new Mesh(g, mat)
  mirrored.scale.x = -1
  const tinted = new InstancedMesh(g, mat, 2)
  tinted.customDepthMaterial = depth
  tinted.setMatrixAt(0, at(0, 5))
  tinted.setMatrixAt(1, at(5, 5))
  kit.add(mirrored, tinted)
  let freed = 0
  g.addEventListener('dispose', () => freed++)
  const city = new CityPerfManager({ faction: 'stone', seed: 1, camera: phone(), shadows: false })
  const handles = city.adoptCityObject('lamps', 'prop', kit)
  assert.equal(handles.length, 2)
  assert.equal(handles[0].count, 10)
  assert.deepEqual(lamps.map((l) => l.layers.mask), lamps.map(() => 0), 'the originals step aside')
  assert.equal(child.layers.mask, 1, 'what hangs from them does not')
  assert.equal(mirrored.layers.mask, 1)
  city.update(DT)
  const s = city.getCityPerfStats()
  assert.ok(s.kinds.prop.drawn >= 8)
  assert.equal((city.root.children[0].children[0] as InstancedMesh).customDepthMaterial, depth, 'its shadow sways with it')
  assert.ok(s.drawCalls <= 5, `${s.drawCalls} calls for 12 meshes`)
  assert.equal(s.textures.bytes, 256 * 256 * 4)
  city.dispose()
  assert.deepEqual(lamps.map((l) => l.layers.mask), lamps.map(() => 1))
  assert.equal(freed, 0, 'the kit keeps its own geometry')
  assert.ok(g.attributes.position)
}

// ---- the functions a kit calls ----
{
  assert.equal(getCityPerfStats(), null)
  update(DT)
  assert.throws(() => registerCityLodGroup({ id: 'a', kind: 'prop', shapes: shape(10, 1), placements: [at(0, -5, 3)] }))
  const camera = phone()
  startCityPerf({ faction: 'flame', seed: 2, camera })
  registerCityLodGroup({ id: 'a', kind: 'prop', shapes: shape(10, 1), placements: [at(0, -5, 3)] })
  update(DT)
  assert.equal(getCityPerfStats()?.drawn, 1)
  near(getCityPerfStats()!.fps, 60, 1, 'fps')
  startCityPerf({ faction: 'gale', seed: 2, camera })
  assert.equal(getCityPerfStats()?.groups, 0, 'a new city starts empty')
  dispose()
  dispose()
  assert.equal(getCityPerfStats(), null)
}
console.log('city-perf: all tests passed')
