// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-facial-expressions/hero-facial-expressions.test.ts
// The face's shapes on all fifteen exported fighters as the game sculpts them, its clock, the vertices of one hero over a
// shared body, and the plugin on stand-in heroes. What it looks like: lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { disposePortraitMaps } from '../../art/astra-3d/portrait.ts'
import { BaseHero } from '../../bases/hero/index.ts'
import { CaptainAnimator, CaptainLod, makeCaptainState, type CaptainState } from '../../game/captain.ts'
import { sculptHero } from '../../game/hero-face.ts'
import { reader, splitGlb } from '../../game/motion-glb.ts'
import type { FeatureContext } from '../types.ts'
import { CHANNELS, applyMorphs, buildMorphs, measureFace, restWeights, sourceOf, type Weights } from './face-shape.ts'
import { HeroFace, rememberParts } from './hero-face.ts'
import { FACE, FaceClock, MOOD, NO_CUE, type Mood } from './mood.ts'
import plugin, { createHeroFacialExpressions } from './register.ts'

type Head = THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(p: URL): Uint8Array } } }).process.getBuiltinModule('node:fs')

function headOf(name: string): Head[] {
  const bytes = fs.readFileSync(new URL(`../../../public/models/forge/fighters/${name}.glb`, import.meta.url))
  const { json, bin } = splitGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
  const data = reader(json, bin)
  const scene = new THREE.Group()
  scene.name = name
  const out: Head[] = []
  for (const node of json.nodes!) {
    if (!node.name || !/^(Skin|Eyes|Brows|Lashes|Hood|HoodTrim)$/.test(node.name)) continue
    const prim = json.meshes![node.mesh!].primitives[0]
    const g = new THREE.BufferGeometry()
    for (const [key, attribute] of [['POSITION', 'position'], ['NORMAL', 'normal'], ['TEXCOORD_0', 'uv'], ['COLOR_0', 'color']] as const) {
      if (!(key in prim.attributes)) continue
      const arr = data(prim.attributes[key])
      g.setAttribute(attribute, new THREE.BufferAttribute(arr, arr.length / json.accessors![prim.attributes[key]].count))
    }
    g.setIndex(Array.from(data(prim.indices!)))
    const mesh = new THREE.SkinnedMesh(g, new THREE.MeshPhysicalMaterial()) as Head
    mesh.name = node.name
    g.userData.parts = { names: [node.name], of: new Uint8Array(g.getAttribute('position').count) }
    scene.add(mesh)
    out.push(mesh)
  }
  sculptHero(scene)
  return out
}

/** The mood as the clock ends up showing it, with the eyes straight ahead. */
const moodWeights = (m: Mood, more: Partial<Weights> = {}): Weights => ({ ...restWeights(), ...MOOD[m], ...more })

/** Where the lips of each head meet, below the line of the eyes (mm, read off the models). */
const LIPS: Record<string, number> = { earth: -75.8, stone: -69, air: -67.5, water: -70.5, fire: -69 }

