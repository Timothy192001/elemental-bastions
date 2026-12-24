import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createElementalShaderPack, createUniformPool, createWindRibbon } from './index.ts'

function checkSource(source: string): void {
  assert.ok(source.includes('void main()'))
  let depth = 0
  for (const ch of source) {
    if (ch === '{') depth++
    if (ch === '}') depth--
    assert.ok(depth >= 0, 'unexpected closing brace')
  }
  assert.equal(depth, 0, 'unclosed brace')
}

const pack = createElementalShaderPack()
const materials = [
  pack.flame.emberVortex, pack.flame.lavaImpact,
  pack.tide.waterCaustics, pack.tide.frostRefraction,
  pack.stone.earthShockwave, pack.stone.monolithDustRing,
  pack.gale.windRibbon, pack.gale.goldenLeafTrail,
]
assert.equal(new Set(materials).size, 8)
assert.equal(new Set(materials.map(m => m.fragmentShader)).size, 8)
for (const material of materials) {
  assert.ok(material instanceof THREE.ShaderMaterial)
  assert.equal(material.transparent, true)
  assert.equal(material.depthWrite, false)
  assert.equal(material.defines.ASTRA_HIGH, 0)
  assert.ok(material.fragmentShader.includes('#if ASTRA_HIGH'))
  checkSource(material.vertexShader)
  checkSource(material.fragmentShader)
}

const snapshots = materials.map(({ uniforms }) => ({
  uniforms, wrappers: Object.values(uniforms),
  color: uniforms.uColor.value, highlight: uniforms.uHighlight.value,
}))
for (let frame = 1; frame <= 600; frame++) {
  pack.tick(1 / 60)
  for (let i = 0; i < materials.length; i++) {
    const u = materials[i].uniforms
    const before = snapshots[i]
    assert.equal(u, before.uniforms)
    const wrappers = Object.values(u)
    for (let j = 0; j < wrappers.length; j++) assert.equal(wrappers[j], before.wrappers[j])
    assert.equal(u.uColor.value, before.color)
    assert.equal(u.uHighlight.value, before.highlight)
    assert.ok(Math.abs(u.uTime.value - frame / 60) < 1e-9)
    assert.equal(u.uIntensity.value, 1)
  }
}

const versions = materials.map(m => m.version)
pack.setQuality('high')
pack.setQuality('high')
materials.forEach((m, i) => {
  assert.equal(m.defines.ASTRA_HIGH, 1)
  assert.equal(m.version, versions[i] + 1, 'only a changed define should request recompilation')
})
pack.setQuality('low')
materials.forEach((m, i) => {
  assert.equal(m.defines.ASTRA_HIGH, 0)
  assert.equal(m.version, versions[i] + 2)
})

const impact = pack.flame.lavaImpact
const slot = pack.pool.acquire(impact, 2, 0.8)
if (!slot) throw new Error('Could not restart the impact')
assert.equal(impact.uniforms.uTime.value, 0)
pack.tick(0.5)
assert.equal(slot.age, 0.5)
assert.equal(impact.uniforms.uProgress.value, 0.25)
assert.ok(Math.abs(impact.uniforms.uIntensity.value - 0.6) < 1e-9)
assert.equal(pack.pool.acquire(impact, 1), slot)
pack.tick(1.5)
assert.equal(impact.visible, false)
assert.equal(impact.uniforms.uTime.value, 1, 'a restarted effect advances once and stops at expiry')
assert.equal(impact.uniforms.uIntensity.value, 0)
assert.equal(slot.material, null)
assert.equal(pack.pool.acquire(impact), slot)
assert.equal(impact.visible, true)

const pool = createUniformPool(1)
const color = new THREE.Color(0x123456)
const a = createWindRibbon({ color, quality: 'high' })
const b = createWindRibbon()
assert.equal(a.defines.ASTRA_HIGH, 1)
assert.ok(a.uniforms.uColor.value.equals(color))
assert.notEqual(a.uniforms.uColor.value, color)
const first = pool.acquire(a, 1)
if (!first) throw new Error('Could not acquire an empty slot')
assert.equal(pool.acquire(b), null)
pool.tick(-1)
pool.tick(NaN)
assert.equal(first.age, 0)
pool.release(first)
assert.equal(a.visible, false)
assert.equal(pool.acquire(b, 1), first)
pool.tick(1)
assert.equal(pool.acquire(a), first)
pool.dispose()
pool.dispose()
assert.equal(pool.acquire(a), null)
a.dispose()

let borrowedDisposals = 0
b.addEventListener('dispose', () => borrowedDisposals++)
assert.ok(pack.pool.acquire(b))
const counts = materials.map(() => 0)
materials.forEach((m, i) => m.addEventListener('dispose', () => counts[i]++))
pack.dispose()
pack.dispose()
pack.tick(2)
assert.equal(impact.uniforms.uTime.value, 0)
for (const count of counts) assert.equal(count, 1)
assert.equal(borrowedDisposals, 0)
b.dispose()

console.log('Astra shaders passed — 4 factions, 8 materials, 600 ticks, quality, pooling and disposal')
