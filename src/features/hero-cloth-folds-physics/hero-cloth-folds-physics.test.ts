// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-cloth-folds-physics/hero-cloth-folds-physics.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { BaseHero } from '../../bases/hero/index.ts'
import { CharacterFlair } from '../../character/flair.ts'
import { SecondaryRig } from '../../character/secondary-motion/index.ts'
import type { FeatureContext } from '../types.ts'
import { SHAPE, isWoven, unweave, weaveInto, type ClothUniforms } from './cloth-shader.ts'
import plugin from './register.ts'
import { HeroRobe, type Figure } from './robe.ts'
import { STITCH, THREAD, WEAVE, clothOf, creases, looseness, stitchAt } from './rules.ts'

// ---- rules
assert.deepEqual(['coat', 'under', 'wrap', 'trim', 'skin', 'hair', 'leather', 'metal', ''].map(clothOf), ['coat', 'lining', 'wrap', 'trim', null, null, null, null, null])
for (const w of Object.values(WEAVE)) assert.ok(w.tilt <= 0.5 && w.rough <= 0.4 && w.folds <= 0.35, 'subtle')
for (const f of FACTION_IDS) assert.ok(THREAD[f].every((c) => c >= 0 && c <= 1), f)
assert.equal(looseness('hem_back_l'), 1)
assert.equal(looseness('spine_02'), 0)
assert.equal(looseness('thigh_l'), 0)

// stitches: thread, hole, thread; only on the ribbons' edges
{
  const u = (STITCH.phase + 3) / STITCH.every
  for (const v of STITCH.lines) {
    assert.ok(stitchAt(u, v) > 0.99, `thread at ${v}`)
    assert.ok(stitchAt(u, v + 1) > 0.99 && stitchAt(u - 1, v) > 0.99, 'on every repeat of the picture')
    assert.equal(stitchAt(u + 0.5 / STITCH.every, v), 0, 'a hole between two')
    assert.equal(stitchAt(u, v + 2 * STITCH.half), 0, 'and cloth beside it')
    assert.ok(v < STITCH.end)
  }
  assert.equal(stitchAt(u, 0.8), 0, 'leather straps are left alone')
}

/** A pleated sheet: z goes up and down along x. With `cut`, the middle column of corners is there twice, as at a seam. */
function pleats(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 24, 12)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.06 * Math.cos(p.getX(i) * Math.PI * 4))
  g.computeVertexNormals()
  return g
}
{
  const g = pleats()
  const c = creases({ position: g.attributes.position.array, normal: g.attributes.normal.array, index: g.index!.array })
  const at = (x: number): readonly [number, number] => {
    for (let i = 0; i < g.attributes.position.count; i++)
      if (Math.abs(g.attributes.position.getX(i) - x) < 1e-6 && Math.abs(g.attributes.position.getY(i)) < 1e-6) return [c[i * 2], c[i * 2 + 1]]
    throw new Error(`no corner at ${x}`)
  }
  assert.ok(at(0.25)[0] > 0.3 && at(0.25)[1] === 0, `a valley is a crease: ${at(0.25)}`)
  assert.ok(at(0)[1] > 0.3 && at(0)[0] === 0, `a top is a crest: ${at(0)}`)
  assert.ok(at(0.125)[0] < 0.15 && at(0.125)[1] < 0.15, `a slope is neither: ${at(0.125)}`)

  // the same sheet with every triangle's corners its own: a seam is no crease and hides none
  const loose = g.toNonIndexed()
  const n = loose.attributes.position.count
  const c2 = creases({ position: loose.attributes.position.array, normal: loose.attributes.normal.array, index: Array.from({ length: n }, (_, i) => i) })
  for (let i = 0; i < n; i++) assert.ok(Math.abs(c2[i * 2] - c[g.index!.getX(i) * 2]) < 1e-4)

  const flat = new THREE.PlaneGeometry(1, 1, 6, 6)
  assert.ok(creases({ position: flat.attributes.position.array, normal: flat.attributes.normal.array, index: flat.index!.array }).every((x) => x === 0), 'flat cloth has none')
}