// ---- the shapes, on every head the game has
let first: Head[] = []
let slowest = 0
for (const fighter of ['earth', 'stone', 'air', 'water', 'fire']) for (const outfit of ['', '_battlegear', '_samurai']) {
  const name = fighter + outfit
  const meshes = headOf(name)
  if (!first.length) first = meshes
  const faces = meshes.filter((m) => !m.name.startsWith('Hood')).map((mesh) => ({ mesh, source: sourceOf(mesh.geometry, mesh.geometry.userData.parts)! }))
  const t0 = performance.now()
  const marks = measureFace(faces.map((f) => f.source))
  assert.ok(marks, `${name}: a face is found`)
  const shaped = faces.map((f) => ({ ...f, morphs: buildMorphs(marks!, f.source) }))
  slowest = Math.max(slowest, performance.now() - t0)
  assert.ok(Math.abs(marks!.mouth - LIPS[fighter]) < 1.5, `${name}: the mouth is where the lips meet (${marks!.mouth.toFixed(1)})`)

  const wear = (w: Weights): Map<string, THREE.BufferGeometry> => new Map(shaped.map(({ mesh, source, morphs }) => {
    const base = Float32Array.from(source.position)
    const baseN = Float32Array.from(mesh.geometry.getAttribute('normal').array)
    const to = base.slice()
    const toN = baseN.slice()
    applyMorphs(morphs, w, base, baseN, to, toN)
    let most = 0
    for (let i = 0; i < to.length; i += 3) {
      assert.ok(Number.isFinite(to[i] + to[i + 1] + to[i + 2] + toN[i] + toN[i + 1] + toN[i + 2]), `${name}: numbers`)
      const d = Math.hypot(to[i] - base[i], to[i + 1] - base[i + 1], to[i + 2] - base[i + 2])
      if (d === 0) continue
      most = Math.max(most, d)
      assert.ok(Math.abs(base[i]) < 0.1 && base[i + 1] > marks!.eye - 0.13 && base[i + 2] > 0, `${name}: only the face moves`)
    }
    assert.ok(most < 0.02, `${name} ${mesh.name}: ${most}`)
    const g = mesh.geometry.clone()
    g.setAttribute('position', new THREE.BufferAttribute(to, 3))
    return [mesh.name, g] as const
  }))
  /** How much of the eyes can be seen from in front, a little above and a little below (rays that meet an eye first). */
  const seen = (g: Map<string, THREE.BufferGeometry>, tilts = [0]): number => {
    const skin = new MeshBVH(g.get('Skin')!)
    const eyes = new MeshBVH(g.get('Eyes')!)
    let n = 0
    for (const e of marks!.eyes) for (const tilt of tilts) for (let x = -20; x <= 20; x++) for (let y = -9; y <= 9; y += 0.5) {
      const dir = new THREE.Vector3(0, tilt, -1).normalize()
      const from = new THREE.Vector3((e.x + x) / 1000, marks!.eye + y / 1000, 0.08).addScaledVector(dir, -0.12)
      const hit = eyes.raycastFirst(new THREE.Ray(from, dir), THREE.DoubleSide)
      if (hit && hit.distance < (skin.raycastFirst(new THREE.Ray(from, dir), THREE.DoubleSide)?.distance ?? Infinity)) n++
    }
    return n
  }
  const open = seen(wear(restWeights()))
  const share = (w: Weights): number => seen(wear(w)) / open
  const shut = seen(wear(moodWeights('out')), [0, -0.3, 0.3])
  const half = share({ ...restWeights(), lid: 0.5 })
  const set = share(moodWeights('focus'))
  const calm = share(moodWeights('calm'))
  console.log(name, 'open', open, 'shut', shut, 'half', half.toFixed(2), 'calm', calm.toFixed(2), 'focus', set.toFixed(2), 'flinch', share(moodWeights('flinch')).toFixed(2), `${(performance.now() - t0).toFixed(0)}ms`)
  assert.ok(open > 200, `${name}: the eyes are open`)
  // (a single ray at the inner corner, half a millimetre, is let by)
  assert.ok(shut <= 2, `${name}: nothing of an eye shows through shut lids (${shut})`)
  assert.ok(half > 0.2 && half < 0.75, `${name}: half way is half way (${half})`)
  assert.ok(calm > 0.85 && set > 0.6 && set < 0.92, `${name}: calm ${calm}, focused ${set}`)

  // no skin comes through the hood, whatever the face does
  const hoods = meshes.filter((m) => m.name.startsWith('Hood'))
  if (hoods.length) for (const w of [moodWeights('calm', { lid: 1 }), moodWeights('focus'), moodWeights('flinch'), moodWeights('smirk'), moodWeights('smirk', { smileL: 1 })]) {
    const skin = new MeshBVH(wear(w).get('Skin')!)
    for (const hood of hoods) {
      hood.geometry.boundsTree ??= new MeshBVH(hood.geometry)
      assert.ok(!skin.intersectsGeometry(hood.geometry, new THREE.Matrix4()), `${name}: skin clear of ${hood.name}`)
    }
  }
}
console.log(`shapes worked out in ${slowest.toFixed(0)} ms at most`)

