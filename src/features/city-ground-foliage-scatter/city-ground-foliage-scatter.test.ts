// The scatter without a picture: the models, where things lie in every view of every faction's city, the pool, the
// shader's lines, and that nothing is left behind.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityWorld, type BaseView } from '../../bases/integration/city-details/city.ts'
import { spawn } from '../../bases/integration/city-details/construction.ts'
import { distanceToPolygon, distanceToSegment } from '../../bases/layout/index.ts'
import { buildShapes, inside } from '../../bases/walker/index.ts'
import { LOOKS, POOL } from './looks.ts'
import { findSpots, groundOf } from './places.ts'
import plugin from './register.ts'
import { Scatter, scatterMaterial } from './scatter.ts'
import { scatterModel } from './shapes.ts'

const rest = async (): Promise<void> => undefined

// ---- the models: every sort is there, low, light, facing up where it is flat, and without empty triangles
for (const f of FACTION_IDS) {
  const g = scatterModel(f)
  const p = g.getAttribute('position')
  const part = g.getAttribute('aPart')
  assert.ok(p.count / 3 < 900, `${f}: ${p.count / 3} triangles`)
  assert.ok([...p.array].every(Number.isFinite) && [...g.getAttribute('normal').array].every(Number.isFinite))
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  LOOKS[f].forEach((s, i) => {
    let top = 0
    let far = 0
    let n = 0
    for (let v = 0; v < p.count; v++) {
      if (part.getX(v) !== i) continue
      n++
      top = Math.max(top, p.getY(v))
      if (!s.along) far = Math.max(far, Math.hypot(p.getX(v), p.getZ(v)))
      if (p.getY(v) <= 0) assert.equal(part.getY(v), 0, `${s.id}: its foot stands still`)
    }
    assert.ok(n > 0, `${s.id} has a model`)
    assert.ok(top * s.size[1] < 0.6, `${s.id} is ${top} high`)
    assert.ok(far <= s.reach * 1.25, `${s.id} reaches ${far}`)
  })
  for (let v = 0; v < p.count; v += 3) {
    a.fromBufferAttribute(p, v)
    b.fromBufferAttribute(p, v + 1).sub(a)
    c.fromBufferAttribute(p, v + 2).sub(a)
    assert.ok(b.cross(c).length() > 1e-8, `${f}: triangle ${v / 3} has no area`)
  }
  g.dispose()
}

// ---- the shader: every line finds its place
{
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard
  const s = { vertexShader, fragmentShader, uniforms: {} as Record<string, THREE.IUniform> }
  const u = { gfTime: { value: 0 }, gfSway: { value: 1 }, gfEye: { value: new THREE.Vector3() } }
  scatterMaterial('stone', u).onBeforeCompile(s as never, {} as THREE.WebGLRenderer)
  assert.ok(s.vertexShader.includes('attribute vec2 aSpot;') && s.vertexShader.includes('transformed.xz += vec2(dot(gfWind'))
  assert.ok(s.fragmentShader.includes('normal = normalize(vNormal);'))
  assert.equal(s.uniforms.gfTime, u.gfTime)
}

