// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-boot-grounding/hero-boot-grounding.test.ts
// The setting down of a sole, the boots of the fighters' real files, the shader's anchors, and that everything goes back to
// what it was. What it looks like in the running game is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import { makeCaptainState } from '../../game/captain.ts'
import { reader, splitGlb } from '../../game/motion-glb.ts'
import type { FeatureContext } from '../types.ts'
import type { Boots } from './boots.ts'
import { BootLayer, KEY, addBoots, bootUniforms } from './leather.ts'
import plugin from './register.ts'
import { SETTLE, settle, settleSole } from './rules.ts'

const { readFileSync } = (await import('node:fs' as string)) as { readFileSync(url: URL): Uint8Array }

// ---- setting down: never into the floor, never a jump, and a boot on its way is left alone
let before = -1
for (let gap = 0; gap < 0.05; gap += 0.0001) {
  const down = settle(gap)
  const left = gap - down
  assert.ok(down >= 0 && down < 0.0095, `${gap}: by millimetres only (${down})`)
  assert.ok(left >= Math.min(gap, SETTLE.rest) - 1e-9, `${gap}: not into the floor`)
  assert.ok(left >= before - 1e-9 && left - before < 0.0005 + (before < 0 ? 1 : 0), `${gap}: a boot that is lifted goes up, smoothly`)
  before = left
}
assert.ok(Math.abs(settle(0.0035) - (0.0035 - SETTLE.rest)) < 1e-9, 'a standing sole is right on the floor')
assert.equal(settle(SETTLE.open), 0)
assert.equal(settle(-0.01), 0)
assert.equal(settle(NaN), 0)
assert.deepEqual(settleSole([]), [0, 0])
// the heel up, the toes still down: only the toes are set down
const rolling = settleSole([0, 0.25, 0.5, 0.75, 1].map((along) => ({ along, gap: 0.06 * (1 - along) + 0.003 })))
assert.equal(rolling[0], 0)
assert.ok(rolling[1] > 0.002)
// a fold under the middle that touches first holds up the whole sole
const fold = [{ along: 0, gap: 0.004 }, { along: 0.5, gap: 0.001 }, { along: 1, gap: 0.004 }]
const [heel, toe] = settleSole(fold)
for (const p of fold) assert.ok(p.gap - (heel + (toe - heel) * p.along) >= SETTLE.rest - 1e-9)

// ---- the shader: every anchor is there, and the layer comes off again
const phys = THREE.ShaderLib.physical
const sh = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: phys.vertexShader, fragmentShader: phys.fragmentShader }
const uniforms = bootUniforms()
addBoots(sh, uniforms)
assert.ok(sh.vertexShader.includes('transformed.y -=') && sh.vertexShader.indexOf('transformed.y -=') < sh.vertexShader.indexOf('#include <project_vertex>'))
for (const part of ['float bootSole', 'waxed', 'float rise', 'float open_']) assert.equal(sh.fragmentShader.split(part).length, 2, part)
assert.equal(sh.uniforms.uBootDown, uniforms.uBootDown)
const plain = new THREE.MeshPhysicalMaterial()
let below = 0
const compile = (plain.onBeforeCompile = () => void below++)
const layer = new BootLayer(plain, uniforms)
plain.onBeforeCompile({ ...sh, vertexShader: phys.vertexShader, fragmentShader: phys.fragmentShader } as never, null as never)
assert.equal(below, 1, 'what lay below still runs')
assert.ok(plain.customProgramCacheKey().endsWith(KEY) && !layer.lost)
layer.off()
assert.equal(plain.onBeforeCompile, compile)
assert.ok(!plain.customProgramCacheKey().includes(KEY))