// ---- each channel does what it is called
{
  const sources = first.filter((m) => !m.name.startsWith('Hood')).map((m) => sourceOf(m.geometry, m.geometry.userData.parts)!)
  const marks = measureFace(sources)!
  const mean = (part: 'Skin' | 'Brows' | 'Eyes', c: (typeof CHANNELS)[number], k: number, where: (x: number, y: number) => boolean): number => {
    const s = sources.find((q) => q.has(part))!
    const m = buildMorphs(marks, s)[c]
    let sum = 0
    let n = 0
    for (const [j, i] of (m ? [...m.verts].entries() : []))
      if (where(s.position[i * 3] * 1000, (s.position[i * 3 + 1] - marks.eye) * 1000)) { sum += m!.move[j * 3 + k]; n++ }
    return n ? (sum / n) * 1000 : 0
  }
  assert.ok(mean('Brows', 'knit', 1, (x) => Math.abs(x) < 25) < -1, 'a frown lowers the inner brows')
  assert.ok(mean('Brows', 'knit', 0, (x) => x > 0 && x < 25) < -0.4 && mean('Brows', 'knit', 0, (x) => x < 0 && x > -25) > 0.4, 'and draws them together')
  assert.ok(mean('Brows', 'inner', 1, (x) => Math.abs(x) < 20) > 1, 'pain lifts them')
  const corner = (s: number) => (x: number, y: number): boolean => Math.abs(x - s * 25) < 5 && Math.abs(y - marks.mouth) < 5
  assert.ok(mean('Skin', 'smileL', 1, corner(1)) > 1.2 && mean('Skin', 'smileL', 1, corner(-1)) < 0.05, 'the left corner is the left one')
  assert.ok(mean('Skin', 'smileR', 1, corner(-1)) > 1.2 && mean('Skin', 'smileR', 1, corner(1)) < 0.05)
  // an eye turns as a ball does: its front goes one way, and nothing of it leaves the socket
  assert.ok(mean('Eyes', 'yaw', 0, () => true) > 0 && mean('Eyes', 'pitch', 1, () => true) > 0, 'to their left, and up')
  // samurai heads and anything else are left alone
  assert.equal(sourceOf(new THREE.BoxGeometry(), undefined), null)
  assert.equal(measureFace([{ position: [0, 0, 0], index: [], part: () => 'Skin', has: () => true }]), null)
}

