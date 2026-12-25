// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-grade-npcs/hero-grade-npcs.test.ts
// The fighters' real files, fitted to the townsfolk's real skeleton: whole people, on their feet, within the budget; and that
// shapes are shared, freed and given back. What it looks like in the running game is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createLivingCitizensSystem, starterCitizenWaypoints } from '../../bases/city-details/living-citizens/index.ts'
import { BONES } from '../../bases/city-details/living-citizens/rig.ts'
import { SLOT } from '../../bases/city-details/living-citizens/look.ts'
import { CITIZEN_ROLES } from '../../bases/city-details/living-citizens/types.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { STARTER_OUTFITS } from '../../bases/hero/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import type { Captain } from '../../game/captain.ts'
import { reader, splitGlb } from '../../game/motion-glb.ts'
import type { FeatureContext } from '../types.ts'
import { KIND } from './bake.ts'
import { Dresser } from './dresser.ts'
import { readHero, type Hero, type Piece } from './hero.ts'
import { KEY, addHero, heroUniforms, flatPicture } from './layer.ts'
import { Outfitter } from './outfit.ts'
import plugin, { heroGradeInfo } from './register.ts'
import { simplify, whole } from './simplify.ts'

const fs = (await import('node:fs' as string)) as { readFileSync(p: URL): Uint8Array; readdirSync(p: URL): string[] }

// ---- the plugin: its folder's name, nothing on the page, and no name that belongs to somebody else
assert.equal(plugin.id, 'hero-grade-npcs')
assert.equal(heroGradeInfo(), null)
const theirs = new RegExp(['ava' + 'tar', 'ben' + 'der', '\\bben' + 'd\\b'].join('|'), 'i')
for (const dir of ['./', './lab/']) for (const f of fs.readdirSync(new URL(dir, import.meta.url))) if (/\.(ts|cjs|md|html)$/.test(f)) {
  const text = new TextDecoder().decode(fs.readFileSync(new URL(dir + f, import.meta.url)))
  assert.ok(!theirs.test(text), `${f}: ${theirs.exec(text)?.[0]}`)
  if (dir === './' && f.endsWith('.ts') && !f.endsWith('.test.ts')) assert.ok(!/createElement|innerHTML|addEventListener\('(click|key|pointer)/.test(text), `${f} puts nothing on the page`)
}

// ---- fewer triangles, and no holes: a closed ball stays closed however coarse
{
  const g = new THREE.SphereGeometry(0.1, 48, 32), n = g.attributes.position.count
  const ball: Piece = { part: 'Ball', stuff: 'coat', count: n, pos: g.attributes.position.array as Float32Array, nor: g.attributes.normal.array as Float32Array, uv: g.attributes.uv.array as Float32Array, open: new Float32Array(n).fill(1), bones: Array.from({ length: n }, () => [['pelvis', 1]]), index: Uint32Array.from(g.index!.array) }
  assert.equal(whole(ball).index.length, ball.index.length)
  let last = Infinity
  for (const cell of [0.01, 0.02, 0.04]) {
    const s = simplify(ball, cell), edges = new Map<string, number>()
    assert.ok(s.index.length < last && s.index.length > 30, `${cell}`)
    last = s.index.length
    for (let i = 0; i < s.index.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const k = [s.at[s.index[i + a]], s.at[s.index[i + b]]].sort((x, y) => x - y).join()
      edges.set(k, (edges.get(k) ?? 0) + 1)
    }
    assert.ok([...edges.values()].every((c) => c % 2 === 0), `${cell}: closed`)
  }
  assert.equal(simplify(ball, 0.4).index.length, 0, 'what is much smaller than the grain goes')
}

// ---- the fighters' files as the game would hand them over
const heroes = new Map<FactionId, Hero>()
for (const faction of FACTION_IDS) {
  const bytes = fs.readFileSync(new URL(`../../../public/models/forge/fighters/${STARTER_OUTFITS[faction].fighter}.glb`, import.meta.url))
  const { json, bin } = splitGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer), read = reader(json, bin)
  const j = json as unknown as { nodes: { name?: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; mesh?: number; skin?: number }[]; skins: { joints: number[]; inverseBindMatrices: number }[]; materials: { name: string }[]; meshes: { name: string; primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[] }
  const nodes = j.nodes.map((n) => {
    const o = new THREE.Bone()
    o.name = n.name ?? ''
    if (n.translation) o.position.fromArray(n.translation)
    if (n.rotation) o.quaternion.fromArray(n.rotation)
    if (n.scale) o.scale.fromArray(n.scale)
    return o
  })
  j.nodes.forEach((n, i) => n.children?.forEach((c) => nodes[i].add(nodes[c])))
  const root = new THREE.Group()
  for (const o of nodes) if (!o.parent) root.add(o)
  root.updateMatrixWorld(true)
  const skeletons = j.skins.map((s) => {
    const back = read(s.inverseBindMatrices)
    return new THREE.Skeleton(s.joints.map((i) => nodes[i]), s.joints.map((_, i) => new THREE.Matrix4().fromArray(back, i * 16)))
  })
  const parts = j.nodes.flatMap((n, i) => n.mesh === undefined ? [] : j.meshes[n.mesh].primitives.map((p) => {
    const geo = new THREE.BufferGeometry()
    for (const [to, from, size] of [['position', 'POSITION', 3], ['normal', 'NORMAL', 3], ['uv', 'TEXCOORD_0', 2], ['color', 'COLOR_0', 4], ['skinIndex', 'JOINTS_0', 4], ['skinWeight', 'WEIGHTS_0', 4]] as const) if (p.attributes[from] !== undefined) geo.setAttribute(to, new THREE.BufferAttribute(read(p.attributes[from]), size))
    geo.setIndex([...read(p.indices)])
    const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ name: j.materials[p.material].name, map: new THREE.Texture() }))
    mesh.name = j.meshes[n.mesh!].name
    nodes[i].add(mesh)
    mesh.bind(skeletons[n.skin ?? 0], new THREE.Matrix4())
    return { mesh, geo }
  }))
  const hero = readHero({ lod: { parts: () => parts } } as unknown as Captain)
  assert.ok(hero, `${faction}: the fighter can be fitted`)
  heroes.set(faction, hero!)
}

