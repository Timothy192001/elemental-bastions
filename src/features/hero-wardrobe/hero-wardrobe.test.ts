// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-wardrobe/hero-wardrobe.test.ts
// Who is dressed, when, and that nothing but looks changes. The real wardrobe in the real city is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { HeroDresser, PLAIN_OUTFIT, PRESETS, sameOutfit, type Outfit } from '../../bases/city-expansion/hero-outfit-wardrobe/index.ts'
import { BaseHero, heroLook } from '../../bases/hero/index.ts'
import type { FeatureContext } from '../types.ts'
import plugin, { createHeroWardrobeFeature } from './register.ts'
import { PAUSE, standsInCity, tailored, type Clothes } from './wearer.ts'

const settled = (): Promise<void> => new Promise((go) => setTimeout(go, 0))
const saved = Object.fromEntries(FACTION_IDS.map((f) => [f, { ...PLAIN_OUTFIT }])) as Record<FactionId, Outfit>

// ---- a scene of the city, and a room that is not
const cityScene = new THREE.Scene()
cityScene.add(Object.assign(new THREE.Group(), { name: 'outpost' }))
const room = new THREE.Scene()
assert.equal(standsInCity(new THREE.Group()), false, 'nowhere at all')

const calls: string[] = []
const ownUpdate = (BaseHero.prototype.update = function () { calls.push('posed') })
const ownDispose = (BaseHero.prototype.dispose = function (this: BaseHero) {
  calls.push('gone')
  this.root.removeFromParent()
})
const hero = (faction: FactionId, scene: THREE.Scene): BaseHero => {
  const h = Object.assign(Object.create(BaseHero.prototype), { root: new THREE.Group(), look: heroLook(faction) }) as BaseHero
  scene.add(h.root)
  return h
}

let whole = true
let broken = false
let lit = 0
const clothes: Clothes<BaseHero> = {
  saved: (f) => ({ ...saved[f] }),
  same: sameOutfit,
  plain: PLAIN_OUTFIT,
  dresser(h) {
    if (broken) throw new Error('no parts')
    calls.push(`dresser ${h.look.faction}`)
    return {
      apply: (o) => {
        calls.push(`wear ${o.fabric} ${o.mantle}`)
        return Promise.resolve(whole)
      },
      dispose: () => void calls.push('undressed'),
    }
  },
  light: () => void lit++,
}
const did = (): string[] => calls.splice(0)
let mode = 'menu'
const ctx = { get mode() { return mode } } as FeatureContext

assert.equal(plugin.id, 'hero-wardrobe')
let loads = 0
const feature = createHeroWardrobeFeature(async () => {
  if (++loads === 1) throw new Error('offline')
  return clothes
})
const warn = console.warn
let warned = 0
console.warn = () => void warned++
const off = feature.mount!(ctx) as () => void
const go = (to: string): void => feature.onModeChange!(ctx, (mode = to))
go('menu')
assert.equal(loads, 0, 'nothing is fetched before the first walk')

// ---- the code did not come: the hero walks as tailored, and it is asked for again
saved.stone = { ...PRESETS.stone[2].outfit }
go('city')
await settled()
const mason = hero('stone', cityScene)
mason.update(0.016)
assert.deepEqual(did(), ['posed'])
assert.equal(warned, 1)
go('menu')
go('city')
await settled()
assert.equal(loads, 2)

// ---- dressed before the first pose that is drawn, once
mason.update(0.016)
mason.update(0.016)
assert.deepEqual(did(), ['dresser stone', 'wear sand guards', 'posed', 'posed'])
await settled()
assert.equal(lit, 2, 'the moon reaches the dyes at once and the mantle when it is on')

// ---- the Wardrobe's own hero, and whoever is met on a visit, are not ours
const other = hero('stone', room)
other.update(0.016)
mode = 'visit'
hero('gale', cityScene).update(0.016)
mode = 'city'
assert.deepEqual(did(), ['posed', 'posed'])

// ---- saved while the city stood still: on when it moves again, and nothing is done over for the same outfit
saved.stone = { ...PRESETS.stone[1].outfit }
mason.update(0.016)
assert.deepEqual(did(), ['posed'], 'the save is not read each frame')
feature.update!(ctx, PAUSE + 0.01)
mason.update(0.016)
assert.deepEqual(did(), ['wear moss none', 'posed'])
feature.update!(ctx, PAUSE + 0.01)
mason.update(0.016)
assert.deepEqual(did(), ['posed'])
// (a slow device's frames are no pause)
saved.stone = { ...PLAIN_OUTFIT }
feature.update!(ctx, 0.1)
mason.update(0.05)
assert.deepEqual(did(), ['posed'])
feature.update!(ctx, PAUSE + 0.01)
mason.update(0.016)
assert.deepEqual(did(), ['wear own none', 'posed'], 'back to the robe as tailored')

