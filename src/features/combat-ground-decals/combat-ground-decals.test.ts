// The plugin without a picture: its rules, the painted marks, the pool, a match as the hooks tell of it and the raid's
// lists. The real thing on the screen is lab/check.cjs.
// Run it with --experimental-transform-types: `src/game/ground-decals.ts` has a parameter property.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CANNON_SHELLS, planRamparts, RampartSpace, type Impact } from '../../bases/city-expansion/wall-defense/index.ts'
import { FACTION_IDS, toElement, type FactionId } from '../../bases/core/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { ImpactVisuals, setImpacts } from '../../game/impact-visuals.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { FeatureRegistry } from '../registry.ts'
import type { FeatureContext } from '../types.ts'
import { DecalField, type Floor } from './field.ts'
import { Painter, texel, type Texel } from './paint.ts'
import plugin from './register.ts'
import { CELL, LEAST, MARK, MarkRing, RAID, blowRadius, burstRadius, fadeAt, lifeOf, shellRadius } from './rules.ts'

const test = (name: string, run: () => void): void => {
  run()
  console.log(`ok - ${name}`)
}
const DT = 1 / 60
const FLAT: Floor = { heightAt: () => 0, clearAt: () => Infinity }
const picture = new Painter(16)
picture.finish()
const fieldIn = (scene: THREE.Object3D, tier: 'low' | 'medium' | 'high' = 'high') => new DecalField(scene, picture.data, picture.edge, tier)
const meshes = (scene: THREE.Object3D): THREE.InstancedMesh[] => {
  const out: THREE.InstancedMesh[] = []
  scene.traverse((o) => { if (o.name === 'combat-ground-decals') out.push(o as THREE.InstancedMesh) })
  return out
}

test('a mark lies there ten to fourteen seconds, and fades without a step', () => {
  for (let r = 0.1; r < 5; r += 0.1) assert.ok(lifeOf(r) >= 10 && lifeOf(r) <= 14)
  assert.equal(lifeOf(MARK.radius[0]), 10)
  assert.equal(lifeOf(MARK.radius[1]), 14)
  for (const life of [10, 12, 14]) {
    let was = 1
    for (let t = 0; t <= life; t += DT) {
      const f = fadeAt(t, life)
      assert.ok(f <= was + 1e-9 && was - f < 0.01, `${life} s at ${t}: ${was} to ${f}`)
      was = f
    }
    assert.equal(fadeAt(0, life), 1)
    assert.equal(fadeAt(life, life), 0)
    assert.ok(fadeAt(life * 0.65, life) > 0.3 && fadeAt(life * 0.65, life) < 0.7)
  }
})

test('harder blows leave wider marks, never past what the pool draws', () => {
  for (const f of [blowRadius, (v: number) => burstRadius(v, false), (v: number) => burstRadius(v, true), shellRadius]) {
    let was = 0
    for (let v = 0; v < 6; v += 0.05) {
      assert.ok(f(v) >= was && f(v) >= MARK.radius[0] && f(v) <= MARK.radius[1])
      was = f(v)
    }
  }
  assert.ok(burstRadius(1, true) < burstRadius(1, false))
})

test('the ring takes the oldest place, and lets the next ones go before they are needed', () => {
  const ring = new MarkRing(64, 24)
  let now = 0
  for (let i = 0; i < 100; i++, now += 0.25) {
    const slot = i % 24
    // (whatever is written over has been told to go, and has had the time to)
    if (i >= 24) assert.ok(!ring.alive(slot, now), `the ${i}th mark pops an old one`)
    assert.equal(ring.take(0, i, 0, 0, 1, now), slot)
    assert.ok(ring.count(now) <= 24)
  }
  ring.clear()
  assert.equal(ring.count(now), 0)
})

test('one mark for a row of blows in one place; another faction, a wider one, another floor or a later one gets its own', () => {
  const ring = new MarkRing(8)
  ring.take(0, 0, 0, 0, 1, 5)
  assert.ok(ring.covered(0, 0.3, 0, 0, 1, 5.5))
  assert.ok(!ring.covered(1, 0.3, 0, 0, 1, 5.5))
  assert.ok(!ring.covered(0, 0.3, 0, 0, 1.5, 5.5))
  assert.ok(!ring.covered(0, 0.3, 5, 0, 1, 5.5))
  assert.ok(!ring.covered(0, 0.9, 0, 0, 1, 5.5))
  assert.ok(!ring.covered(0, 0.3, 0, 0, 1, 5 + MARK.young + 0.1))
})

