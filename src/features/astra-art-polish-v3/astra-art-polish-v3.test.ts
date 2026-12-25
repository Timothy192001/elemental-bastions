// node --experimental-strip-types src/features/astra-art-polish-v3/astra-art-polish-v3.test.ts
import assert from 'node:assert/strict'
import * as T from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeatureContext } from '../types.ts'
import plugin, { Polish } from './register.ts'
import { tile } from './tiles.ts'

function compile(m: T.Material) {
  const sh = { ...(m instanceof T.MeshBasicMaterial ? T.ShaderLib.basic : T.ShaderLib.physical),
    uniforms: {} } as T.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(sh, null as never)
  return sh
}

assert.equal(plugin.id, 'astra-art-polish-v3')
assert.ok(plugin.label && plugin.mount && plugin.onModeChange)
for (const kind of ['earth','block','grain','timber','weave','hide'] as const) {
  const a = tile(kind), b = tile(kind)
  assert.deepEqual(a.image.data,b.image.data)
  assert.equal(a.wrapS,T.RepeatWrapping)
  assert.equal(a.wrapT,T.RepeatWrapping)
  assert.ok(a.generateMipmaps)
  for (let c = 0; c < 4; c++) {
    const data = a.image.data!
    let lo = 255, hi = 0
    for (let i = c; i < data.length; i += 4) {
      lo = Math.min(lo,data[i])
      hi = Math.max(hi,data[i])
    }
    assert.ok(hi-lo > 15, kind + ' channel ' + c)
  }
  a.dispose()
  b.dispose()
}

const scene = new T.Scene()
const geometry = new T.BoxGeometry()
const map = new T.Texture()
const coat = new T.MeshStandardMaterial({ name: 'coat', map })
const skin = new T.MeshPhysicalMaterial({ name: 'skin', map })
skin.userData.heroSkin = true
const eyes = new T.MeshPhysicalMaterial({ name: 'eyes', map })
eyes.userData.heroEyes = true
const foreign = new T.MeshStandardMaterial({ name: 'skin' })
const prior = coat.onBeforeCompile = sh => { sh.uniforms.custom = { value: 8 } }
const priorKey = coat.customProgramCacheKey = () => 'dyed'
const untouched = foreign.onBeforeCompile
const hero = new T.Group()
hero.name = 'base-hero-gale'
hero.add(new T.SkinnedMesh(geometry,[coat,skin,eyes]),new T.SkinnedMesh(geometry,coat),new T.Mesh(geometry,foreign))
scene.add(hero)
const yard = new T.Mesh(new T.PlaneGeometry(),new T.MeshStandardMaterial())
yard.geometry.setAttribute('aPaved',new T.Float32BufferAttribute([1,0,1,0],1))
scene.add(yard)
let borrowed = 0
for (const o of [geometry,map,coat,skin,eyes,foreign,yard.geometry,yard.material])
  o.addEventListener('dispose',() => borrowed++)
const originalRender = scene.onBeforeRender
const city = new Polish(scene,true)
const key = coat.customProgramCacheKey()
const version = coat.version
city.refresh(true)
assert.equal(coat.customProgramCacheKey(),key)
assert.equal(coat.version,version)
assert.equal(foreign.onBeforeCompile,untouched)
assert.ok(key.startsWith('dyed|'))
const fabric = compile(coat)
assert.equal(fabric.uniforms.custom.value,8)
assert.equal(fabric.fragmentShader.split('uniform sampler2D uPolishMap').length,2)
assert.ok(compile(skin).fragmentShader.includes('vec2 hollow'))
assert.ok(compile(eyes).fragmentShader.includes('float spot'))
assert.ok(compile(yard.material).fragmentShader.includes('float track'))
assert.equal(scene.children.length,3)
const contact = scene.getObjectByName('courtyard-contact') as T.InstancedMesh<T.PlaneGeometry,T.MeshBasicMaterial>
assert.ok(contact.isInstancedMesh && !contact.castShadow && !contact.material.depthWrite)
assert.ok(compile(contact.material).fragmentShader.includes('fall*fall'))
const draw = () => {
  scene.updateMatrixWorld(true)
  scene.onBeforeRender(null as never,scene,new T.Camera(),geometry,coat,null as never)
}
draw()
assert.equal(contact.count,1)
const crates = new T.InstancedMesh(geometry,new T.MeshStandardMaterial({ name: 'street-props' }),2)
crates.name = 'street-props-crates-0-near'
crates.setMatrixAt(1,new T.Matrix4().makeTranslation(3,0,7))
scene.add(crates)
draw()
assert.equal(contact.count,3)
const loc = new T.Matrix4()
contact.getMatrixAt(2,loc)
assert.equal(loc.elements[14],7)
crates.visible = false
draw()
assert.equal(contact.count,1)
const freed = new Set<object>()
const resources = [contact,contact.geometry,contact.material,fabric.uniforms.uPolishMap.value,
  compile(yard.material).uniforms.uPolishMap.value,compile(crates.material).uniforms.uPolishMap.value]