// ---- the layer on a material
const uniforms = (): ClothUniforms => ({ ebcfWeave: { value: null }, ebcfThread: { value: new THREE.Color() } })
type Shader = THREE.WebGLProgramParametersWithUniforms
const compiled = (m: THREE.Material): Shader => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader } as unknown as Shader
  m.onBeforeCompile(sh, null as never)
  return sh
}
{
  for (const kind of ['coat', 'lining', 'wrap', 'trim'] as const) {
    const m = new THREE.MeshPhysicalMaterial()
    const [was, key] = [m.onBeforeCompile, m.customProgramCacheKey]
    weaveInto(m, kind, uniforms())
    weaveInto(m, kind, uniforms())
    const sh = compiled(m)
    // (three.js would not say so if one of its chunks had another name one day)
    const marks = kind === 'trim' ? ['float ebcfStitch =', 'metalnessFactor *=', 'float ebcfSide'] : ['float ebcfHollow =', 'ebcfTilt, 0.0', 'ebcfSun;', 'texture2D(ebcfWeave']
    for (const x of marks) assert.equal(sh.fragmentShader.split(x).length, 2, `${kind}: ${x}, once`)
    assert.equal(sh.vertexShader.includes(SHAPE), kind !== 'trim')
    unweave(m)
    assert.ok(m.onBeforeCompile === was && m.customProgramCacheKey === key, 'nothing is left behind')
  }
}
// with others in the chain, in either order
{
  const over = (m: THREE.Material, tag: string): (() => void) => {
    const [compile, key, prior] = [m.onBeforeCompile, m.customProgramCacheKey, m.customProgramCacheKey()]
    m.onBeforeCompile = (sh, r) => {
      compile.call(m, sh, r)
      sh.fragmentShader += `// ${tag}`
    }
    m.customProgramCacheKey = () => prior + tag
    return () => Object.assign(m, { onBeforeCompile: compile, customProgramCacheKey: key })
  }
  const m = new THREE.MeshPhysicalMaterial()
  over(m, '|marks')
  weaveInto(m, 'coat', uniforms())
  const back = over(m, '|ebav-weave')
  let sh = compiled(m)
  assert.ok(sh.fragmentShader.includes('|marks') && sh.fragmentShader.includes('ebcfTilt'))
  assert.ok(!sh.fragmentShader.includes('texture2D(ebcfWeave'), 'one weave is enough')
  let gone = 0
  m.addEventListener('dispose', () => gone++)
  unweave(m)
  sh = compiled(m)
  assert.ok(sh.fragmentShader.includes('|marks') && sh.fragmentShader.includes('|ebav-weave') && !sh.fragmentShader.includes('ebcf'), 'theirs stay')
  assert.equal(gone, 1, 'no program is kept that was made with ours')
  // and on once more, under theirs
  assert.ok(!isWoven(m))
  weaveInto(m, 'coat', uniforms())
  assert.ok(isWoven(m) && compiled(m).fragmentShader.split('ebcfTilt, 0.0').length === 2)
  unweave(m)
  back()
  assert.ok(!isWoven(m) && !compiled(m).fragmentShader.includes('ebcf'))
}

