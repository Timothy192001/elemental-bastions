// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/ov85-faction-gate-arches/ov85-faction-gate-arches.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { arenaPools, arenaProps, propCircles } from '../../game/arena-set.ts'
import { DUEL } from '../../game/duel.ts'
import { MAP_DEFS } from '../../game/map-defs.ts'
import { currentMap, useMap } from '../../game/maps.ts'
import { ruinAt } from '../../game/ruins.ts'
import type { FeatureContext } from '../types.ts'
import { carveGate, stroke } from './carve.ts'
import { ARENAS, BUDGET, GATE, LANDMARK, footprints, gateSites } from './plan.ts'
import plugin from './register.ts'
import { gateMaterial } from './stone.ts'

const { heapUsed, gc } = {
  heapUsed: () => (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process.memoryUsage().heapUsed,
  gc: (globalThis as unknown as { gc?: () => void }).gc,
}

// a page just big enough for the ground to paint its textures on
const made: string[] = []
Object.assign(globalThis, {
  document: { createElement: (tag: string) => { made.push(tag); return { width: 0, height: 0, getContext: () => ({
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => undefined, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  }) } }, createElementNS: () => ({ addEventListener: () => undefined, removeEventListener: () => undefined }) }, // (a picture that never comes)
})

// ---- where they stand ----

for (const def of MAP_DEFS) {
  useMap(def.id)
  const sites = gateSites(def)
  const arena = ARENAS[def.id]
  if (!arena) {
    assert.equal(sites.length, 0, `${def.id} has no gates`)
    continue
  }
  assert.deepEqual(new Set(sites.map((s) => s.faction)), new Set(FACTION_IDS), `${def.id}: one for each faction`)
  assert.deepEqual(gateSites(def), sites, `${def.id}: the same every time`)
  const things = [...arenaProps(def).flatMap(propCircles), ...arenaPools(def)]
  const feet = sites.map((s) => footprints(arena, s.a, s.out))
  feet.forEach((mine, i) => {
    for (const f of mine) {
      const name = `${def.id} ${sites[i].faction}`
      assert.ok(Math.hypot(f.x, f.z) - f.r > arena.clear - 0.5, `${name}: out of the way of the fight and its camera`)
      assert.ok(Math.hypot(f.x, f.z) + f.r < def.fieldLimit + 4, `${name}: on the field`)
      if (arena.seek) for (const t of things) assert.ok(Math.hypot(f.x - t.x, f.z - t.z) > f.r + t.r + 0.5, `${name}: stands on nothing else`)
      if (arena.seek) assert.equal(ruinAt(f.x, f.z, f.r), null, `${name}: in no ruin`)
      feet.forEach((other, j) => { if (j > i) for (const o of other) assert.ok(Math.hypot(f.x - o.x, f.z - o.z) > f.r + o.r + 2, `${name}: apart from the next`) })
    }
  })
}
// (the camera follows some seven metres behind a fighter at the ring's edge)
for (const id of ['ruined-plain', 'drowned-field']) assert.ok(ARENAS[id].clear >= DUEL.ring + 8)

// ---- the carving ----

const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3())
const sizes: string[] = []
for (const lite of [false, true]) {
  let all = 0
  for (const faction of FACTION_IDS) {
    const name = `${faction}${lite ? ' lite' : ''}`
    const { x, z } = ARENAS['ruined-plain']
    const g = carveGate(faction, x, z, lite)
    const { position, normal, color } = g.attributes
    all += position.count / 3
    const finishes = new Set<number>()
    let top = 0
    for (let i = 0; i < position.count; i += 3) {
      a.fromBufferAttribute(position, i)
      b.fromBufferAttribute(position, i + 1)
      c.fromBufferAttribute(position, i + 2)
      for (const p of [a, b, c]) {
        assert.ok(Number.isFinite(p.x + p.y + p.z), `${name}: a corner is no number`)
        top = Math.max(top, p.y)
        assert.ok(p.y >= -GATE.under - 1e-3, `${name}: deeper than its foot`)
        // nothing hangs or stands in the way through
        assert.ok(p.y < 0.05 || p.y > GATE.spring || Math.abs(p.x) > GATE.half - 0.3, `${name}: in the way at ${p.x.toFixed(2)}, ${p.y.toFixed(2)}`)
        if (Math.abs(p.x) > x - 2.2 && p.z > z - 2) assert.ok(p.y <= LANDMARK.top, `${name}: a landmark ${p.y.toFixed(1)} m high`)
      }
      finishes.add(color.getW(i))
      n.fromBufferAttribute(normal, i)
      assert.ok(Math.abs(n.length() - 1) < 0.03, `${name}: normal ${n.length()}`)
      const face = b.sub(a).cross(c.sub(a))
      assert.ok(face.length() > 1e-7, `${name}: a triangle without area`)
      assert.ok(face.normalize().dot(n) > 0, `${name}: a triangle faces the other way`)
    }
    assert.ok(top > GATE.top - 1.5 && top <= GATE.top, `${name}: ${top.toFixed(1)} m high`)
    assert.equal(finishes.size, 3, `${name}: stone, enamel and bronze`)
    g.dispose()
  }
  sizes.push(String(all))
  assert.ok(all <= BUDGET.triangles[lite ? 'lite' : 'full'], `${all} triangles${lite ? ' lite' : ''}`)
}
assert.equal(stroke([[0, 0], [0, 1]], [0.5, 0], 4).length, 9, 'a stroke ends in one point')

