// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-skin-shading/hero-skin-shading.test.ts
// The rules, the bake on the fighters' real files, the shader's anchors, and that everything goes back to what it was.
// What it looks like in the running game is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import { reader, splitGlb } from '../../game/motion-glb.ts'
import type { FeatureContext } from '../types.ts'
import { Cloud, TONE, ToneShapes, bakeTone, isSkin, landmarks, skinnedParts } from './bake.ts'
import plugin from './register.ts'
import { SKIN_RULES, clothShade, dist, faceTone, handBack, handTone, join, type Hand, type V3 } from './rules.ts'
import { KEY, SKIN_LOOK, SkinLayer, type ShaderSource } from './shade.ts'
import { LOOK, bodyAt } from './wearers.ts'

const { readFileSync } = (await import('node:fs' as string)) as { readFileSync(url: URL): Uint8Array }

// ---- the face
const AHEAD: V3 = [0, 0, 1]
const DOWN: V3 = [0, -1, 0]
const at = (x: number, y: number, z: number, n: V3 = AHEAD) => faceTone([x, y, z], n, 31)
const forehead = at(0, 45, 90)
const cheek = at(45, -28, 85)
const tip = at(0, -38, 115)
const ear = at(80, -18, 0, [1, 0, 0])
const throat = at(0, -130, 45, [0, -0.6, 0.8])
for (const [what, t] of Object.entries({ cheek, tip, ear })) assert.ok(t.blush > 0.5 && t.blush > forehead.blush * 4, `${what} is warm: ${t.blush}`)
assert.ok(ear.thin > 0.7 && cheek.thin < 0.1, 'light comes through an ear, not through a cheek')
assert.ok(forehead.shade < 0.05 && cheek.shade < 0.1, 'forehead and cheek lie open')
assert.ok(at(31, 9, 85).shade > 0.3, 'under the brow')
assert.ok(at(0, -47, 100, DOWN).shade > at(0, -38, 115).shade + 0.25, 'under the nose, not on its tip')
assert.ok(throat.shade > 0.4 && throat.shade > at(0, -170, 45).shade, 'the chin shades the throat most')
assert.deepEqual(at(-45, -28, 85), cheek, 'both sides alike')
for (let x = -100; x <= 100; x += 5) for (let y = -200; y <= 120; y += 5) for (const z of [-80, 0, 60, 110]) {
  const t = at(x, y, z, DOWN)
  for (const v of Object.values(t)) assert.ok(v >= 0 && v <= 1, `${x} ${y} ${z}`)
}
assert.equal(join(), 0)
assert.ok(Math.abs(join(0.5, 0.5) - 0.75) < 1e-9)

// ---- a hand held out, its palm down, and the same one turned any way
const left: Hand = { wrist: [0.7, 1.46, 0], back: [0, 1, 0], knuckles: [[0.78, 1.46, 0]], tips: [[0.88, 1.46, 0]] }
assert.deepEqual(handBack('l', [0.7, 0, 0], [0.8, 0, 0], [0.8, 0, 0.03], [0.8, 0, -0.03]).map((v) => Math.round(v) + 0), [0, 1, 0])
assert.deepEqual(handBack('r', [-0.7, 0, 0], [-0.8, 0, 0], [-0.8, 0, 0.03], [-0.8, 0, -0.03]).map((v) => Math.round(v) + 0), [0, 1, 0])
assert.ok(handTone([0.78, 1.47, 0], [0, 1, 0], left).blush > 0.35, 'a warm knuckle')
assert.ok(handTone([0.78, 1.47, 0], [0, 1, 0], left).blush > handTone([0.745, 1.47, 0], [0, 1, 0], left).blush * 5, 'the back of the hand is not')
assert.ok(handTone([0.88, 1.455, 0], [0, -1, 0], left).thin > 0.4 && handTone([0.72, 1.45, 0], [0, -1, 0], left).thin < 0.05)