// ---- a body
const LIST: readonly [string, string | null, number, number, number][] = [
  ['root', null, 0, 0, 0], ['pelvis', 'root', 0, 1, 0], ['spine_03', 'pelvis', 0, 1.35, 0], ['neck_01', 'spine_03', 0, 1.5, 0], ['Head', 'neck_01', 0, 1.6, 0],
  ...['l', 'r'].flatMap((s): [string, string, number, number, number][] => {
    const k = s === 'l' ? 1 : -1
    return [
      [`thigh_${s}`, 'pelvis', 0.11 * k, 0.97, 0], [`calf_${s}`, `thigh_${s}`, 0.11 * k, 0.54, 0], [`foot_${s}`, `calf_${s}`, 0.11 * k, 0.1, 0],
      [`upperarm_${s}`, 'spine_03', 0.21 * k, 1.45, 0], [`lowerarm_${s}`, `upperarm_${s}`, 0.46 * k, 1.45, 0], [`hand_${s}`, `lowerarm_${s}`, 0.7 * k, 1.45, 0],
      [`sleeve_${s}`, `upperarm_${s}`, 0.21 * k, 1.45, 0], [`cuff_${s}`, `lowerarm_${s}`, 0.21 * k, 1.45, 0],
      [`skirt_front_${s}`, `thigh_${s}`, 0.11 * k, 0.97, 0], [`skirt_back_${s}`, `thigh_${s}`, 0.11 * k, 0.97, 0],
      [`hem_front_${s}`, `skirt_front_${s}`, 0.11 * k, 0.54, 0], [`hem_back_${s}`, `skirt_back_${s}`, 0.11 * k, 0.54, 0],
    ]
  }),
  ['cloak', 'spine_03', 0, 1.45, -0.1],
]
function body(): { figure: Figure; bones: Map<string, THREE.Bone>; rig: SecondaryRig; coat: THREE.SkinnedMesh; trim: THREE.SkinnedMesh; skin: THREE.SkinnedMesh } {
  const bones = new Map<string, THREE.Bone>()
  const place = new Map(LIST.map(([n, , x, y, z]) => [n, new THREE.Vector3(x, y, z)]))
  for (const [name, up] of LIST) {
    const b = new THREE.Bone()
    b.name = name
    bones.set(name, b)
    b.position.copy(place.get(name)!)
    if (up) {
      b.position.sub(place.get(up)!)
      bones.get(up)!.add(b)
    }
  }
  const holder = new THREE.Group()
  const root = new THREE.Group()
  holder.add(root)
  root.add(bones.get('root')!)
  holder.updateMatrixWorld(true)
  const skeleton = new THREE.Skeleton([...bones.values()])
  const mesh = (name: string): THREE.SkinnedMesh => {
    const g = pleats()
    const n = g.attributes.position.count
    const hem = [...bones.keys()].indexOf('hem_back_l')
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: n * 4 }, () => hem), 4))
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4))
    const m = new THREE.SkinnedMesh(g, new THREE.MeshPhysicalMaterial({ name }))
    root.add(m)
    m.bind(skeleton, new THREE.Matrix4())
    return m
  }
  const [coat, trim, skin] = ['coat', 'trim', 'skin'].map(mesh)
  const figure: Figure = { root, lod: { level: 0, parts: () => [coat, trim, skin].map((m) => ({ mesh: m, geo: m.geometry })) } }
  return { figure, bones, rig: SecondaryRig.find(root, 'stone')!, coat, trim, skin }
}
const CALM = { x: 0, z: 0 }

// dressed and undressed: only cloth is touched, and nothing stays
{
  const { figure, bones, rig, coat, trim, skin } = body()
  const pose = (): string => JSON.stringify([...bones.values()].map((b) => [...b.quaternion.toArray(), ...b.position.toArray()].map((x) => +x.toFixed(9))))
  const at = pose()
  const mats = [coat, trim, skin].map((m) => m.material as THREE.Material)
  const was = mats.map((m) => m.onBeforeCompile)
  const robe = new HeroRobe(figure, 'tide')
  robe.dress(new THREE.Texture())
  assert.deepEqual(mats.map(isWoven), [true, true, false])
  assert.deepEqual([coat, trim, skin].map((m) => !!m.geometry.attributes[SHAPE]), [true, false, false])
  assert.equal(coat.geometry.attributes[SHAPE].getZ(0), 1, 'a hem hangs loose')
  // two in the same clothes share the shape
  const twin = new HeroRobe(figure, 'tide')
  twin.dress(new THREE.Texture())
  const holder = figure.root.parent!
  for (let f = 0; f < 90; f++) {
    holder.position.x += 0.1
    holder.updateMatrixWorld(true)
    robe.move(rig, 1 / 60, { x: 3, z: 1 })
  }
  assert.ok(robe.info().bones >= 13, `${robe.info().bones} bones`)
  assert.notEqual(pose(), at)
  robe.undress()
  assert.equal(pose(), at, 'every bone is back')
  assert.ok(coat.geometry.attributes[SHAPE], 'the other one still has it on')
  twin.undress()
  assert.ok(!coat.geometry.attributes[SHAPE])
  assert.deepEqual(mats.map((m) => m.onBeforeCompile), was)
}