// ---- every trade of every city, near, on a phone and from far off
const BUDGET = { high: 30000, low: 21000, far: 7000 } as const
for (const [faction, hero] of heroes) {
  const o = new Outfitter(hero, faction)
  for (const role of CITIZEN_ROLES) for (const fine of ['high', 'low', 'far'] as const) {
    const who = `${faction} ${role} ${fine}`, s = o.dress(role, fine), n = s.position.length / 3, kinds = new Map<number, number>()
    for (const [k, a] of Object.entries(s)) assert.ok(a.every(Number.isFinite), `${who}: ${k} is all numbers`)
    assert.equal(s.normal.length, n * 3)
    assert.ok(s.index.length / 3 < BUDGET[fine] && s.index.length / 3 > 1500, `${who}: ${s.index.length / 3} triangles`)
    assert.ok(s.index.every((i) => i < n))
    const lo = [9, 9, 9], hi = [-9, -9, -9]
    let hands = 0
    for (let i = 0; i < n; i++) {
      kinds.set(s.hero[i * 4], (kinds.get(s.hero[i * 4]) ?? 0) + 1)
      const [a, b, k] = [s.bone[i * 3], s.bone[i * 3 + 1], s.bone[i * 3 + 2]]
      assert.ok(a >= 0 && a < BONES.length && b >= 0 && b < BONES.length && k >= 0 && k <= 1, `${who}: follows bones that are there`)
      assert.ok(Math.abs(Math.hypot(s.normal[i * 3], s.normal[i * 3 + 1], s.normal[i * 3 + 2]) - 1) < 0.02 || s.hero[i * 4] === KIND.dyed, `${who}: normals`)
      // (what is held, a halberd or a hammer, is bigger than a person)
      if (/^prop/.test(BONES[a])) continue
      if (/^hand/.test(BONES[a]) && s.hero[i * 4] === KIND.skin) hands++
      for (let q = 0; q < 3; q++) {
        lo[q] = Math.min(lo[q], s.position[i * 3 + q])
        hi[q] = Math.max(hi[q], s.position[i * 3 + q])
      }
    }
    assert.ok(Math.abs(lo[1]) < 0.02, `${who}: stands on the ground (${lo[1]})`)
    assert.ok(hi[1] > 1.6 && hi[1] < 1.95, `${who}: a grown person (${hi[1]})`)
    assert.ok(hi[0] - lo[0] < 1.15 && hi[2] - lo[2] < 1, `${who}: arms down, nothing sticks out (${hi[0] - lo[0]}, ${hi[2] - lo[2]})`)
    assert.ok((kinds.get(KIND.skin) ?? 0) > 100 && hands > 30, `${who}: a face and hands`)
    if (fine !== 'far') assert.ok(kinds.get(KIND.eyes), `${who}: eyes`)
    const slots = new Set(Array.from({ length: n }, (_, i) => s.part[i * 2]))
    if (role === 'villager') assert.ok(slots.has(SLOT.hoodUp) && slots.has(SLOT.hoodDown), `${who}: hood up or down`)
    if (role === 'guard') assert.ok(slots.has(SLOT.metal) && slots.has(SLOT.outer), `${who}: helm and cloak`)
    if (role === 'smith' || role === 'guard' || role === 'recruit') assert.ok(kinds.get(KIND.own), `${who}: gear of its own colours`)
  }
}