// ---- real cities
for (const faction of FACTION_IDS) {
  const world = new CityWorld({ faction, seed: 1, quality: 'low', time: 'goldenHour' })
  assert.ok(await world.build(rest))
  const before = world.scene.children.length
  const solid = world.colliders().length
  let ended = 0
  const scatter = new Scatter(world, () => void ended++)
  const { mesh } = scatter
  assert.equal(world.scene.children.length, before + 1, 'one mesh and nothing else')
  assert.ok(mesh instanceof THREE.InstancedMesh && !mesh.castShadow)
  assert.equal(world.colliders().length, solid, 'nothing to walk into')

  const { layout } = world.plan
  for (const view of ['outpost', 'city', 'defend', 'outpost'] as BaseView[]) {
    world.switchView(view, { ...spawn })
    const { spots } = scatter
    assert.ok(spots.length > (view === 'defend' ? 60 : 500) && spots.length < 9000, `${faction} ${view}: ${spots.length} spots`)
    assert.deepEqual(spots, findSpots(groundOf(world), LOOKS[faction], 1), 'the same every time')
    LOOKS[faction].forEach((s, i) => assert.ok(spots.some((p) => p.sort === i), `${faction} ${view}: ${s.id}`))
    const ground = groundOf(world)
    assert.equal(ground.doors.length > 3, view !== 'defend')
    const shapes = buildShapes(world.colliders())
    let loose = 0
    for (const s of spots) {
      const reach = LOOKS[faction][s.sort].reach * s.size
      const where = `${faction} ${view} ${s.x.toFixed(1)},${s.z.toFixed(1)}`
      for (const p of layout.paths) assert.ok(distanceToSegment(p.start, p.end, s.x, s.z) >= p.width / 2 + reach - 0.07, `${where}: on ${p.id}`)
      for (const p of [...layout.interactions, ...layout.npcs]) assert.ok(Math.hypot(p.x - s.x, p.z - s.z) > 0.85, `${where}: before ${p.id}`)
      assert.ok(!(Math.abs(s.x) < 5 && s.z > 28 && s.z < 46), `${where}: in the gate`)
      assert.equal(world.floor.drawn(s.x, s.z + 0) > 0 && s.z > 44, false, `${where}: on a street outside`)
      assert.ok(!shapes.some((c) => inside(c, s.x, s.z) && !LOOKS[faction][s.sort].along), `${where}: inside something`)
      assert.ok(ground.doors.every((d) => distanceToPolygon(d, s.x, s.z) > 0.7), `${where}: on a doorstep`)
      // by a wall, or by the edge of a street
      const near = shapes.some((c) => s.x > c.minX - 0.6 && s.x < c.maxX + 0.6 && s.z > c.minZ - 0.6 && s.z < c.maxZ + 0.6)
      const kerb = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]].some(([x, z]) => world.floor.drawn(s.x + x * 0.8, s.z + z * 0.8) > 0)
      const street = layout.paths.some((p) => distanceToSegment(p.start, p.end, s.x, s.z) < p.width / 2 + 1.2)
      if (!near && !kerb && !street) loose++
    }
    assert.equal(loose, 0, `${faction} ${view}: out in the open`)

    // the pool: never more than it holds, full round the eye, and the same buffers all the way
    const buffer = mesh.instanceMatrix.array
    for (const [x, z] of [[0, 30], [30, 30], [-30, -30], [5, 60]]) {
      scatter.step(0.1, x, z)
      assert.ok(mesh.count <= POOL.low.most)
      assert.equal(mesh.instanceMatrix.array, buffer)
      const eye = (scatter as unknown as { uniforms: { gfEye: { value: THREE.Vector3 } } }).uniforms.gfEye.value
      const seen = spots.filter((s) => Math.hypot(s.x - x, s.z - z) < eye.z)
      const drawn = new Set(Array.from({ length: mesh.count }, (_, i) => `${buffer[i * 16 + 12]} ${buffer[i * 16 + 14]}`))
      for (const s of seen) assert.ok(drawn.has(`${Math.fround(s.x)} ${Math.fround(s.z)}`), 'whatever is near enough is drawn')
    }
  }
  console.log(`${faction}: ${scatter.spots.length} spots, ${mesh.geometry.getAttribute('position').count / 3} triangles a place`)

  // a building on a plot moves nothing far away, and stands on nothing
  const far = scatter.spots.filter((s) => s.z > 50)
  world.place(0, null, { ...spawn })
  assert.deepEqual(scatter.spots.filter((s) => s.z > 50), far)

  let freed = 0
  mesh.geometry.addEventListener('dispose', () => void freed++)
  mesh.material.addEventListener('dispose', () => void freed++)
  mesh.addEventListener('dispose', () => void freed++)
  if (faction === 'gale') scatter.dispose()
  else world.dispose()
  assert.deepEqual([ended, freed, mesh.parent], [1, 3, null])
  for (const name of ['switchView', 'place', 'update', 'dispose'] as const) assert.equal(world[name], CityWorld.prototype[name])
  world.dispose()
  assert.equal(ended, 1)
}

// ---- the plugin meets every city and lets go again
{
  const { build } = CityWorld.prototype
  const off = plugin.mount!({} as never)!
  assert.notEqual(CityWorld.prototype.build, build)
  const world = new CityWorld({ faction: 'gale', seed: 1, quality: 'low', time: 'goldenHour' })
  assert.ok(await world.build(rest))
  assert.ok(plugin.scatter)
  world.dispose()
  assert.equal(plugin.scatter, null)
  off()
  assert.equal(CityWorld.prototype.build, build)
}

console.log('city-ground-foliage-scatter: ok')