// ---- the material: its edits to three's own shader take ----

{
  const material = gateMaterial()
  const shader = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }
  material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer)
  for (const word of ['vGateAt = ', 'vGateN = ']) assert.ok(shader.vertexShader.includes(word), word)
  for (const word of ['gateBronze = ', 'roughnessFactor = mix(', 'metalnessFactor *= ', 'indirectDiffuse *= ', 'indirectSpecular *= ']) assert.ok(shader.fragmentShader.includes(word), word)
  assert.ok(shader.uniforms.tRock && shader.uniforms.tPatch, 'the ground\'s own textures')
  assert.notEqual(material.customProgramCacheKey(), new THREE.MeshStandardMaterial().customProgramCacheKey(), 'a program of its own')
  material.dispose()
}

// ---- the plugin ----

const scene = new THREE.Scene()
const sun = new THREE.DirectionalLight()
scene.add(sun)
const game = { mode: 'menu', phase: 'menu', tier: 'medium', asked: 0 }
const ctx = {
  scene,
  get phase() { return game.phase },
  get mode() { return game.mode },
  hook(name: string) {
    assert.equal(name, 'perfInfo', 'the only hook it needs')
    game.asked++
    return { tier: game.tier }
  },
} as unknown as FeatureContext
const go = (mode: string, phase: string, map?: string): void => {
  if (map) useMap(map)
  const other = mode !== game.mode
  Object.assign(game, { mode, phase })
  if (other) plugin.onModeChange!(ctx, mode)
  plugin.update!(ctx, 1 / 60)
}
const meshes = (): THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] => (scene.getObjectByName('arena-faction-gates')?.children ?? []) as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]

const off = plugin.mount!(ctx) as () => void
go('menu', 'menu')
go('stand', 'play', 'ruined-plain')
assert.deepEqual(scene.children, [sun], 'nothing in the menu, nor in Last Stand on the same map')

go('duel', 'intro', 'ruined-plain')
assert.equal(meshes().length, BUDGET.calls, 'a mesh a gate')
assert.equal(new Set(meshes().map((m) => m.material)).size, 1, 'one material')
let lights = 0
scene.traverse((o) => { if ((o as THREE.Light).isLight) lights++ })
assert.equal(lights, 1, 'no light of ours')
for (const [i, site] of gateSites(currentMap()).entries()) {
  const m = meshes()[i]
  assert.ok(m.frustumCulled && !m.matrixAutoUpdate, 'left out of the picture behind the camera, and never moved')
  // its front, local +z, looks at the middle
  a.set(0, 0, 1).applyMatrix4(m.matrixWorld).sub(m.position).normalize()
  assert.ok(a.x * site.x + a.z * site.z < -0.99 * site.out, `${site.faction} faces the court`)
}

// a frame: the same gates, no question asked, next to nothing for the garbage collector
const was = meshes()[0]
const asked = game.asked
go('duel', 'play')
let bytes = 0
if (gc) {
  const measure = (): number => {
    gc()
    const from = heapUsed()
    for (let i = 0; i < 2000; i++) plugin.update!(ctx, 1 / 60)
    return (heapUsed() - from) / 2000
  }
  measure()
  bytes = Math.max(0, Math.min(measure(), measure(), measure()))
  assert.ok(bytes < 6000, `${bytes} bytes a frame`)
  assert.ok(bytes < 64, `standing still costs nothing, yet ${bytes} bytes a frame`)
}
assert.equal(meshes()[0], was)
assert.equal(game.asked, asked, 'the hooks are left alone')

/** Counts what is freed as `leave` is called. */
const freed = (leave: () => void): number => {
  let count = 0
  const seen = new Set<object>()
  for (const m of meshes()) for (const thing of [m.geometry, m.material]) if (!seen.has(thing)) {
    seen.add(thing)
    ;(thing as THREE.BufferGeometry).addEventListener('dispose', () => count++)
  }
  leave()
  return count
}
// another arena straight after, on the weakest tier
game.tier = 'low'
assert.equal(freed(() => go('trial', 'intro', 'drowned-field')), 5, 'four gates and their material')
assert.equal(plugin.gates?.map, 'drowned-field')
assert.ok(plugin.gates!.triangles <= BUDGET.triangles.lite)
assert.equal(scene.children.length, 2, 'one arena\'s at a time')
assert.equal(freed(() => go('menu', 'menu')), 5)
assert.deepEqual(scene.children, [sun], 'gone with the match')
go('trial2', 'intro', 'tide-meadow')
assert.equal(meshes().length, 4)
assert.equal(freed(off), 5)
assert.deepEqual(scene.children, [sun], 'gone with the plugin')
go('duel', 'play', 'ruined-plain')
assert.deepEqual(scene.children, [sun], 'and it stays away')

assert.ok(made.every((tag) => tag === 'canvas'), 'no button, nothing on the page')

console.log(`ov85 faction gate arches: ok, ${sizes.join(' / ')} triangles${gc ? ` (${Math.round(bytes)} bytes a frame)` : ''}`)
