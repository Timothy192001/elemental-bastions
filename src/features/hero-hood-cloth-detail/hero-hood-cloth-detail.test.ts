// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-hood-cloth-detail/hero-hood-cloth-detail.test.ts
// Where the cloth folds and sways, that the shaders still have the places it is sewn into, and that it comes off again.
// The real heroes are lab/shots.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import type { FeatureContext } from '../types.ts'
import { ATTRIBUTE, Cloth, type Robed } from './cloth.ts'
import plugin from './register.ts'
import { STITCH, SWAY, folds, hemOut, loose, looseness, stepHem } from './rules.ts'

// ---- loose from the sash down, and still under what hangs over it
assert.equal(looseness(1.3, 0.4), 0, 'sleeves and hood are firm')
assert.equal(looseness(SWAY.top, 0.4), 0)
assert.equal(looseness(0.4, 0.4), 1)
assert.equal(looseness(0.3, 0.4), 1, 'the trim under the hem goes with it')
assert.ok(looseness(0.6, 0.4) < looseness(0.5, 0.4))
const [free, held] = loose([0.2, 0.4, 0, 0, 0.4, 0.15], 0.4, [0, 0.4, 0.16])
assert.equal(free, 1)
assert.equal(held, 0, 'the cloth under a sash end does not come through it')

// ---- a sheet with one groove along it
{
  const at: number[] = [], up: number[] = [], index: number[] = []
  const n = 21
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    at.push(i * 0.01, -0.02 * Math.exp(-(((i - 10) / 2) ** 2)), j * 0.01)
    up.push(0, 1, 0)
    if (i && j) index.push((i - 1) * n + j - 1, (i - 1) * n + j, i * n + j, (i - 1) * n + j - 1, i * n + j, i * n + j - 1)
  }
  const d = folds(at, up, index)
  assert.ok(d[10 * n + 10] > 0.5, 'the groove is a valley')
  assert.ok(d[6 * n + 10] < 0, 'its lips are ridges')
  assert.ok(Math.abs(d[1 * n + 10]) < 0.05, 'the rest is flat')
}

// ---- the hem: gentle, outwards only, more at a walk, nothing with less motion
{
  const most = (speed: number, calm: boolean): number => {
    const h = { amount: 0, phase: 0 }
    let m = 0
    for (let i = 0; i < 600; i++) {
      stepHem(h, 1 / 60, speed, calm)
      for (let r = -3; r < 3.1; r += 0.2) {
        const out = hemOut(h, r)
        assert.ok(out >= 0, 'never in towards the legs')
        m = Math.max(m, out)
      }
    }
    return m
  }
  assert.equal(most(1.4, true), 0)
  assert.ok(most(0, false) < 0.003)
  assert.ok(most(1.4, false) > 0.01 && most(6, false) <= SWAY.ripple + SWAY.swing)
  const odd = { amount: 0.5, phase: 1 }
  stepHem(odd, 0.1, NaN, false)
  assert.ok(Number.isFinite(odd.amount) && Number.isFinite(odd.phase))
}
assert.ok(STITCH.rows.every((y) => y < STITCH.ribbon), 'no stitch on the straps')