test('four marks are painted, each its own, clear at the edge; in slices as in one go', () => {
  const t: Texel = [0, 0, 0, 0]
  const sums = FACTION_IDS.map((f) => {
    let cover = 0
    let glow = 0
    for (let y = -0.99; y < 1; y += 0.03)
      for (let x = -0.99; x < 1; x += 0.03) {
        texel(CELL[f], x, y, t)
        for (const v of t) assert.ok(Number.isFinite(v))
        if (Math.hypot(x, y) > 0.98) assert.equal(t[0], 0)
        cover += t[0]
        glow += t[2] * t[0]
      }
    return { f, cover, glow }
  })
  for (const s of sums) assert.ok(s.cover > 200 && s.cover < 3000, `${s.f} covers ${s.cover}`)
  assert.equal(new Set(sums.map((s) => s.cover)).size, 4)
  const glow = (f: FactionId): number => sums.find((s) => s.f === f)!.glow
  assert.ok(glow('flame') > 20 && glow('tide') > 20, 'coals and glinting seams')
  assert.equal(glow('stone') + glow('gale'), 0)
  // Gale's dust is a ring: open in the middle
  assert.ok(texel(CELL.gale, 0.02, 0, t)[0] < 0.1)
  assert.ok(texel(CELL.stone, 0.02, 0, t)[0] > 0.7 && t[3] < 0.35, 'Stone strikes a bowl')
  const slices = new Painter(16)
  while (!slices.done) slices.rows(3)
  assert.deepEqual(slices.data, picture.data)
})

test('all marks are one mesh, which is not drawn when the ground is clean', () => {
  const scene = new THREE.Scene()
  const field = fieldIn(scene)
  const { mesh } = field
  assert.equal(meshes(scene).length, 1)
  assert.ok(mesh.visible && mesh.count === 0, 'seen once without marks, so the program is made')
  mesh.onAfterRender(null!, null!, null!, null!, null!, null!)
  field.step(DT)
  assert.ok(!mesh.visible)
  FACTION_IDS.forEach((f, i) => assert.ok(field.add(f, i * 6, 0, 1.2, FLAT)))
  assert.equal(scene.children.length, 1)
  assert.ok(mesh.visible)
  assert.equal(mesh.count, 4)
  assert.ok(!mesh.castShadow && !Array.isArray(mesh.material) && !mesh.material.depthWrite)
  assert.ok(!field.add('flame', 6 * FACTION_IDS.indexOf('flame'), 0.1, 1.2, FLAT), 'no second one on the first')
  for (let t = 0; t < 9.5; t += DT) field.step(DT)
  assert.equal(field.live, 4)
  for (let t = 0; t < 4.6; t += DT) field.step(DT)
  assert.equal(field.live, 0)
  assert.ok(!mesh.visible && mesh.count === 0)
  // a long storm of blows never asks for more than the quality's share
  const low = fieldIn(scene, 'low')
  for (let i = 0; i < 300; i++) {
    low.add(FACTION_IDS[i % 4], (i % 17) * 7, i * 3, 1, FLAT)
    low.step(0.05)
    assert.ok(low.live <= MARK.most.low && low.mesh.count <= MARK.most.low)
  }
  field.dispose()
  low.dispose()
})