/** Runs a body about for `seconds` and tells what its cloth did. `go(t)`: speed (m/s), yaw, arm swing, leg swing. */
function runs(seconds: number, go: (t: number) => { v?: number; yaw?: number; arm?: number; leg?: number }, wind: (t: number) => { x: number; z: number } = () => CALM, fps = 60) {
  const { figure, bones, rig } = body()
  const holder = figure.root.parent!
  const robe = new HeroRobe(figure, 'stone')
  const seen: { hem: number; sleeve: number; cloak: number; deep: number; t: number }[] = []
  const line = new THREE.Line3()
  const p = new THREE.Vector3()
  const to = new THREE.Vector3()
  for (let f = 1; f <= seconds * fps; f++) {
    const t = f / fps
    const { v = 0, yaw = 0, arm = 0, leg = 0 } = go(t)
    holder.rotation.y = yaw
    holder.position.x += (Math.sin(yaw) * v) / fps
    holder.position.z += (Math.cos(yaw) * v) / fps
    for (const [s, k] of [['l', 1], ['r', -1]] as const) {
      bones.get(`upperarm_${s}`)!.rotation.set(arm * k, 0, -1.2 * k)
      bones.get(`thigh_${s}`)!.rotation.x = leg * k
    }
    holder.updateMatrixWorld(true)
    robe.move(rig, 1 / fps, wind(t))
    holder.updateMatrixWorld(true)
    // the end of every panel's hem against both legs
    let deep = 0
    for (const n of ['front', 'back']) for (const s of ['l', 'r']) {
      const k = s === 'l' ? 1 : -1
      const hem = bones.get(`hem_${n}_${s}`)!
      p.set(0.03 * k, -0.12, n === 'front' ? 0.12 : -0.16).applyMatrix4(hem.matrixWorld)
      for (const q of ['l', 'r']) {
        line.start.setFromMatrixPosition(bones.get(`calf_${q}`)!.matrixWorld)
        line.end.setFromMatrixPosition(bones.get(`foot_${q}`)!.matrixWorld)
        deep = Math.max(deep, 0.06 - line.closestPointToPoint(p, true, to).distanceTo(p))
      }
    }
    const i = robe.info()
    const off = (n: string): number => Math.max(...i.swings.filter((x) => x.name.startsWith(n)).map((x) => x.off))
    const turn = (n: string): number => Math.max(...i.sleeves.filter((x) => x.name.startsWith(n)).map((x) => Math.hypot(x.out, x.side)))
    seen.push({ t, hem: off('hem_back'), sleeve: turn('sleeve'), cloak: turn('cloak'), deep })
  }
  const most = (k: 'hem' | 'sleeve' | 'cloak' | 'deep', from = 0, till = Infinity): number => Math.max(...seen.filter((x) => x.t >= from && x.t < till).map((x) => x[k]))
  return { seen, most }
}
// wind: a gentle flutter
{
  const still = runs(3, () => ({}))
  const breeze = runs(3, () => ({}), (t) => ({ x: 2 + Math.sin(t), z: 1 }))
  assert.ok(breeze.most('hem', 1) > still.most('hem', 1) && breeze.most('hem') < 0.12, `gentle: ${breeze.most('hem')}`)
  assert.ok(breeze.most('sleeve') > 0.005 && breeze.most('sleeve') < 0.15, `sleeves too: ${breeze.most('sleeve')}`)
  assert.ok(breeze.most('cloak') > still.most('cloak'), 'and the cloak')
}
// a stride sways the hem, a stop lets it come home, a turn drags it; never into a leg, at any frame rate
{
  const stride = (t: number) => (t < 2 ? { v: 5, arm: Math.sin(t * 9) * 0.6, leg: Math.sin(t * 9) * 0.7 } : {})
  for (const fps of [30, 60, 120]) {
    const r = runs(4, stride, undefined, fps)
    assert.ok(r.most('hem', 0.3, 2) > 0.05 && r.most('hem') < 0.4, `${fps}: sways ${r.most('hem')}`)
    assert.ok(r.most('hem', 3.4) < 0.03, `${fps}: and hangs still again ${r.most('hem', 3.4)}`)
    assert.ok(r.most('sleeve', 0.3, 2) > 0.02 && r.most('sleeve') <= 0.25, `${fps}: sleeves ${r.most('sleeve')}`)
    assert.ok(r.most('deep') < 0.01, `${fps}: clear of the legs ${r.most('deep')}`)
  }
  const turn = runs(1.5, (t) => ({ yaw: Math.min(1, t / 0.3) * 2.5 }))
  assert.ok(turn.most('hem', 0, 0.6) > 0.03, `drags in a turn: ${turn.most('hem')}`)
}

