// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/astra-character-realism/astra-character-realism.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { BaseHero, heroLook, STARTER_OUTFITS } from '../../bases/hero/index.ts'
import { addMoonRimTo } from '../../bases/city-expansion/night-lighting-plus/index.ts'
import { HandRig, makeCaptainState, dressBody, type Captain } from '../../game/captain.ts'
import { sculptHero } from '../../game/hero-face.ts'
import { lightFace } from '../../game/hero-skin.ts'
import type { FeatureContext } from '../types.ts'
import plugin from './register.ts'
import { blink, breath, Expression, flex } from './expression.ts'
import { classify, Finishes } from './materials.ts'

assert.equal(plugin.id, 'astra-character-realism')
assert.ok(plugin.label.trim() && plugin.mount)
assert.deepEqual(['skin','eyes','hair','under','wrap','coat','leather','guard','trim','metal','other'].map(classify),
  ['skin','eyes','hair','cloth','cloth','cloth','leather','leather','trim',undefined,undefined])

assert.equal(blink(-1), 0)
assert.equal(blink(0.08), 1)
assert.ok(blink(0.04) > blink(0.207))
assert.equal(blink(0.25), 0)
const face = new Expression()
const peaks: number[] = []
let last = 0, min = 0, max = 0
for (let i = 0; i < 3000; i++) {
  const t = i / 60
  face.step(1 / 60, false, false, 0)
  const { x, y, z } = face.eyes
  if (z === 1 && last < 1) peaks.push(t)
  last = z
  assert.ok(Math.abs(x) < 1.5 && Math.abs(y) < 0.6)
  min = Math.min(min,x)
  max = Math.max(max,x)
  assert.ok(Math.abs(breath(t)) <= 1 && flex(t, 0, 0) > 0 && flex(t, 0, 0) < 0.09)
}
assert.ok(max - min > 1 && peaks.length >= 8)
const gaps = peaks.slice(1).map((p,i) => p-peaks[i])
assert.ok(Math.min(...gaps) >= 3.18 && Math.max(...gaps) <= 5.82 && Math.max(...gaps)-Math.min(...gaps) > 0.4)
face.step(1, true, false, 0)
assert.ok(face.eyes.w > 0.95)
face.step(1, true, true, 0)
assert.ok(face.eyes.w < -0.95)
assert.ok(breath(1) > breath(3) && flex(1, 0, 3) < flex(1, 0, 0))