test('a mark lies on its slope, shrinks from walls and edges, and is left out where there is no room', () => {
  const scene = new THREE.Scene()
  const field = fieldIn(scene)
  const m = new THREE.Matrix4()
  const size = (i: number): number => { field.mesh.getMatrixAt(i, m); return new THREE.Vector3().setFromMatrixScale(m).x }
  assert.ok(field.add('stone', 0, 0, 2, { heightAt: (x) => x * 0.2, clearAt: () => Infinity }))
  field.mesh.getMatrixAt(0, m)
  const up = new THREE.Vector3(0, 1, 0).transformDirection(m)
  assert.ok(Math.abs(up.x + 0.2 * up.y) < 1e-3 && up.y > 0.9)
  assert.ok(Math.abs(size(0) - 2) < 1e-4)
  assert.ok(field.add('stone', 20, 0, 2, { heightAt: () => 0, clearAt: () => 1 }))
  assert.ok(size(1) <= 1 + 1e-4)
  assert.ok(!field.add('stone', 40, 0, 2, { heightAt: () => 0, clearAt: () => 0.1 }))
  // on a wall walk 2 m wide, 5 m up
  assert.ok(field.add('stone', 60, 0, 2, { heightAt: (_x, z) => (Math.abs(z) < 1 ? 5 : 0), clearAt: () => Infinity }))
  assert.ok(size(2) < 1.05)
  field.dispose()
})

test('the shader is patched where three.js still has what is replaced', () => {
  const field = fieldIn(new THREE.Scene())
  const s = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }
  field.mesh.material.onBeforeCompile(s as never, null!)
  for (const k of ['uAtlas', 'uNow', 'uWay']) assert.ok(k in s.uniforms)
  assert.ok(s.vertexShader.includes('aMark.y') && s.vertexShader.includes('vAlong = '))
  for (const k of ['vec4 mark =', 'roughnessFactor = vHow.z', 'normal = normalize(normal -', 'vGlow * mark.b']) assert.ok(s.fragmentShader.includes(k), k)
  field.dispose()
})

function countDisposals(mesh: THREE.InstancedMesh): () => number[] {
  const n = [0, 0, 0]
  const parts = [mesh, mesh.geometry, mesh.material as THREE.Material]
  parts.forEach((p, i) => (p as THREE.EventDispatcher<{ dispose: object }>).addEventListener('dispose', () => n[i]++))
  return () => n
}

const renderer = { getRenderTarget: () => null, setRenderTarget: () => undefined, compile: () => undefined } as unknown as THREE.WebGLRenderer

function fakeGame(mine: FactionId, theirs: FactionId) {
  const scene = new THREE.Scene()
  const info = { active: true, player: { id: 1, x: 0, z: 0, hp: 200, alive: true }, foe: { id: 2, x: 0, z: 12, hp: 200, maxHp: 200, alive: true } }
  const g = { mode: 'menu', phase: 'menu', paused: false, raid: null as unknown }
  const hooks: Record<string, () => unknown> = {
    duelInfo: () => structuredClone(info), fighterSpots: () => [{ id: 1, f: toElement(mine) }, { id: 2, f: toElement(theirs) }],
    perfInfo: () => ({ tier: 'medium' }), cityRaid: () => g.raid, cityInfo: () => ({ faction: mine, quality: 'low' }),
  }
  const ctx = {
    scene, camera: new THREE.PerspectiveCamera(), renderer, hud: null, element: toElement(mine),
    get mode() { return g.mode }, get phase() { return g.phase }, get paused() { return g.paused },
    player: () => ({ ...info.player, y: 0, yaw: 0, maxHp: 200 }), hook: (name: string) => hooks[name](),
  } as unknown as FeatureContext
  const reg = new FeatureRegistry({ './combat-ground-decals/register.ts': { default: plugin } })
  reg.mount(ctx)
  const run = (s: number): void => { for (let t = 0; t < s; t += DT) reg.update(DT) }
  return { scene, info, g, reg, run }
}