// ---- the plugin: who is met, and what is given back
{
  const protos = () => [BaseHero.prototype.update, BaseHero.prototype.dispose, CharacterFlair.prototype.body, SecondaryRig.prototype.update]
  const before = protos()
  let swung = 0
  // (a body posed by a stand-in for the game's own step, which ends with the rig as theirs do)
  const real = CharacterFlair.prototype.body
  let rig: SecondaryRig
  CharacterFlair.prototype.body = function (_cap, _el, dt) { rig.update(dt, CALM) }
  const swing = SecondaryRig.prototype.update
  SecondaryRig.prototype.update = function (dt, wind) {
    swung++
    swing.call(this, dt, wind)
  }
  const stub = protos()
  const ctx = { mode: 'duel', player: () => ({ x: 4, y: 0, z: 2, yaw: 0, hp: 1, maxHp: 1 }), hook: () => ({ tier: 'high' }) } as unknown as FeatureContext
  const off = plugin.mount!(ctx) as () => void
  const me = body()
  const foe = body()
  // (as in a match: the group that is moved is the next but one)
  for (const b of [me, foe]) b.figure.root.parent!.add(new THREE.Group().add(b.figure.root))
  const [mine, theirsAt] = [me, foe].map((b) => b.figure.root.parent!.parent!)
  mine.position.set(4, 1, 2)
  theirsAt.position.set(6, 1, 2)
  const pose = (b: typeof me): void => {
    rig = b.rig
    b.figure.root.parent!.parent!.updateMatrixWorld(true)
    CharacterFlair.prototype.body.call({} as CharacterFlair, b.figure as never, 'water', 1 / 60, {} as never, 0)
  }
  plugin.update!(ctx, 1 / 60)
  pose(foe)
  assert.equal(swung, 1, 'the foe keeps what they had')
  pose(me)
  assert.equal(swung, 1, 'nothing swings twice on the player')
  assert.deepEqual([...plugin.cloth!.robes.values()].map((r) => r.faction), ['tide'])
  assert.ok(isWoven(me.coat.material as THREE.Material) && !isWoven(foe.coat.material as THREE.Material))
  // another screen: back to the pool in their own clothes
  plugin.onModeChange!(ctx, 'menu')
  assert.ok(!isWoven(me.coat.material as THREE.Material) && plugin.cloth!.robes.size === 0)
  pose(me)
  assert.ok(isWoven(me.coat.material as THREE.Material))
  // somebody wraps it after us and stays
  const ours = SecondaryRig.prototype.update
  const theirs = (SecondaryRig.prototype.update = function (dt, wind) { ours.call(this, dt, wind) })
  off()
  assert.equal(plugin.cloth, null)
  assert.ok(!isWoven(me.coat.material as THREE.Material) && !me.coat.geometry.attributes[SHAPE])
  assert.equal(SecondaryRig.prototype.update, theirs)
  pose(me)
  assert.ok(swung === 2 && !isWoven(me.coat.material as THREE.Material), 'ours only passes on')
  SecondaryRig.prototype.update = stub[3] as typeof swing
  assert.deepEqual(protos(), stub, 'every method is given back')
  SecondaryRig.prototype.update = swing
  CharacterFlair.prototype.body = real
  assert.deepEqual(protos(), before)
}
console.log('hero-cloth-folds-physics: ok')
