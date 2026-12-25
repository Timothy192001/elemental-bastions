// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-gear-weathering/hero-gear-weathering.test.ts
// The rules, the edges and hems of the fighters' real files, the shader's anchors, and that everything goes back to what it
// was. What it looks like is lab/shots.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { BaseHero } from '../../bases/hero/index.ts'
import { reader, splitGlb } from '../../game/motion-glb.ts'
import type { FeatureContext } from '../types.ts'
import { EDGE_ATTRIBUTE, KEY, WearLayer, addWear, wearUniforms, type ShaderSource } from './layer.ts'
import plugin from './register.ts'
import { EDGED, WEAR, edges, hemOf, kindOf, settled, type Kind } from './rules.ts'
import { LOOK } from './wearers.ts'

const fs = (await import('node:fs' as string)) as { readFileSync(url: URL): Uint8Array; readdirSync(url: URL, o: { recursive: boolean }): string[] }

// ---- which material wears how
assert.deepEqual(['metal', 'guard', 'armour', 'leather', 'trim', 'coat', 'under', 'wrap'].map(kindOf), ['metal', 'plate', 'plate', 'leather', 'trim', 'cloth', 'cloth', 'cloth'])
for (const name of ['skin', 'eyes', 'hair', 'wardrobe_crest', '']) assert.equal(kindOf(name), null, name)

// ---- the four factions: each its own dust, all of it modest and only low down
assert.equal(new Set(FACTION_IDS.map((f) => WEAR[f].dust.join())).size, 4)
for (const f of FACTION_IDS) {
  const w = WEAR[f]
  for (const v of [...w.dust, ...w.bare, w.most, w.rough, w.damp]) assert.ok(v >= 0 && v <= 1, f)
  assert.ok(w.most < 0.7, `${f}: the cloth is still seen under it`)
  assert.equal(settled(0.4, 0.4, w), 1)
  assert.ok(settled(0.5, 0.4, w) < 1 && settled(0.5, 0.4, w) > settled(0.6, 0.4, w), `${f}: less the higher`)
  assert.equal(settled(0.95, 0.4, w), 0, `${f}: none at the sash`)
}
const sum = (f: 'flame' | 'stone' | 'gale'): number => WEAR[f].dust.reduce((a, b) => a + b, 0)
assert.ok(sum('flame') < sum('stone') && sum('stone') < sum('gale'), 'soot is darker than quarry dust, sand is palest')
assert.ok(WEAR.tide.damp > 0 && WEAR.stone.damp === 0, 'only Tide goes with a wet hem')

// ---- edges: a box is all corners, a sheet and the inside of a bowl have none
{
  const g = (geo: THREE.BufferGeometry): Float32Array => edges(geo.getAttribute('position').array, geo.getAttribute('normal').array, geo.index!.array)
  assert.ok(g(new THREE.BoxGeometry(1, 1, 1)).every((v) => v === 1))
  assert.ok(g(new THREE.PlaneGeometry(1, 1, 4, 4)).every((v) => v === 0))
  const bowl = new THREE.SphereGeometry(1, 8, 6)
  assert.ok(g(bowl).some((v) => v > 0.5))
  const n = bowl.getAttribute('normal')
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i))
  assert.ok(g(bowl).every((v) => v === 0), 'hollow')
}

