import assert from 'node:assert/strict'
import * as THREE from 'three'
import { STONEWORK, Surfaces, wovenRobe } from './surfaces.ts'
import { disposePortraitMaps, drape, portraitMap } from './portrait.ts'

const pool = new Surfaces()
const tiles = new Set<THREE.DataTexture>()
let freed = 0
function check(set: ReturnType<Surfaces['get']>) {
  const { map, normalMap, roughnessMap } = set
  for (const t of Object.values(set)) {
    assert.ok(!tiles.has(t))
    tiles.add(t)
    t.addEventListener('dispose', () => freed++)
    assert.equal(t.image.width, 256)
    assert.equal(t.image.height, 256)
    assert.equal(t.wrapS, THREE.RepeatWrapping)
    assert.equal(t.wrapT, THREE.RepeatWrapping)
    assert.equal(t.colorSpace, t === map ? THREE.SRGBColorSpace : THREE.NoColorSpace)
  }
  const n = normalMap.image.data, r = roughnessMap.image.data, c = map.image.data
  let lo = 255, hi = 0, light = 0, dark = 255
  for (let i = 0; i < n.length; i += 4) {
    const length = Math.hypot(n[i] - 128, n[i + 1] - 128, n[i + 2] - 128)
    assert.ok(length > 126 && length < 128 && n[i + 2] > 128)
    assert.equal(n[i + 3], r[i + 1])
    lo = Math.min(lo, r[i + 1])
    hi = Math.max(hi, r[i + 1])
    light = Math.max(light, c[i])
    dark = Math.min(dark, c[i])
  }
  assert.ok(lo >= 45 && hi <= 250 && hi - lo > 12)
  assert.ok(light - dark > 10)
}
const factions = ['flame', 'tide', 'stone', 'gale'] as const
assert.equal(new Set(factions.flatMap(f => STONEWORK[f])).size, 8)
for (const f of factions) for (const slot of [0, 1] as const) {
  const set = pool.get(f, slot)
  assert.equal(set, pool.get(f, slot))
  check(set)
}
check(pool.weave())
assert.equal(pool.weave(), pool.weave())
const robe = new THREE.MeshPhysicalMaterial({ map: new THREE.Texture(), sheen: 0.8 })
const original = robe.onBeforeCompile
const undo = wovenRobe(robe, pool.weave(), 'tide')
const sh = { uniforms: {}, fragmentShader: THREE.ShaderLib.physical.fragmentShader }
robe.onBeforeCompile(sh as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
assert.ok(sh.fragmentShader.includes('texture2D(ebavThreads') && sh.fragmentShader.includes('threads.a'))
undo()
assert.equal(robe.onBeforeCompile, original)
assert.equal(robe.envMapIntensity, 1)
const first = pool.get('stone', 1)
pool.dispose()
pool.dispose()
assert.equal(freed, 27)
const next = pool.get('stone', 1)
assert.notEqual(first, next)
assert.deepEqual(first.map.image.data, next.map.image.data)
pool.dispose()

const left = new Float32Array(4), right = new Float32Array(4)
for (const y of [-90, -35, 0, 35, 70]) {
  drape(left, 'earth', -110, y, 64)
  drape(right, 'earth', 110, y, 64)
  assert.equal(-left[0], right[0])
  assert.ok(right[0] > 90 && right[3] > 0.6 && right[3] <= 1)
  assert.deepEqual(left.slice(1), right.slice(1))
}
const pore = portraitMap('pores', () => {})
assert.equal(pore, portraitMap('pores', () => { throw Error('repainted') }))
pore.addEventListener('dispose', () => freed++)
disposePortraitMaps()
assert.equal(freed, 28)
console.log('Eight PBR surfaces, woven cloth and portrait resources passed')