for (const o of resources) o.addEventListener('dispose',() => {
  assert.ok(!freed.has(o))
  freed.add(o)
})
const wrapped = yard.material.onBeforeCompile
const later: T.Material['onBeforeCompile'] = (sh,r) => wrapped.call(yard.material,sh,r)
yard.material.onBeforeCompile = later
city.dispose()
city.dispose()
assert.equal(freed.size,resources.length)
assert.equal(fabric.uniforms.uPolishMap.value,null)
assert.equal(borrowed,0)
assert.equal(scene.onBeforeRender,originalRender)
assert.equal(scene.getObjectByName('courtyard-contact'),undefined)
assert.equal(coat.onBeforeCompile,prior)
assert.equal(coat.customProgramCacheKey,priorKey)
assert.equal(yard.material.onBeforeCompile,later)
assert.ok(!compile(yard.material).uniforms.uPolishMap)

const ctx = { scene, mode: 'duel', phase: 'intro' } as FeatureContext
const update = CityWorld.prototype.update
const off = plugin.mount!(ctx)
plugin.onModeChange!(ctx,'duel')
const actor = new T.Group(), holder = new T.Group(), body = new T.Group()
body.name = 'body'
holder.add(body)
actor.add(holder)
scene.add(actor)
const robe = new T.MeshStandardMaterial({ name: 'under', map })
holder.add(new T.SkinnedMesh(geometry,robe))
const second = compile(coat).uniforms.uPolishMap
assert.equal(compile(robe).uniforms.uPolishMap.value,second.value)
scene.remove(actor)
const detached = new T.MeshStandardMaterial({ name: 'under', map })
holder.add(new T.SkinnedMesh(geometry,detached))
assert.ok(!compile(detached).uniforms.uPolishMap)
assert.equal(second,fabric.uniforms.uPolishMap)
assert.ok(second.value && !freed.has(second.value))
let released = 0
second.value.addEventListener('dispose',() => released++)
plugin.onModeChange!(ctx,'menu')
assert.equal(released,1)
assert.equal(coat.onBeforeCompile,prior)
plugin.onModeChange!(ctx,'duel')
compile(coat).uniforms.uPolishMap.value.addEventListener('dispose',() => released++)
if (off) off()
assert.equal(released,2)
assert.equal(coat.onBeforeCompile,prior)
assert.equal(CityWorld.prototype.update,update)

for (const faction of FACTION_IDS) {
  const world = new CityWorld({ faction, seed: 1, quality: 'low', time: 'goldenHour' })
  try {
    assert.ok(await world.build(async () => {}))
    const before = world.scene.children.length
    const look = new Polish(world.scene,true)
    const seen = new Set<string>()
    world.scene.traverse(o => {
      if (!(o instanceof T.Mesh) || !(o.material instanceof T.MeshStandardMaterial)) return
      const name = o.material.name
      if (seen.has(name) || !['fort-timber','fort-masonry','eb-citizen','street-props'].includes(name)) return
      const sh = compile(o.material)
      assert.ok(sh.uniforms.uPolishMap, faction + ' ' + name)
      if (name === 'eb-citizen') assert.ok(sh.uniforms.uCrew && sh.fragmentShader.includes('vec3 amber'))
      seen.add(name)
    })
    assert.equal(seen.size,4,faction)
    assert.equal(world.scene.children.length,before+1)
    look.dispose()
    assert.equal(world.scene.children.length,before)
  } finally { world.dispose() }
}
console.log('Character and courtyard detail passed')