// ---- the real fighters' boots, standing as they were made
function fighter(name: string) {
  const bytes = readFileSync(new URL(`../../../public/models/forge/fighters/${name}.glb`, import.meta.url))
  const { json, bin } = splitGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
  const data = reader(json, bin)
  const file = json as unknown as {
    nodes: { name?: string; mesh?: number }[]
    skins: { joints: number[]; inverseBindMatrices: number }[]
    materials: { name: string }[]
    meshes: { primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[]
  }
  const [skin] = file.skins
  const inverses = Array.from(data(skin.inverseBindMatrices))
  const root = new THREE.Group()
  const bones = skin.joints.map((j, i) => {
    const b = Object.assign(new THREE.Bone(), { name: file.nodes[j].name ?? '' })
    new THREE.Matrix4().fromArray(inverses, i * 16).invert().decompose(b.position, b.quaternion, b.scale)
    root.add(b)
    return b
  })
  const skeleton = new THREE.Skeleton(bones, bones.map((_, i) => new THREE.Matrix4().fromArray(inverses, i * 16)))
  const materials = new Map<string, THREE.MeshPhysicalMaterial>()
  for (const node of file.nodes) {
    if (node.mesh === undefined) continue
    for (const p of file.meshes[node.mesh].primitives) {
      const { name: mat } = file.materials[p.material]
      if (mat !== 'leather') continue
      if (!materials.has(mat)) materials.set(mat, new THREE.MeshPhysicalMaterial({ name: mat }))
      const g = new THREE.BufferGeometry()
      for (const [key, as, size] of [['POSITION', 'position', 3], ['NORMAL', 'normal', 3], ['JOINTS_0', 'skinIndex', 4], ['WEIGHTS_0', 'skinWeight', 4]] as const) g.setAttribute(as, new THREE.BufferAttribute(data(p.attributes[key]), size))
      const m = new THREE.SkinnedMesh(g, materials.get(mat)!)
      m.name = node.name ?? ''
      root.add(m)
      m.bind(skeleton, new THREE.Matrix4())
    }
  }
  const find = (n: string): THREE.Object3D => bones.find((b) => b.name === n)!
  return { root, leather: materials.get('leather')!, boots: ['l', 'r'].map((s) => ({ foot: find(`foot_${s}`), ball: find(`ball_${s}`) })) }
}

const proto = BaseHero.prototype
const real = { update: proto.update, dispose: proto.dispose }
/** A hero whose body is there but is not animated: `update` is the plugin's wrap over a quiet one. */
let updates = 0
proto.update = function () {
  updates++
}
proto.dispose = () => {}
const quiet = { update: proto.update, dispose: proto.dispose }
const ctx = {} as FeatureContext
const { worn } = plugin as unknown as { worn: ReadonlyMap<unknown, Boots> }

for (const name of ['stone', 'earth', 'water', 'fire', 'air', 'stone_samurai']) {
  const cleanup = plugin.mount!(ctx) as () => void
  const { root: body, leather, boots } = fighter(name)
  const scene = new THREE.Scene()
  const root = new THREE.Group()
  root.add(body)
  const hero = Object.assign(Object.create(proto) as BaseHero, { root, state: { ...makeCaptainState(), alive: true, grounded: true, downT: -1 }, captain: { animator: { lite: false, touching: () => ({ boots, parts: [] }) } } })
  // (the soles' middle is 1 cm under a figure's origin as it was made, their edge 3 mm less; the game stands the middle
  // 3.5 mm over the floor)
  body.position.y = 0.0135
  root.updateMatrixWorld(true)
  hero.update(1 / 60, 0)
  assert.equal(worn.size, 0, 'nobody is dressed who stands in no scene')
  scene.add(root)
  root.position.set(3, 0.2, -4)
  hero.state.groundAt = () => 0.2
  root.updateMatrixWorld(true)
  const bones = JSON.stringify(boots.map((b) => b.foot.matrixWorld.elements))
  hero.update(1 / 60, 0)
  const own = worn.get(hero)!
  assert.ok(own, name)
  const { posed, drawn } = own.gauge()
  for (const s of [0, 1]) {
    assert.ok(Math.abs(posed[s] - 0.007) < 0.0006, `${name}: as posed ${posed}`)
    assert.ok(drawn[s] > 0 && drawn[s] < 0.0016, `${name}: on the floor ${drawn}`)
  }
  assert.equal(JSON.stringify(boots.map((b) => b.foot.matrixWorld.elements)), bones, 'no bone is moved')
  assert.ok(leather.customProgramCacheKey().endsWith(KEY))
  const mark = scene.getObjectByName('hero-boot-contact') as THREE.InstancedMesh
  assert.equal(mark.count, 3, 'a mark under each boot, and the shade between them')
  const at = new THREE.Vector3()
  const m = new THREE.Matrix4()
  for (let i = 0; i < 2; i++) {
    mark.getMatrixAt(i, m)
    at.setFromMatrixPosition(m)
    assert.ok(Math.abs(at.x - 3) < 0.2 && Math.abs(at.z + 4) < 0.1 && at.y + mark.position.y > 0.2 && at.y + mark.position.y < 0.206, `${name}: ${at.toArray()}`)
  }
  // one boot lifted a hand high: it is left alone, and its mark goes
  body.position.y += 0.3
  root.updateMatrixWorld(true)
  hero.update(1 / 60, 0)
  assert.deepEqual(own.uniforms.uBootDown.value.toArray(), [0, 0, 0, 0])
  assert.ok(mark.count <= 1)
  if (name === 'stone') {
    hero.dispose()
    assert.equal(worn.size, 0)
  }
  cleanup()
  assert.equal(worn.size, 0)
  assert.equal(scene.getObjectByName('hero-boot-contact'), undefined)
  assert.ok(!leather.customProgramCacheKey().includes(KEY))
  assert.equal(proto.update, quiet.update)
  assert.equal(proto.dispose, quiet.dispose)
}
assert.ok(updates >= 18, 'the hero is posed first, every time')
Object.assign(proto, real)
console.log('hero-boot-grounding: ok')