// ---- the clock
const DT = 1 / 60
const body = (more: Partial<CaptainState> = {}): CaptainState => ({ ...makeCaptainState(), ...more })
{
  const c = new FaceClock(7)
  const s = body()
  const starts: number[] = []
  let was = 0
  let lid = c.step(DT, s).lid
  let fastest = 0
  const turns = [0, 0]
  let still = 0
  for (let t = 0; t < 240; t += DT) {
    const w = c.step(DT, s)
    if (c.blinks > was) starts.push(t)
    was = c.blinks
    fastest = Math.max(fastest, Math.abs(w.lid - lid))
    lid = w.lid
    turns[0] = Math.max(turns[0], Math.abs(w.yaw))
    turns[1] = Math.max(turns[1], Math.abs(w.pitch))
    if (Math.hypot(w.yaw, w.pitch) < 1e-6) still++
    for (const k of CHANNELS) assert.ok(Number.isFinite(w[k]) && Math.abs(w[k]) <= 1.001, k)
  }
  const gaps = starts.slice(1).map((t, i) => t - starts[i])
  assert.ok(gaps.length > 40 && Math.min(...gaps) >= 3 && Math.max(...gaps) <= 5.4, `blinks ${Math.min(...gaps).toFixed(2)}-${Math.max(...gaps).toFixed(2)} s apart`)
  assert.ok(fastest > 0.1 && fastest < 0.4, `lids close over several pictures (${fastest.toFixed(2)})`)
  assert.ok(turns[0] > 0.03 && turns[0] < 0.07 && turns[1] < 0.04 && still < 5, 'eyes wander a little, and never stand still')
  assert.equal(c.mood, 'calm')
  const twin = (seed: number): number[] => { const f = new FaceClock(seed); return Array.from({ length: 600 }, () => f.step(DT, s).lid) }
  assert.deepEqual(twin(3), twin(3))
  assert.ok(twin(3).join() !== twin(4).join(), 'no two blink together')
  for (const dt of [0, -1, NaN]) assert.equal(c.step(dt, s), c.weights)
}
{
  const c = new FaceClock(1)
  const run = (s: CaptainState, seconds: number, cue = NO_CUE): Weights => {
    for (let t = 0; t < seconds; t += DT) c.step(DT, s, cue)
    return c.weights
  }
  assert.ok(run(body(), 3).knit < -0.15 && c.weights.smileL > 0.1, 'at ease')
  for (const act of [{ comboStep: 0 }, { cast: 'jet' }, { blocking: true }, { charging: true }, { foeDist: 4 }] as const) {
    const w = run(body(act), 1)
    assert.ok(c.mood === 'focus' && w.knit > 0.85 && w.jaw > 0.9 && w.press > 0.5, `set: ${Object.keys(act)[0]}`)
    run(body(), 5)
    assert.equal(c.mood, 'calm', 'and lets go again')
  }
  run(body({ foeDist: 4 }), 1)
  const blinks = c.blinks
  const w = run(body({ foeDist: 4, hits: 1 }), 0.12)
  assert.ok(c.mood === 'flinch' && w.stretch > 0.8 && w.lid > 0.6, 'a blow: eyes shut, mouth drawn')
  assert.ok(c.blinks === blinks + 1)
  run(body({ foeDist: 4, hits: 1 }), 0.8)
  assert.ok(c.mood === 'focus' && c.weights.stretch < 0.02, 'over in a moment')
  run(body({ hits: 1 }), 0.05, { won: false, fight: false, blows: 1 })
  assert.equal(c.mood, 'flinch', 'a blow in the raid')
  const won = run(body({ hits: 1 }), 3, { won: true, fight: false, blows: 1 })
  assert.ok(c.mood === 'smirk' && won.smileR > 0.9 && won.smileL < 0.35, 'one corner of the mouth')
  assert.ok(run(body({ alive: false }), 1).lid > 0.99, 'felled: eyes shut')
  const fresh = new FaceClock(2)
  fresh.step(DT, body({ hits: 9 }))
  assert.equal(fresh.mood, 'calm', 'blows from before are not theirs')
}