function compile(m: THREE.Material) {
  const sh = { ...THREE.ShaderLib.physical, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(sh, null as never)
  return sh
}

const skin = new THREE.MeshPhysicalMaterial({ map: new THREE.Texture(), name: 'skin' })
const portrait = { eyes: face.eyes, skin, face: new THREE.Vector3(), tint: new THREE.Color() }
const finishes = new Finishes()
const original = skin.onBeforeCompile
finishes.add(skin, portrait)
const key = skin.customProgramCacheKey()
finishes.add(skin, portrait)
assert.equal(skin.customProgramCacheKey(), key)
const shader = compile(skin)
assert.equal(shader.fragmentShader.split('vec4 astraSkin(').length, 2)
assert.ok(shader.fragmentShader.indexOf('uniform vec3 uAstraFace') < shader.fragmentShader.indexOf('vec4 astraSkin('))
let freed = 0
shader.uniforms.uAstraTile.value.addEventListener('dispose', () => freed++)
finishes.dispose()
finishes.dispose()
assert.equal(freed, 1)
assert.equal(skin.onBeforeCompile, original)

// A wardrobe or light may wrap our hook after the first frame. It must
// keep running after our textures have been released.
const coat = new THREE.MeshPhysicalMaterial({ name: 'coat', map: new THREE.Texture() })
finishes.add(coat, portrait)
addMoonRimTo(new THREE.Mesh(new THREE.BufferGeometry(), coat))
const moon = coat.onBeforeCompile
assert.ok(compile(coat).uniforms.uAstraTile)
finishes.dispose()
assert.equal(coat.onBeforeCompile, moon)
const restored = compile(coat)
assert.ok(restored.uniforms.uMoonRim && !restored.uniforms.uAstraTile)

// Load the real vertex buffers, UVs and bone hierarchies. Only image decoding
// is a stand-in because the plain Node runner has no browser bitmap API.
interface Fs { readFileSync(path: URL): Uint8Array }
const fs = (globalThis as unknown as { process: { getBuiltinModule(name: string): Fs } }).process.getBuiltinModule('node:fs')
const globals = globalThis as unknown as Record<string, unknown>
const oldSelf = globals.self, bitmap = globals.createImageBitmap
globals.self = globals
globals.createImageBitmap = async () => ({ width: 1, height: 1, close() {} })
const proto = BaseHero.prototype
const { update, dispose } = proto
try {
  for (const faction of FACTION_IDS) {
    const bytes = fs.readFileSync(new URL('../../../public/models/forge/fighters/' + STARTER_OUTFITS[faction].fighter + '.glb', import.meta.url))
    const { scene: root } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length) as ArrayBuffer, '')
    sculptHero(root)
    const parts: { mesh: THREE.SkinnedMesh; geo: THREE.BufferGeometry }[] = []
    const mats = new Set<THREE.MeshStandardMaterial>()
    root.traverse(o => {
      const mesh = o as THREE.SkinnedMesh
      if (!mesh.isSkinnedMesh) return
      parts.push({ mesh, geo: mesh.geometry })
      mats.add(mesh.material as THREE.MeshStandardMaterial)
    })
    for (const m of mats) lightFace(m)
    dressBody(root, mats)
    const hands = [HandRig.build(root,'l')!, HandRig.build(root,'r')!]
    assert.ok(hands.every(h => h.fingers.size === 5))
    const motion = { fingers: 1, casting: false, hand: 'relaxed' }
    const captain = { root, animator: { hands, motion }, lod: { parts: () => parts, through() {} } } as unknown as Captain
    const hero = new BaseHero(captain,heroLook(faction))
    const city = new THREE.Scene()
    const district = new THREE.Group()
    district.name = 'outpost'
    city.add(district,hero.root)
    addMoonRimTo(hero.root)
    const originalHooks = [...mats].map(m => [m, m.onBeforeCompile, m.customProgramCacheKey] as const)
    const chest = root.getObjectByName('spine_03')!
    const finger = root.getObjectByName('middle_02_l')!
    const wrist = root.getObjectByName('hand_l')!
    const chestRest = chest.position.clone(), rest = finger.quaternion.clone(), wristRest = wrist.quaternion.clone()
    let poses = 0, gone = 0
    const base = proto.update = () => {
      assert.ok(chest.position.equals(chestRest) && finger.quaternion.equals(rest), 'no feedback into the next pose')
      city.updateMatrixWorld(true)
      poses++
    }
    const remove = proto.dispose = () => { gone++ }
    const unmount = plugin.mount!({mode:'city'} as FeatureContext) as () => void
    Object.assign(hero.state, makeCaptainState(), { calm:true, grounded:true })
    hero.update(1/60)
    const tiles = new Set<THREE.Texture>()
    for (const m of mats) {
      if (!classify(m.name)) continue
      assert.match(m.customProgramCacheKey(), /eb-moon-rim\|astra-portrait/)
      const sh = compile(m)
      assert.ok(sh.uniforms.uMoonRim && sh.uniforms.uAstraEyes)
      if (sh.uniforms.uAstraTile) tiles.add(sh.uniforms.uAstraTile.value)
      if (m.name === 'skin') assert.ok(sh.uniforms.uPores && sh.uniforms.uHeroSkin)
      if (m.name === 'eyes') assert.match(sh.fragmentShader,/astraRing/)
    }
    assert.equal(tiles.size,2)
    let disposed = 0
    for (const tile of tiles) tile.addEventListener('dispose', () => disposed++)
    for (let i=0;i<120;i++) hero.update(1/60)
    assert.ok(chest.position.distanceTo(chestRest) < 0.004 && !chest.position.equals(chestRest))
    assert.ok(finger.quaternion.angleTo(rest) > 0.002 && finger.quaternion.angleTo(rest) < 0.1)
    district.name = 'defend'
    for (let i=0;i<45;i++) hero.update(1/60)
    const closed = finger.quaternion.angleTo(rest)
    assert.ok(closed > 0.8)
    hero.state.charging = true
    for (let i=0;i<45;i++) hero.update(1/60)
    assert.ok(finger.quaternion.angleTo(rest) < 0.12)
    assert.ok(wrist.quaternion.equals(wristRest))
    assert.equal(poses,211)

    if (faction === 'flame') {
      hero.dispose()
      assert.equal(gone,1)
    }
    const previous = proto.update
    const later = function (this: BaseHero, dt: number) { previous.call(this,dt) }
    if (faction === 'gale') proto.update = later
    unmount()
    assert.equal(disposed,2)
    assert.ok(chest.position.equals(chestRest) && finger.quaternion.equals(rest))
    assert.equal(proto.update, faction === 'gale' ? later : base)
    assert.equal(proto.dispose, remove)
    hero.update(1/60)
    assert.ok(finger.quaternion.equals(rest))
    for (const [m, hook, cache] of originalHooks) {
      assert.equal(m.onBeforeCompile,hook)
      assert.equal(m.customProgramCacheKey,cache)
    }
  }
} finally {
  Object.assign(proto, { update, dispose })
  if (oldSelf === undefined) delete globals.self
  else globals.self = oldSelf
  if (bitmap === undefined) delete globals.createImageBitmap
  else globals.createImageBitmap = bitmap
}
console.log('Character realism passed on all four starter rigs')