test('a duel: the striker\'s mark under whoever is struck, a burst\'s where it bursts; all of it gone with the mode', () => {
  const visuals = new ImpactVisuals(new THREE.Scene())
  setImpacts(visuals)
  const { scene, info, g, reg, run } = fakeGame('flame', 'tide')
  run(0.1)
  assert.equal(meshes(scene).length, 0)
  g.mode = 'duel'
  g.phase = 'intro'
  run(0.2)
  const [mesh] = meshes(scene)
  const gone = countDisposals(mesh)
  g.phase = 'play'
  info.foe.hp -= 30
  run(0.2)
  assert.equal(plugin.field!.made.flame, 1)
  info.player.hp -= 30
  run(0.2)
  assert.equal(plugin.field!.made.tide, 1)
  info.foe.hp -= 200 * LEAST * 0.5
  run(0.2)
  assert.equal(plugin.field!.live, 2, 'a burn marks nothing')
  const made = visuals.made
  visuals.blast('earth', 20, surfaceAt(20, 0) + 0.5, 0, 1)
  assert.equal(visuals.made, made + 1, 'the game\'s own burst still comes')
  visuals.blast('earth', -20, surfaceAt(-20, 0) + 6, 0, 1)
  assert.equal(plugin.field!.made.stone, 1, 'one high in the air marks nothing')
  // paused: nothing grows older
  g.paused = true
  run(20)
  assert.equal(plugin.field!.live, 3)
  g.paused = false
  assert.equal(meshes(scene).length, 1)
  g.mode = 'menu'
  g.phase = 'menu'
  run(0.05)
  assert.equal(meshes(scene).length, 0)
  assert.deepEqual(gone(), [1, 1, 1])
  assert.equal(plugin.field, null)
  assert.ok(!Object.prototype.hasOwnProperty.call(visuals, 'blast'), 'and the bursts are the game\'s alone again')
  // a rematch in the same mode begins on clean ground
  g.mode = 'duel'
  g.phase = 'play'
  run(0.1)
  info.foe.hp = 100
  run(0.2)
  g.phase = 'ended'
  run(0.05)
  assert.equal(meshes(scene).length, 0)
  info.foe.hp = 200
  g.phase = 'play'
  run(0.2)
  assert.equal(plugin.field!.live, 0)
  reg.dispose()
  assert.equal(meshes(scene).length, 0)
  setImpacts(null)
})

test('City Defense: shells, fire pots at the wall and hard blows; not arrows, scratches or what strikes masonry', () => {
  for (const f of FACTION_IDS) {
    const { g, reg, run } = fakeGame(f, 'stone')
    const city = new THREE.Scene()
    const group = new THREE.Group()
    city.add(group)
    const shots = { impacts: [] as Impact[] }
    const raiders = [{ id: 7, x: -8, y: 0, z: 70, hp: 180 }]
    const pots: object[] = []
    const layout = starterBaseLayout(f, 1)
    const space = new RampartSpace(planRamparts(layout))
    g.mode = 'city'
    run(0.1)
    assert.equal(plugin.field, null, 'a walk has none')
    g.raid = { group, walls: { shots, space }, raid: { raiders, pots } }
    run(0.1)
    const [mesh] = meshes(city)
    const gone = countDisposals(mesh)
    const field = plugin.field!
    const all = (): number => FACTION_IDS.reduce((n, k) => n + field.made[k], 0)
    const spec = CANNON_SHELLS[f]
    const hit = (x: number, y: number, look = spec.look): Impact => ({ x, y, z: 62, hits: 1, spec: { ...spec, look } })
    shots.impacts.push(hit(4, 0.2), hit(14, 0, 'arrow'), hit(-14, 0, 'shard'), hit(24, 5))
    run(0.3)
    assert.equal(field.made[f], 1)
    assert.equal(all(), 1)
    shots.impacts.length = 0
    raiders[0].hp -= RAID.heavy - 1
    run(0.05)
    assert.equal(all(), 1)
    raiders[0].hp -= RAID.heavy
    run(0.05)
    assert.equal(field.made[f], 2)
    const before = field.made.flame
    const pot = { x: 0, z: 61, toX: 18, toY: 4.5, toZ: layout.walls.outer.maxZ, t: 0.4, at: 'front-3' }
    pots.push(pot)
    run(0.1)
    assert.equal(field.made.flame, before)
    pot.t = 1.71
    pots.length = 0
    run(0.05)
    assert.equal(field.made.flame, before + 1)
    assert.equal(meshes(city).length, 1)
    // down from the walls again, the city still open
    g.raid = null
    run(0.05)
    assert.equal(meshes(city).length, 0)
    assert.deepEqual(gone(), [1, 1, 1])
    reg.dispose()
  }
})

test('a field is disposed of once, and does nothing after', () => {
  const field = fieldIn(new THREE.Scene())
  const gone = countDisposals(field.mesh)
  field.dispose()
  field.dispose()
  field.step(DT)
  assert.ok(!field.add('gale', 0, 0, 1, FLAT))
  assert.deepEqual(gone(), [1, 1, 1])
  assert.equal(field.live, 0)
})

console.log('combat ground decals passed')