// ---- the real fighters
interface Glb {
  nodes: { name?: string; mesh?: number }[]
  materials: { name: string }[]
  meshes: { primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[]
}
function* pieces(file: string): Generator<{ part: string; kind: Kind; at: Float32Array; edge: Float32Array | null }> {
  const bytes = fs.readFileSync(new URL(`../../../public/models/forge/${file}.glb`, import.meta.url))
  const { json, bin } = splitGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
  const data = reader(json, bin)
  const glb = json as unknown as Glb
  for (const node of glb.nodes) for (const p of node.mesh === undefined ? [] : glb.meshes[node.mesh].primitives) {
    const kind = kindOf(glb.materials[p.material].name)
    if (!kind) continue
    const at = Float32Array.from(data(p.attributes.POSITION))
    yield { part: node.name ?? '', kind, at, edge: EDGED.has(kind) ? edges(at, data(p.attributes.NORMAL), data(p.indices)) : null }
  }
}
for (const name of ['stone', 'water', 'fire', 'air']) {
  let hem = Infinity
  const kinds = new Set<Kind>()
  for (const { part, kind, at, edge } of pieces(`fighters/${name}`)) {
    kinds.add(kind)
    const y = at.filter((_, i) => i % 3 === 1)
    hem = Math.min(hem, hemOf(y, { names: [part], of: new Uint8Array(y.length) }))
    if (!edge) continue
    const share = edge.filter((v) => v > 0.5).length / edge.length
    if (part === 'Boots') assert.ok(share > 0.02 && share < 0.25, `${name}: a boot is mostly smooth (${share})`)
    if (/Buckles$/.test(part)) assert.ok(share > 0.4, `${name}: ${part} is nearly all edge (${share})`)
  }
  assert.ok(hem > 0.25 && hem < 0.5, `${name}: the robe ends below the knee (${hem})`)
  for (const k of ['metal', 'leather', 'trim', 'cloth'] as const) assert.ok(kinds.has(k), `${name}: ${k}`)
}
for (const { part, edge } of pieces('gear/stone_gear')) if (part === 'Robe_Pauldrons_ShoulderGuard') {
  const share = edge!.filter((v) => v > 0.5).length / edge!.length
  assert.ok(share > 0.2 && share < 0.8, `shoulder plates have edges and faces (${share})`)
}

// ---- the shader: every anchor is there, once, and the light comes after
const source = (): ShaderSource => ({ uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader })
const count = (text: string, what: string): number => text.split(what).length - 1
const uniforms = wearUniforms(WEAR.stone, 0.4)
for (const kind of ['metal', 'plate', 'leather', 'trim', 'cloth'] as const) {
  const sh = source()
  addWear(sh, kind, uniforms)
  assert.equal(count(sh.vertexShader, 'vHgw = vec4(position'), 1, kind)
  assert.equal(sh.vertexShader.includes(`attribute float ${EDGE_ATTRIBUTE}`), EDGED.has(kind), kind)
  const f = sh.fragmentShader
  assert.equal(count(f, 'varying vec4 vHgw'), 1, kind)
  const mine = f.lastIndexOf('uHgwOn > 0.0')
  for (const before of ['#include <map_fragment>', '#include <roughnessmap_fragment>', '#include <metalnessmap_fragment>']) assert.ok(f.indexOf(before) >= 0 && f.indexOf(before) < mine, `${kind}: after ${before}`)
  assert.ok(mine < f.indexOf('#include <normal_fragment_begin>'), kind)
  assert.equal(f.includes('hgwScratch(flat_'), kind === 'metal' || kind === 'plate', kind)
  assert.equal(f.includes('float crease'), kind === 'leather' || kind === 'trim', kind)
  assert.equal(f.includes('float lies'), kind === 'cloth' || kind === 'trim', kind)
  assert.ok(!/NaN|undefined/.test(f), kind)
  // a second one of ours takes the first one's place: nothing stands there twice
  const again = wearUniforms(WEAR.stone, 0.4)
  addWear(sh, kind, again)
  assert.equal(sh.fragmentShader, f, kind)
  assert.equal(sh.uniforms.uHgwOn, again.uHgwOn, kind)
}

// ---- one material: what was there runs first, its key stays, and both come back
{
  const m = new THREE.MeshPhysicalMaterial()
  const said: string[] = []
  const compile = (m.onBeforeCompile = () => void said.push('theirs'))
  const key = (m.customProgramCacheKey = () => 'dye|weave')
  const layer = new WearLayer(m, 'cloth', uniforms)
  assert.equal(m.customProgramCacheKey(), `dye|weave${KEY}cloth`)
  m.onBeforeCompile(source() as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer)
  assert.deepEqual(said, ['theirs'])
  assert.ok(!layer.lost)
  layer.off()
  assert.ok(m.onBeforeCompile === compile && m.customProgramCacheKey === key)
  // three's own key is the text of the code: two materials with other code never share a program
  const a = new THREE.MeshPhysicalMaterial()
  const b = new THREE.MeshPhysicalMaterial()
  a.onBeforeCompile = () => void 'one'
  b.onBeforeCompile = () => void 'two'
  for (const x of [a, b]) new WearLayer(x, 'metal', uniforms)
  assert.notEqual(a.customProgramCacheKey(), b.customProgramCacheKey())
}

// ---- the plugin, on a made body
const update = BaseHero.prototype.update
const dispose = BaseHero.prototype.dispose
let posed = 0
const step = (BaseHero.prototype.update = () => void posed++)
const go = (BaseHero.prototype.dispose = () => {})
const piece = (material: string, part: string): THREE.SkinnedMesh => {
  const geo = new THREE.BoxGeometry(0.4, 1, 0.3).translate(0, 0.9, 0)
  geo.userData.parts = { names: [part], of: new Uint8Array(geo.getAttribute('position').count) }
  return new THREE.SkinnedMesh(geo, new THREE.MeshPhysicalMaterial({ name: material }))
}
const mat = (m: THREE.SkinnedMesh): THREE.Material => m.material as THREE.Material
const worn = (m: THREE.SkinnedMesh): boolean => mat(m).customProgramCacheKey().includes(KEY)
const edged = (m: THREE.SkinnedMesh): boolean => !!m.geometry.getAttribute(EDGE_ATTRIBUTE)
function make(faction: 'stone' | 'flame' = 'stone'): { hero: BaseHero; parts: Record<'coat' | 'metal' | 'skin', THREE.SkinnedMesh> } {
  const parts = { coat: piece('coat', 'Coat'), metal: piece('metal', 'BeltBuckles'), skin: piece('skin', 'Skin') }
  const root = new THREE.Group()
  root.add(...Object.values(parts))
  const lod = { parts: () => Object.values(parts).map((mesh) => ({ mesh, geo: mesh.geometry })) }
  return { hero: Object.assign(Object.create(BaseHero.prototype), { root, look: { faction }, captain: { lod } }) as BaseHero, parts }
}
{
  const page = globalThis as { document?: unknown }
  assert.equal(page.document, undefined, 'there is no page here: whatever the plugin did to one would throw')
  const off = plugin.mount!({} as FeatureContext) as () => void
  const { hero, parts } = make()
  const bones = parts.coat.matrix.clone()
  hero.update(0.016)
  assert.ok(!worn(parts.coat), 'one that stands nowhere is being measured, not looked at')
  new THREE.Scene().add(hero.root)
  hero.update(0.016)
  assert.ok(worn(parts.coat) && worn(parts.metal) && !worn(parts.skin))
  assert.ok(edged(parts.metal) && !edged(parts.coat) && !edged(parts.skin))
  assert.deepEqual(plugin.wearers!.info(), { heroes: 1, layers: 2, shapes: 1 })
  assert.equal(posed, 2, 'posed as before, once a frame')
  assert.ok(parts.coat.matrix.equals(bones) && hero.root.children.length === 3, 'nothing moved, nothing added')

  // another level of detail with the same corners: the same edges, not worked out again
  const near = parts.metal.geometry
  const far = new THREE.BufferGeometry()
  for (const n of ['position', 'normal']) far.setAttribute(n, near.getAttribute(n))
  far.setIndex(Array.from(near.index!.array).slice(0, 12))
  parts.metal.geometry = far
  hero.update(0.016)
  assert.equal(far.getAttribute(EDGE_ATTRIBUTE), near.getAttribute(EDGE_ATTRIBUTE))

  // a shoulder plate from the wardrobe is found with the next look, and forgotten when it is thrown away
  const plate = piece('armour', 'ShoulderGuard')
  hero.root.add(plate)
  hero.update(LOOK)
  assert.ok(worn(plate) && edged(plate))
  assert.equal(plugin.wearers!.info().shapes, 3)
  plate.removeFromParent()
  plate.geometry.dispose()
  assert.equal(plugin.wearers!.info().shapes, 2)

  // the wardrobe puts back what lay below: worn again with the next look, once
  mat(parts.coat).onBeforeCompile = THREE.Material.prototype.onBeforeCompile
  mat(parts.coat).customProgramCacheKey = THREE.Material.prototype.customProgramCacheKey
  assert.ok(!worn(parts.coat))
  hero.update(LOOK)
  assert.equal(count(mat(parts.coat).customProgramCacheKey(), KEY), 1)

  // somebody's layer over ours stays, and ours is silent under it
  const m = mat(parts.metal)
  const ours = m.onBeforeCompile
  const theirs = (m.onBeforeCompile = (sh, r) => ours.call(m, sh, r))

  // a hero who leaves gives everything back; a body that cannot be dressed is named once and posed all the same
  const other = make('flame')
  new THREE.Scene().add(other.hero.root)
  other.hero.update(0.016)
  assert.ok(worn(other.parts.coat))
  other.hero.dispose()
  assert.ok(!worn(other.parts.coat))
  const broken = make().hero
  new THREE.Scene().add(broken.root)
  Object.assign(broken, { captain: null })
  const warn = console.warn
  let warned = 0
  console.warn = () => void warned++
  const before = posed
  broken.update(0.016)
  broken.update(0.016)
  console.warn = warn
  assert.deepEqual([warned, posed - before], [1, 2])

  off()
  assert.ok(!worn(parts.coat))
  assert.ok(![parts.metal.geometry, near, other.parts.metal.geometry].some((g) => g.getAttribute(EDGE_ATTRIBUTE)), 'no shape keeps its edges')
  assert.equal(m.onBeforeCompile, theirs)
  const sh = source()
  m.onBeforeCompile(sh as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer)
  assert.equal(sh.uniforms.uHgwOn.value, 0)
  assert.equal(plugin.wearers, null)
  assert.ok(BaseHero.prototype.update === step && BaseHero.prototype.dispose === go)
}
BaseHero.prototype.update = update
BaseHero.prototype.dispose = dispose

// ---- original names only, in every file of this folder
const here = new URL('./', import.meta.url)
const no = new RegExp(['ava' + 'tar', 'be' + 'nd'].join('|'), 'i')
for (const file of fs.readdirSync(here, { recursive: true })) {
  if (!/\.(ts|cjs|md|html)$/.test(file)) continue
  assert.ok(!no.test(new TextDecoder().decode(fs.readFileSync(new URL(file, here)))), file)
}

console.log('hero-gear-weathering: ok')
