import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { createCityGroundLayout } from '../../city-details/ground-cobbles-paths/index.ts'
import {
  FACTION_LIQUIDS, LIQUIDS, LIQUID_IDS, LiquidMaterials, createAnimatedCanalPlane, createCityLiquids, dressCityCanals, factionLiquids, surfaceArrays, type SurfaceShape,
} from './index.ts'
import { CLOCK, KNOBS, layerShift } from './liquids.ts'
import { NOISE_SIZE, liquidNoiseBytes } from './liquidNoise.ts'
import { knobUniform } from './liquidShaders.ts'

// every look is whole, and every faction has its own
for (const id of LIQUID_IDS) {
  const l = LIQUIDS[id]
  assert.equal(l.id, id)
  assert.deepEqual(Object.keys(l.knobs).sort(), [...KNOBS[l.family]].sort(), `${id}: the numbers its shader reads`)
}
for (const f of FACTION_IDS) {
  assert.ok(factionLiquids(f).length >= 2, `${f} has liquids`)
  for (const id of Object.values(FACTION_LIQUIDS[f])) assert.equal(LIQUIDS[id].faction, f)
}

// drift stays exact and in 0..1 after a day; the shader's own clock closes its sines
const [a0] = layerShift(LIQUIDS.coast, 0, 86400)
assert.ok(a0 >= 0 && a0 < 1)
for (const w of [0.71, 0.53, 0.6, 0.43, 0.9, 3]) assert.ok(Math.abs(Math.sin(w * CLOCK)) < 1e-9 && Math.cos(w * CLOCK) > 0.999)

// the noise: the same every time, uses its range, tiles without a seam
const n = liquidNoiseBytes()
assert.deepEqual(n, liquidNoiseBytes())
for (let c = 0; c < 4; c++) {
  let [lo, hi, seam, inside] = [255, 0, 0, 0]
  for (let y = 0; y < NOISE_SIZE; y++) {
    const at = (x: number): number => n[(y * NOISE_SIZE + x) * 4 + c]
    for (let x = 0; x < NOISE_SIZE; x++) {
      lo = Math.min(lo, at(x))
      hi = Math.max(hi, at(x))
    }
    seam += Math.abs(at(0) - at(NOISE_SIZE - 1))
    inside += Math.abs(at(64) - at(63))
  }
  assert.ok(hi - lo > 100, `channel ${c} uses its range: ${lo}..${hi}`)
  assert.ok(seam < inside * 2 + NOISE_SIZE * 4, `channel ${c} tiles: ${seam} against ${inside}`)
}

// shapes: no hole in the numbers, every triangle looks up (a fall's: up or out)
const shapes: SurfaceShape[] = [
  { shape: 'channel', width: 2, length: 20 }, { shape: 'channel', width: 0.5, length: 0.6, banks: 'all' }, { shape: 'pool', radius: 3 },
  { shape: 'pool', radius: 4, ragged: 1, seed: 9 }, { shape: 'fall', width: 2, drop: 1 }, { shape: 'sea', inner: 10, outer: 200, layers: 2 }, { shape: 'sea', inner: 0, outer: 20 },
]
for (const s of shapes) {
  for (const heaves of [false, true]) {
    const m = surfaceArrays(s, heaves)
    const count = m.position.length / 3
    assert.equal(m.flow.length, count * 4)
    assert.ok([...m.position, ...m.flow, ...m.normal].every(Number.isFinite), s.shape)
    for (let i = 0; i < count; i++) assert.ok(m.flow[i * 4 + 2] >= 0 && m.flow[i * 4 + 2] <= 1.0001 && m.flow[i * 4 + 3] <= 1, `${s.shape}: bank and fall`)
    const p = (i: number): THREE.Vector3 => new THREE.Vector3(...m.position.slice(i * 3, i * 3 + 3))
    for (let i = 0; i < m.index.length; i += 3) {
      const [a, b, c] = [p(m.index[i]), p(m.index[i + 1]), p(m.index[i + 2])]
      const out = b.sub(a).cross(c.sub(a))
      assert.ok(out.y + out.z * (s.shape === 'fall' ? 1 : 0) >= -1e-9, `${s.shape}: triangle ${i / 3} looks up`)
    }
  }
}
assert.throws(() => surfaceArrays({ shape: 'pool', radius: 0 }))
assert.throws(() => surfaceArrays({ shape: 'sea', inner: 9, outer: 3 }))

// materials: one a liquid, one program a family, and three's shader still has every place they hang on
const mats = new LiquidMaterials('low')
const keys = new Set<string>()
for (const id of LIQUID_IDS) mats.get(id)
mats.update(1234.5)
for (const id of LIQUID_IDS) {
  const m = mats.get(id)
  assert.equal(m, mats.get(id))
  keys.add(m.customProgramCacheKey())
  const s = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }
  m.onBeforeCompile(s as never, null as never)
  for (const k of KNOBS[LIQUIDS[id].family]) assert.ok(s.uniforms[knobUniform(k)] && s.fragmentShader.includes(`uniform float ${knobUniform(k)};`), `${id}: ${k}`)
  // the step a frame takes is `layerShift`, written out
  const [a, b] = [s.uniforms.uLqShiftA.value, s.uniforms.uLqShiftB.value] as THREE.Vector4[]
  const drifted = ([0, 1, 2, 3] as const).flatMap((i) => layerShift(LIQUIDS[id], i, 1234.5))
  ;[a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w].forEach((v, i) => assert.ok(Math.abs(v - drifted[i]) < 1e-9, `${id}: layer ${i >> 1}`))
}
assert.equal(keys.size, 4)
mats.dispose()

// many surfaces, one draw call a liquid
const many = createCityLiquids([
  ...Array.from({ length: 12 }, (_, i) => ({ liquid: 'canal' as const, shape: 'channel' as const, width: 2, length: 10, x: i * 4, yaw: i })),
  { liquid: 'basin', shape: 'pool', radius: 2 },
])
assert.equal(many.group.children.length, 2)
many.update(0.016)
many.dispose()
many.dispose()
const turned = createAnimatedCanalPlane('stone', { width: 2, length: 10, yaw: Math.PI / 2, x: 5 })
const box = new THREE.Box3().setFromObject(turned.group)
assert.ok(Math.abs(box.min.x) < 1e-6 && Math.abs(box.max.x - 10) < 1e-6 && Math.abs(box.max.z - 1) < 1e-6, 'yaw turns the flow to +x')
turned.dispose()

// a city's own channels take the new surface and get their old one back
for (const f of FACTION_IDS) {
  const ground = createCityGroundLayout(f, 3, { quality: 'low' })
  const worn = (): unknown[] => ground.group.children.map((c) => (c as THREE.Mesh).material)
  const before = worn()
  const wet = dressCityCanals(ground.group, f, { quality: 'low' })
  assert.equal(wet.count, 1, `${f}: its channels are one mesh`)
  assert.equal(worn().filter((m, i) => m !== before[i]).length, 1)
  wet.update(0.016)
  wet.dispose()
  assert.deepEqual(worn().map((m, i) => m === before[i]), before.map(() => true))
  ground.dispose()
}
console.log('city liquids: ok')