// ---- one hero's vertices over a body others share
/** What the game makes of a head: a mesh a material, brows and lashes in the hair's. */
function shared(): THREE.Group {
  const root = new THREE.Group()
  for (const m of first.filter((x) => !x.name.startsWith('Hood'))) {
    const mesh = new THREE.SkinnedMesh(m.geometry, m.material.clone())
    mesh.name = m.name
    root.add(mesh)
  }
  return root
}
const shown = (root: THREE.Object3D): THREE.BufferGeometry[] => root.children.map((m) => (m as THREE.Mesh).geometry)
{
  const root = shared()
  const own = shown(root)
  const kept = own.map((g) => Float32Array.from(g.getAttribute('position').array))
  const wet = (root.getObjectByName('Eyes') as Head).material
  const dry = { c: wet.clearcoat, r: wet.clearcoatRoughness }
  const versions = root.children.map((m) => ((m as Head).material).version)
  const f = HeroFace.find(root)!
  assert.ok(wet.clearcoat > dry.c && wet.clearcoatRoughness < dry.r, 'a sharper light on the cornea')
  let gone = 0
  for (const g of own) g.addEventListener('dispose', () => gone++)
  f.update(DT, body())
  const mine = shown(root)
  assert.ok(mine.every((g, i) => g !== own[i] && g.index === own[i].index && g.getAttribute('uv') === own[i].getAttribute('uv') && g.getAttribute('position') !== own[i].getAttribute('position')))
  f.update(DT, body())
  assert.ok(shown(root).every((g, i) => g === mine[i]), 'the same one each frame')
  // another level of detail comes, and the first one again
  const skin = root.getObjectByName('Skin') as Head
  const far = own[0].clone()
  far.userData = own[0].userData
  skin.geometry = far
  f.update(DT, body())
  assert.ok(skin.geometry !== far && skin.geometry.index === far.index && skin.geometry.getAttribute('position') === mine[0].getAttribute('position'))
  skin.geometry = own[0]
  f.update(DT, body())
  assert.equal(skin.geometry, mine[0])
  assert.ok(own.every((g, i) => kept[i].every((v, k) => v === g.getAttribute('position').array[k])), 'the shared head is never written')
  assert.ok(root.children.every((m, i) => (m as Head).material.version === versions[i]), 'no material is compiled again')
  // a lid that comes out leaves the baked shadow behind, on this hero alone
  const shade = (g: THREE.BufferGeometry): number => Array.from(g.getAttribute('color').array).reduce((a, b) => a + b, 0)
  const dark = shade(own[0])
  f.update(1, body({ alive: false }))
  assert.ok(shade(skin.geometry) > dark + 5 && shade(own[0]) === dark && skin.geometry.getAttribute('color').itemSize === own[0].getAttribute('color').itemSize)
  f.dispose()
  assert.deepEqual(shown(root), own)
  assert.ok(gone === 0 && mine.every((g) => !g.index && !g.getAttribute('uv')), 'what others draw with stays on the card')
  assert.ok(wet.clearcoat === dry.c && wet.clearcoatRoughness === dry.r)
  assert.equal(HeroFace.find(new THREE.Group()), null)

  // met from far off, with hardly a triangle left round the eyes (as in a match): measured on the full detail all the same
  const away = new THREE.Group()
  for (const m of first.filter((x) => !x.name.startsWith('Hood'))) {
    const full = m.geometry.clone()
    full.userData = m.geometry.userData
    const coarse = new THREE.BufferGeometry()
    for (const name in full.attributes) coarse.setAttribute(name, full.attributes[name])
    coarse.setIndex([0, 1, 2])
    coarse.userData = full.userData
    rememberParts(full)
    away.add(Object.assign(new THREE.SkinnedMesh(coarse, m.material.clone()), { name: m.name }))
  }
  const farFace = HeroFace.find(away)
  assert.ok(farFace && farFace.info.meshes === 4, 'a face at any level of detail')
  farFace!.dispose()
}