// ---- cloth
assert.equal(clothShade(Infinity, 'head'), 0)
assert.ok(clothShade(0, 'hand') > clothShade(0.01, 'hand') && clothShade(0.01, 'hand') > 0)
assert.equal(clothShade(SKIN_RULES.hand.reach, 'hand'), 0)
const cloud = new Cloud()
assert.equal(cloud.nearest(0, 0, 0), Infinity)
cloud.triangle([-0.1, 0, 0], [0.1, 0, 0], [0, 0.2, 0])
assert.ok(cloud.nearest(0, 0.07, 0.02) < 0.0215, 'a wide triangle has no holes')
assert.equal(cloud.nearest(0, 0.07, 0.2), Infinity)

// ---- the real fighters: warm and shaded in the right places, in every outfit
type Part = THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>
function fighter(name: string): { root: THREE.Group; parts: Part[] } {
  const bytes = readFileSync(new URL(`../../../public/models/forge/fighters/${name}.glb`, import.meta.url))
  const { json, bin } = splitGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
  const data = reader(json, bin)
  const file = json as unknown as {
    nodes: { name?: string; mesh?: number }[]
    skins: { joints: number[]; inverseBindMatrices: number }[]
    materials: { name: string }[]
    meshes: { primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[]
    accessors: { count: number }[]
  }
  const [skin] = file.skins
  const inverses = Array.from(data(skin.inverseBindMatrices))
  const bones = skin.joints.map((j) => Object.assign(new THREE.Bone(), { name: file.nodes[j].name }))
  const skeleton = new THREE.Skeleton(bones, bones.map((_, i) => new THREE.Matrix4().fromArray(inverses, i * 16)))
  const root = new THREE.Group()
  const materials = file.materials.map(({ name: n }) => new THREE.MeshPhysicalMaterial({ name: n }))
  const parts: Part[] = []
  for (const node of file.nodes) {
    if (node.mesh === undefined) continue
    for (const prim of file.meshes[node.mesh].primitives) {
      const g = new THREE.BufferGeometry()
      for (const [key, as] of [['POSITION', 'position'], ['NORMAL', 'normal']]) {
        const a = data(prim.attributes[key])
        g.setAttribute(as, new THREE.BufferAttribute(a, 3))
      }
      g.setIndex(Array.from(data(prim.indices)))
      const m = new THREE.SkinnedMesh(g, materials[prim.material])
      m.name = node.name ?? ''
      m.bind(skeleton, new THREE.Matrix4())
      root.add(m)
      parts.push(m)
    }
  }
  return { root, parts }
}

for (const name of ['stone', 'earth', 'water', 'fire', 'air', 'stone_samurai', 'fire_battlegear']) {
  const { root, parts } = fighter(name)
  const skin = parts.find((m) => isSkin(m.material.name))!
  const marks = landmarks(skinnedParts(root))!
  assert.ok(!!marks.eyes && marks.eyes.pupil > 25 && marks.eyes.pupil < 40, `${name}: ${marks.eyes?.pupil}`)
  assert.equal(marks.hands.length, 2)
  for (const h of marks.hands) assert.ok(h.back[1] > 0.7 && h.knuckles.length === 15 && h.tips.length === 5, `${name}: palms down, ${h.back}`)
  const tone = bakeTone(skin, marks)
  const pos = skin.geometry.getAttribute('position')
  const { hands } = marks
  const eyes = marks.eyes!
  /** The mean of a channel over the skin near a place. */
  const mean = (k: 0 | 1 | 2, pick: (p: V3) => boolean): number => {
    let sum = 0
    let n = 0
    for (let i = 0; i < pos.count; i++) if (pick([pos.getX(i), pos.getY(i), pos.getZ(i)])) {
      sum += tone.getComponent(i, k)
      n++
    }
    assert.ok(n > 0, `${name}: skin there`)
    return sum / n
  }
  const face = (x: number, y: number, r: number) => (p: V3): boolean => p[2] > 0.04 && Math.hypot(Math.abs(p[0]) * 1000 - x, (p[1] - eyes.y) * 1000 - y) < r
  assert.ok(mean(1, face(45, -28, 9)) > mean(1, face(0, 35, 12)) + 0.3, `${name}: warm cheeks`)
  assert.ok(mean(1, face(0, -36, 7)) > 0.4, `${name}: a warm nose`)
  assert.ok(mean(0, (p) => p[1] < eyes.y - 0.12 && p[1] > eyes.y - 0.16 && Math.abs(p[0]) < 0.04 && p[2] > 0) > mean(0, face(0, -20, 9)) + 0.3, `${name}: the throat lies in the shade`)
  const tips = hands.flatMap((h) => h.tips)
  assert.ok(mean(2, (p) => tips.some((t) => dist(p, t) < 0.012)) > 0.35, `${name}: thin fingertips`)
  assert.equal(tone.count, pos.count)
  let deepest = 0
  for (let i = 0; i < tone.count; i++) deepest = Math.max(deepest, tone.getX(i))
  assert.ok(deepest <= SKIN_RULES.most + 0.003 && deepest > 0.5, `${name}: never black (${deepest})`)
  if (name === 'stone') {
    // cloth by itself: with the hood and wraps taken away the temples and the skin at their hem lie open
    const bare = bakeTone(skin, { ...marks, cloth: new Cloud() })
    const gain = (pick: (p: V3) => boolean): number => {
      let most = 0
      for (let i = 0; i < pos.count; i++) if (pick([pos.getX(i), pos.getY(i), pos.getZ(i)])) most = Math.max(most, tone.getX(i) - bare.getX(i))
      return most
    }
    assert.ok(gain((p) => p[1] > eyes.y && p[2] > 0.02) > 0.2, 'the hood shades the brow')
    assert.ok(gain((p) => p[1] < eyes.y - 0.1 && Math.abs(p[0]) < 0.1) > 0.2, 'the collar shades the neck')
    assert.ok(gain((p) => Math.abs(p[0]) > 0.69 && Math.abs(p[0]) < 0.83) > 0.3, 'cuff and wraps shade the hand')
  }
}

// ---- shapes: ours borrow, and nobody else's is written to or taken off the card
{
  const { root, parts } = fighter('air')
  const skin = parts.find((m) => isSkin(m.material.name))!
  const own = skin.geometry
  const names = Object.keys(own.attributes)
  const less = new THREE.BufferGeometry() // a further level of detail: the same vertices, fewer triangles
  less.setIndex(own.index!.clone())
  for (const n of names) less.setAttribute(n, own.getAttribute(n))
  const shapes = new ToneShapes()
  assert.equal(shapes.toned(own), own, 'not known yet')
  shapes.prepare(skinnedParts(root))
  const toned = shapes.toned(own)
  assert.ok(toned !== own && shapes.toned(own) === toned && shapes.toned(toned) === toned && shapes.source(toned) === own)
  assert.ok(toned.getAttribute(TONE) === shapes.toned(less).getAttribute(TONE), 'every level has the one tone')
  assert.ok(toned.index === own.index && names.every((n) => toned.getAttribute(n) === own.getAttribute(n)))
  own.setAttribute('color', own.getAttribute('normal'))
  assert.ok(shapes.toned(own).getAttribute('color') === own.getAttribute('color'), 'what is baked later comes along')
  const freed: string[][] = []
  toned.addEventListener('dispose', () => freed.push([...Object.keys(toned.attributes), String(toned.index)]))
  own.addEventListener('dispose', () => assert.ok(false, "the fighter's own shape is not ours to free"))
  shapes.dispose()
  assert.deepEqual(freed, [[TONE, 'null']], 'nothing borrowed goes with it')
  assert.deepEqual(Object.keys(own.attributes), [...names, 'color'])
  assert.equal(shapes.count, 0)
}

// ---- the layer: called last, each part of it in its place, and off again
function source(): ShaderSource {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.physical
  return { uniforms: {}, vertexShader, fragmentShader }
}
{
  const mat = new THREE.MeshPhysicalMaterial({ name: 'skin' })
  const below = (mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>', '#include <aomap_fragment>\n// below')
  })
  const key = (mat.customProgramCacheKey = () => 'eb-hero-skin')
  const layer = new SkinLayer(mat)
  assert.equal(mat.customProgramCacheKey(), 'eb-hero-skin' + KEY)
  const sh = source()
  mat.onBeforeCompile(sh as never, null as never)
  const { fragmentShader: frag, vertexShader: vert } = sh
  assert.ok(vert.includes(`vSkinTone = ${TONE}.xyz`))
  const order = ['float skinHash', 'float skinPatch', 'float own = roughnessFactor', '// below', 'float dark = vSkinTone.x', 'vec3 totalDiffuse =', '#include <opaque_fragment>'].map((s) => frag.indexOf(s))
  assert.ok(order.every((o, i) => o > (order[i - 1] ?? -1)), `in this order: ${order}`)
  assert.equal(frag.split('vec3 totalDiffuse =').length, 2)
  assert.ok(!/totalEmissiveRadiance\s*[+*]/.test(frag.slice(frag.indexOf('float skinPatch'))), 'it makes no light of its own: no glow at night')
  assert.equal(sh.uniforms.uSkinShade.value, 1)
  layer.off()
  assert.ok(mat.onBeforeCompile === below && mat.customProgramCacheKey === key && sh.uniforms.uSkinShade.value === 0)

  // somebody (moonlight, say) over ours: theirs stays, ours falls silent
  const under = new SkinLayer(mat)
  const mine = mat.onBeforeCompile
  const theirs = (mat.onBeforeCompile = (s, r) => mine.call(mat, s, r))
  const again = source()
  mat.onBeforeCompile(again as never, null as never)
  under.off()
  assert.ok(mat.onBeforeCompile === theirs && again.uniforms.uSkinShade.value === 0)
  // somebody who puts back what lay below
  const third = new THREE.MeshPhysicalMaterial({ name: 'skin' })
  const { onBeforeCompile } = third
  const lost = new SkinLayer(third)
  assert.equal(lost.lost, false)
  third.onBeforeCompile = onBeforeCompile
  assert.equal(lost.lost, true)
  // two plain materials with different code below never share a program
  const a = new THREE.MeshPhysicalMaterial()
  const b = Object.assign(new THREE.MeshPhysicalMaterial(), { onBeforeCompile: () => void 'other' })
  new SkinLayer(a)
  new SkinLayer(b)
  assert.notEqual(a.customProgramCacheKey(), b.customProgramCacheKey())
}
assert.ok(SKIN_LOOK.rough[0] > 0.4, 'never a plastic gloss')
assert.ok(SKIN_LOOK.sky.every((v) => v * SKIN_RULES.most < 0.75), 'the deepest shade is still skin')
assert.deepEqual(['skin', 'fire_face_skin', 'water_hand_skin', 'hair', 'skinny', 'coat'].map(isSkin), [true, true, true, false, false, false])