// ---- on a body
const box = (name: string, part: string): { mesh: THREE.SkinnedMesh; geo: THREE.BufferGeometry } => {
  const geo = new THREE.BoxGeometry(0.4, 1, 0.3).translate(0, 0.9, 0)
  geo.userData.parts = { names: [part], of: new Uint8Array(geo.getAttribute('position').count) }
  const mat = new THREE.MeshPhysicalMaterial({ map: new THREE.Texture(), normalMap: new THREE.Texture() })
  mat.name = name
  return { mesh: new THREE.SkinnedMesh(geo, mat), geo }
}
const body = (): { parts: ReturnType<typeof box>[]; hero: Robed } => {
  const parts = [box('coat', 'Coat'), box('trim', 'CoatTrim'), box('skin', 'Skin')]
  return { parts, hero: { look: { faction: 'stone' }, state: { speed: 1.4 }, captain: { lod: { parts: () => parts } } } }
}
const mat = (p: ReturnType<typeof box>): THREE.MeshPhysicalMaterial => p.mesh.material as THREE.MeshPhysicalMaterial
interface Shader { uniforms: Record<string, { value: { x: number; y: number } }>; vertexShader: string; fragmentShader: string }
const compiled = (m: THREE.Material): Shader => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.physical
  const sh = { uniforms: {}, vertexShader, fragmentShader } as Shader
  m.onBeforeCompile(sh as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer)
  return sh
}
{
  const { parts, hero } = body()
  const [coat, trim, skin] = parts.map(mat)
  const own = { onBeforeCompile: coat.onBeforeCompile, customProgramCacheKey: coat.customProgramCacheKey }
  const marked = new Set<THREE.BufferGeometry>()
  const cloth = new Cloth(hero, marked)
  assert.equal(marked.size, 2)
  assert.ok(!skin.customProgramCacheKey().includes('hhcd') && !parts[2].geo.getAttribute(ATTRIBUTE), 'the skin is not touched')
  assert.notEqual(coat.customProgramCacheKey(), trim.customProgramCacheKey())
  for (const m of [coat, trim]) {
    const sh = compiled(m)
    for (const what of ['transformed += hhcdWay', 'objectNormal = normalize(objectNormal - ']) assert.equal(sh.vertexShader.split(what).length, 2, what)
    for (const what of ['vec2 hhcdLean = vec2(0.0);', 'tbn * vec3(hhcdLean']) assert.equal(sh.fragmentShader.split(what).length, 2, what)
  }
  cloth.update(0.1, false)
  assert.ok(compiled(coat).uniforms.uHhcd.value.y > 0, 'it sways')

  // somebody puts an older shader back (the wardrobe): it is sewn on again, once
  Object.assign(coat, own)
  cloth.update(0.1, false)
  assert.equal(compiled(coat).fragmentShader.split('vec2 hhcdLean = vec2(0.0);').length, 2)
  // somebody adds to ours: left as it is, and only switched off in the end
  const ours = coat.onBeforeCompile
  const key = coat.customProgramCacheKey()
  const theirs = (coat.onBeforeCompile = (s, r) => ours.call(coat, s, r))
  coat.customProgramCacheKey = () => `${key}|theirs`
  cloth.update(0.1, false)
  assert.equal(coat.onBeforeCompile, theirs)
  cloth.dispose()
  assert.equal(coat.onBeforeCompile, theirs)
  assert.equal(compiled(coat).uniforms.uHhcd.value.x, 0)
  assert.ok(!trim.customProgramCacheKey().includes('hhcd'))
}

// ---- the plugin: worn from the first pose, gone with the hero and with the feature
{
  const said: string[] = []
  const update = (BaseHero.prototype.update = () => void said.push('posed'))
  const dispose = (BaseHero.prototype.dispose = () => void said.push('gone'))
  const off = plugin.mount!({} as FeatureContext) as () => void
  const make = (hero: object): BaseHero => Object.assign(Object.create(BaseHero.prototype), hero) as BaseHero
  const { parts, hero } = body()
  const h = make(hero)
  h.update(1 / 60)
  assert.ok(mat(parts[0]).customProgramCacheKey().includes('hhcd'))
  h.dispose()
  assert.ok(!mat(parts[0]).customProgramCacheKey().includes('hhcd'))
  const warn = console.warn
  let warned = 0
  console.warn = () => void warned++
  const bare = make({ captain: null })
  bare.update(1 / 60)
  bare.update(1 / 60)
  console.warn = warn
  assert.equal(warned, 1, 'a body that cannot be dressed is named once')
  assert.deepEqual(said, ['posed', 'gone', 'posed', 'posed'], 'and is posed all the same')
  h.update(1 / 60)
  off()
  assert.ok(!mat(parts[0]).customProgramCacheKey().includes('hhcd') && !parts[0].geo.getAttribute(ATTRIBUTE))
  assert.equal(BaseHero.prototype.update, update)
  assert.equal(BaseHero.prototype.dispose, dispose)
}
console.log('hero-hood-cloth-detail: ok')