// ---- the plugin
assert.ok(plugin.id === 'hero-facial-expressions' && plugin.label && plugin.mount && plugin.update)
{
  const h = BaseHero.prototype
  const a = CaptainAnimator.prototype
  const l = CaptainLod.prototype
  const real = [h.update, h.dispose, a.update, l.set]
  // (nothing of a stand-in is posed)
  let posed = 0
  h.update = function () { posed++ }
  h.dispose = function () {}
  a.update = function () { posed++ }
  const before = [h.update, h.dispose, a.update, l.set]
  const scene = new THREE.Scene()
  const g = { mode: 'city', raid: null as { phase: string; player: number } | null, victory: false, player: { x: 0, y: 0, z: 0, yaw: 0, hp: 1, maxHp: 1 } }
  const ctx = {
    scene, get mode() { return g.mode }, paused: false, phase: 'play', player: () => g.player,
    hook: (n: string) => (n === 'cityRaid' ? g.raid && { report: () => g.raid } : { me: { kind: 'victory', phase: g.victory ? 'hold' : 'rest' } }),
  } as unknown as FeatureContext
  const feature = createHeroFacialExpressions()
  const stop = feature.mount!(ctx) as () => void
  const makeHero = (parent: THREE.Object3D | null): BaseHero => {
    const root = new THREE.Group()
    const cap = shared()
    root.add(cap)
    parent?.add(root)
    const lod = { parts: () => cap.children.map((m) => ({ mesh: m, geo: (m as THREE.Mesh).geometry })) }
    return Object.assign(Object.create(h) as BaseHero, { root, captain: { root: cap, lod, animator: {} }, state: makeCaptainState() })
  }
  const run = (who: { update(): void }, seconds: number): void => {
    for (let t = 0; t < seconds; t += DT) {
      feature.update!(ctx, DT)
      who.update()
    }
  }
  const yard = new THREE.Scene()
  const hero = makeHero(yard)
  const walk = { update: () => hero.update(DT) }
  run(walk, 1)
  assert.ok(posed > 0 && feature.faces.length === 1 && feature.faces[0].clock.mood === 'calm')
  g.raid = { phase: 'wave', player: 1 }
  run(walk, 1)
  assert.equal(feature.faces[0].clock.mood, 'focus')
  g.raid.player = 0.8
  run(walk, 0.3)
  assert.equal(feature.faces[0].clock.mood, 'flinch')
  g.raid.phase = 'held'
  run(walk, 1)
  assert.equal(feature.faces[0].clock.mood, 'smirk')
  g.raid = null
  // keepers with an `update` of their own, and bodies that are only baked, have none
  const keeper = makeHero(yard)
  Object.assign(keeper.captain.animator, { update() {} })
  keeper.update(DT)
  makeHero(null).update(DT)
  assert.equal(feature.faces.length, 1)
  hero.dispose()
  assert.equal(feature.faces.length, 0)

  // a match: the player's body and nobody else's
  g.mode = 'trial2'
  feature.onModeChange!(ctx, g.mode)
  const fighter = (x: number): { animator: CaptainAnimator; place: THREE.Group } => {
    const place = new THREE.Group()
    place.position.x = x
    const root = shared()
    place.add(root)
    scene.add(place)
    place.updateMatrixWorld(true)
    return { animator: Object.assign(Object.create(a) as CaptainAnimator, { root }), place }
  }
  const me = fighter(0.1)
  const foe = fighter(2)
  const s = body({ foeDist: 2 })
  const fight = { update() { foe.animator.update(DT, s); me.animator.update(DT, s) } }
  run(fight, 1)
  assert.ok(feature.faces.length === 1 && feature.faces[0].root === me.place.children[0] && feature.faces[0].clock.mood === 'focus')
  // a light blow: only the health tells of it; a burn is none
  g.player.hp = 0.99
  run(fight, 0.1)
  assert.equal(feature.faces[0].clock.mood, 'focus')
  g.player.hp = 0.95
  run(fight, 0.1)
  assert.equal(feature.faces[0].clock.mood, 'flinch')
  run(fight, 1)
  assert.equal(feature.faces[0].clock.mood, 'focus')
  g.victory = true
  run(fight, 1)
  assert.equal(feature.faces[0].clock.mood, 'smirk')
  // another body for the player (a change of clothes)
  me.place.position.x = 9
  me.place.updateMatrixWorld(true)
  foe.place.position.x = 0
  foe.place.updateMatrixWorld(true)
  run(fight, 1)
  assert.ok(feature.faces.length === 1 && feature.faces[0].root === foe.place.children[0])
  stop()
  assert.equal(feature.faces.length, 0)
  assert.deepEqual([h.update, h.dispose, a.update, l.set].map((x, i) => x === before[i]), [true, true, true, true], 'everything as it was')
  ;[h.update, h.dispose, a.update, l.set] = real as [typeof h.update, typeof h.dispose, typeof a.update, typeof l.set]
}
assert.ok(FACE.blink.least === 3 && FACE.blink.most === 5)
disposePortraitMaps()
console.log('hero facial expressions: ok')