// ---- a mantle whose file did not come is tried again
whole = false
saved.stone = { ...PLAIN_OUTFIT, mantle: 'cape' }
for (let i = 0; i < 2; i++) {
  feature.update!(ctx, PAUSE + 0.01)
  mason.update(0.016)
  await settled()
  whole = true
}
assert.deepEqual(did(), ['wear own cape', 'posed', 'wear own cape', 'posed'])

// ---- off before the hero is taken apart, and the next one is dressed anew
mason.dispose()
assert.deepEqual(did(), ['undressed', 'gone'])
const plain = hero('tide', cityScene)
plain.update(0.016)
assert.deepEqual(did(), ['posed'], 'nothing saved: not one material is touched')
assert.deepEqual(feature.wearer!.info(), { dressed: false, outfit: { ...PLAIN_OUTFIT } })
plain.dispose()

// ---- a body that cannot be dressed walks on
broken = true
saved.flame = { ...PRESETS.flame[1].outfit }
const smith = hero('flame', cityScene)
did()
warned = 0
smith.update(0.016)
smith.update(0.016)
assert.deepEqual(did(), ['posed', 'posed'])
assert.equal(warned, 1, 'said once')
smith.dispose()
broken = false
console.warn = warn

// ---- taken off: the hero as tailored and the class as it was, even with somebody else's wrap over ours
const last = hero('flame', cityScene)
last.update(0.016)
did()
const ours = BaseHero.prototype.update
const theirs = (BaseHero.prototype.update = function (this: BaseHero, dt, level) { ours.call(this, dt, level) })
off()
assert.deepEqual(did(), ['undressed'])
assert.equal(BaseHero.prototype.update, theirs)
assert.equal(BaseHero.prototype.dispose, ownDispose)
last.update(0.016)
assert.deepEqual(did(), ['posed'])
BaseHero.prototype.update = ownUpdate
;(feature.mount!(ctx) as () => void)()
assert.equal(BaseHero.prototype.update, ownUpdate)

// ---- the real dresser on a stand-in body: robe and metal are dyed, the skin and every bone stay as they are
{
  const bones = ['root', 'pelvis', 'foot_l', 'foot_r', 'Head'].map((name, i) => {
    const b = Object.assign(new THREE.Bone(), { name })
    b.position.y = i * 0.2
    return b
  })
  bones.slice(1).forEach((b) => bones[0].add(b))
  const skeleton = new THREE.Skeleton(bones)
  const root = new THREE.Group()
  root.add(bones[0])
  const parts = ['coat', 'metal', 'skin', 'eye'].map((name) => {
    const geo = new THREE.BoxGeometry(0.4, 0.6, 0.2)
    const n = geo.getAttribute('position').count
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(n * 4), 4))
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)), 4))
    const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshPhysicalMaterial({ name, color: 0x808080 }))
    root.add(mesh)
    mesh.bind(skeleton)
    return { mesh, geo }
  })
  root.updateMatrixWorld(true)
  const state = (): string => JSON.stringify([root, ...bones, ...parts.map((p) => p.mesh)].map((o) => [o.position.toArray(), o.quaternion.toArray(), o.scale.toArray()]))
  const before = state()
  const mat = (name: string): THREE.MeshPhysicalMaterial => parts.find((p) => p.mesh.material.name === name)!.mesh.material
  const faceKeys = ['skin', 'eye'].map((n) => [mat(n).version, mat(n).onBeforeCompile, mat(n).customProgramCacheKey()])
  const coatKey = mat('coat').customProgramCacheKey()
  const restore = tailored(parts.map((p) => p.mesh.material))
  const captain = { root, lod: { parts: () => parts, through: () => {} } } as unknown as BaseHero['captain']
  const dresser = new HeroDresser({ captain, look: heroLook('tide') })
  assert.equal(await dresser.apply({ ...PLAIN_OUTFIT, fabric: 'moss', metal: 'brass', sash: 'ember' }), true)
  assert.equal(mat('coat').color.getHex(), 0x4d5836)
  assert.equal(mat('metal').color.getHex(), 0xcfa14d)
  assert.equal(mat('skin').color.getHex(), 0x808080)
  assert.deepEqual(['skin', 'eye'].map((n) => [mat(n).version, mat(n).onBeforeCompile, mat(n).customProgramCacheKey()]), faceKeys, 'the face keeps its own shaders')
  assert.equal(state(), before, 'no bone, place or size has moved')
  dresser.dispose()
  assert.equal(mat('coat').color.getHex(), 0x808080)
  assert.notEqual(mat('coat').customProgramCacheKey(), coatKey)
  const freed: string[] = []
  for (const { mesh } of parts) mesh.material.addEventListener('dispose', () => freed.push(mesh.material.name))
  restore()
  assert.deepEqual(freed, ['coat'], 'the renderer forgets the first dresser and its colours')
  assert.equal(mat('coat').customProgramCacheKey(), coatKey, 'the same body can be dressed a second time')
  assert.equal(mat('skin').version, faceKeys[0][0], 'what was not changed is not compiled again')
}

console.log('hero-wardrobe: ok')