// ---- the plugin: heroes of the city, the fighter of a match, and all of it gone again
{
  const ownUpdate = (BaseHero.prototype.update = () => {})
  const ownDispose = (BaseHero.prototype.dispose = function (this: BaseHero) { this.root.removeFromParent() })
  const scene = new THREE.Scene()
  let mode = 'menu'
  let where: { x: number; z: number } | null = null
  const ctx = { scene, get mode() { return mode }, player: () => where } as unknown as FeatureContext
  assert.equal(plugin.id, 'hero-skin-shading')
  plugin.update!(ctx, 0.016)
  const off = plugin.mount!(ctx) as () => void
  const go = (to: string): void => plugin.onModeChange!(ctx, (mode = to))

  const { root, parts } = fighter('water')
  const skin = parts.find((m) => isSkin(m.material.name))!
  const was = parts.map((m) => [m.geometry, m.material.onBeforeCompile, m.material.customProgramCacheKey])
  const same = (): boolean => parts.every((m, i) => m.geometry === was[i][0] && m.material.onBeforeCompile === was[i][1] && m.material.customProgramCacheKey === was[i][2])
  const hero = Object.assign(Object.create(BaseHero.prototype) as object, { root }) as BaseHero
  go('city')
  hero.update(0.016)
  assert.ok(same(), 'one that stands nowhere is left alone')
  const city = new THREE.Scene()
  city.add(root)
  hero.update(0.016)
  assert.ok(skin.geometry.getAttribute(TONE) && skin.material.customProgramCacheKey().endsWith(KEY))
  assert.ok(parts.every((m, i) => m.material === skin.material || (m.geometry === was[i][0] && m.material.onBeforeCompile === was[i][1])), 'cloth, eyes and hair are not touched')
  const { version } = skin.material
  for (let i = 0; i < 90; i++) hero.update(1 / 30)
  assert.equal(skin.material.version, version, 'compiled once')
  skin.geometry = was[parts.indexOf(skin)][0] as THREE.BufferGeometry // another level of detail and back
  hero.update(0.016)
  assert.ok(skin.geometry.getAttribute(TONE))
  hero.dispose()
  assert.ok(same(), 'gone with the hero')
  assert.equal(plugin.wearers!.info().layers, 0)

  // a match: the player's own fighter, and not the one beside it
  const foe = fighter('fire')
  foe.root.position.set(4, 0, 0)
  const crate = new THREE.Group()
  root.position.set(1, 2, 3)
  scene.add(crate, foe.root, root)
  where = { x: 1, z: 3 }
  assert.equal(bodyAt(scene, 1, 3), root)
  assert.equal(bodyAt(scene, 0, 0), null, 'what has no skin is nobody')
  go('duel')
  plugin.update!(ctx, 0.016)
  assert.ok(skin.geometry.getAttribute(TONE) && !foe.parts.some((m) => m.geometry.getAttribute(TONE)))
  skin.geometry = was[parts.indexOf(skin)][0] as THREE.BufferGeometry
  scene.onBeforeRender(null as never, scene, null as never, null as never, null as never, null as never)
  assert.ok(skin.geometry.getAttribute(TONE), 'put right before the picture is drawn')
  // new gauntlets with a bare forearm are found within a second
  const bare = new THREE.SkinnedMesh(was[parts.indexOf(skin)][0] as THREE.BufferGeometry, new THREE.MeshPhysicalMaterial({ name: 'gear_skin' }))
  bare.bind(skin.skeleton, new THREE.Matrix4())
  root.add(bare)
  plugin.update!(ctx, LOOK + 0.1)
  assert.equal(plugin.wearers!.info().layers, 2)
  bare.removeFromParent()
  where = null
  plugin.update!(ctx, 0.016)
  assert.ok(same(), 'nobody on the field, nobody shaded')
  where = { x: 1, z: 3 }
  plugin.update!(ctx, 0.016)
  assert.ok(!same())
  go('menu')
  assert.ok(same(), 'the match is left')

  go('duel')
  plugin.update!(ctx, 0.016)
  assert.ok(!same())
  off()
  assert.ok(same() && plugin.wearers === null)
  assert.ok(BaseHero.prototype.update === ownUpdate && BaseHero.prototype.dispose === ownDispose && !Object.hasOwn(scene, 'onBeforeRender'))
  off()

  // wrapped by somebody after us: theirs stays, and works
  const off2 = plugin.mount!(ctx) as () => void
  const ours = BaseHero.prototype.update
  const theirs = (BaseHero.prototype.update = function (this: BaseHero, dt, level) { ours.call(this, dt, level) })
  off2()
  assert.equal(BaseHero.prototype.update, theirs)
  hero.update(0.016)
  assert.ok(same())
}

console.log('hero-skin-shading: ok')