// ---- the layer: every place it needs is in the townsfolk's own shader, and it goes on top of what is there
{
  const at = { v: '#include <project_vertex>', f: '#include <color_fragment>\n#include <normal_fragment_begin>\n#include <normal_fragment_maps>' }
  const sh = { uniforms: {}, vertexShader: at.v, fragmentShader: at.f }, hero = heroes.get('stone')!
  addHero(sh, heroUniforms(hero.pictures, flatPicture(), { skin: [0.3, 0.2, 0.1], hair: [0.1, 0.1, 0.1] }))
  assert.ok(/aHero\.x/.test(sh.vertexShader) && /uHeroEyes, vHeroUv/.test(sh.fragmentShader) && /roughnessFactor = \.16/.test(sh.fragmentShader) && /uHeroSkinN, vHeroUv/.test(sh.fragmentShader))
  assert.equal(Object.keys(sh.uniforms).length, 6)
}

// ---- in a crowd: as many draw calls as before, one shape for every crowd that wears it, freed with the last, given back
{
  const dresser = new Dresser()
  ;(dresser as unknown as { hero(f: FactionId): Hero | null }).hero = (f) => heroes.get(f) ?? null
  const crowd = (): ReturnType<typeof createLivingCitizensSystem> => {
    const s = createLivingCitizensSystem({ faction: 'gale', waypoints: starterCitizenWaypoints(starterBaseLayout('gale', 1)), seed: 1, maxCount: 24, quality: 'low' })
    new THREE.Scene().add(s.group)
    return s
  }
  const meshes = (s: ReturnType<typeof crowd>): THREE.InstancedMesh[] => {
    const all: THREE.InstancedMesh[] = []
    s.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh && /^citizens-(?!anvil|table)/.test(o.name)) all.push(o)
    })
    return all
  }
  const a = crowd(), b = crowd(), was = meshes(a).map((m) => m.geometry), keys = meshes(a).map((m) => (m.material as THREE.Material).customProgramCacheKey())
  const count = meshes(a).length
  dresser.meet(a)
  dresser.meet(b)
  dresser.work(1)
  assert.equal(dresser.info().shapes, 1, 'one new shape a step when asked')
  dresser.work(Infinity)
  assert.equal(meshes(a).length, count)
  assert.equal(dresser.info().meshes, count * 2)
  assert.equal(dresser.info().waiting, 0)
  meshes(a).forEach((m, i) => {
    assert.ok(m.geometry !== was[i] && m.geometry.getAttribute('aHero'), m.name)
    assert.ok(m.geometry.getAttribute('position') === meshes(b)[i].geometry.getAttribute('position'), `${m.name}: one shape for both`)
    assert.ok(m.geometry.getAttribute('aRow') === was[i].getAttribute('aRow'), 'everybody keeps their row')
    assert.ok((m.material as THREE.Material).customProgramCacheKey().endsWith(KEY))
  })
  // (still walks, works and stands, on the ground)
  for (let i = 0; i < 60; i++) a.update(1 / 30, { x: 0, z: 0 })
  const other = meshes(b)[0].geometry
  b.dispose()
  assert.equal(dresser.info().meshes, count)
  assert.equal(other.getAttribute('position'), undefined, 'what the others wear is not freed with it')
  assert.ok(meshes(a)[0].geometry.getAttribute('position'))
  dresser.dispose()
  meshes(a).forEach((m, i) => {
    assert.equal(m.geometry, was[i], 'their own body back')
    assert.equal((m.material as THREE.Material).customProgramCacheKey(), keys[i])
  })
  assert.deepEqual([dresser.info().meshes, dresser.info().shapes], [0, 0])
  a.dispose()
  const c = crowd(), again = new Dresser()
  ;(again as unknown as { hero(f: FactionId): Hero | null }).hero = (f) => heroes.get(f) ?? null
  again.meet(c)
  again.work(Infinity)
  c.dispose()
  assert.deepEqual([again.info().meshes, again.info().shapes], [0, 0], 'nothing is kept once the last crowd has gone')
}

// ---- without a page nothing can be loaded, and nothing breaks
const off = plugin.mount!({} as FeatureContext)
if (typeof off === 'function') off()
assert.equal(heroGradeInfo(), null)
console.log('hero-grade-npcs: ok')
