// character-forge's gauntlets and accessories: what is worn from the file, on whose bones, and when it is left alone.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { ACCESSORIES, GAUNTLETS, normalizeDesign } from './character-design.ts'
import { itemsOf, kitParts, makesRoom, pieceOf, readKit, withoutItems } from './forge-gear.ts'

// ---- which choices come from the file ----
const all = normalizeDesign({ outfit: 'samurai', gauntlets: 'kote', extras: ACCESSORIES.map((a) => a.id) })
assert.deepEqual(new Set(itemsOf(all)), new Set(['kote', 'menpo', 'headband', 'pauldrons', 'cape']))
assert.deepEqual(withoutItems(all), { outfit: 'samurai', gauntlets: 'own', extras: ['sash'] }, 'the sash is still built')
assert.deepEqual(itemsOf(normalizeDesign({ outfit: 'battlegear' })), [], 'what comes with the outfit is part of it')
for (const g of GAUNTLETS) assert.equal(itemsOf(normalizeDesign({ gauntlets: g.id })).length, g.id === 'own' ? 0 : 1, g.id)

// ---- what a mesh of the file is ----
assert.deepEqual(pieceOf('Robe_Forged_Plates'), { item: 'forged', outfit: 'robes' })
assert.deepEqual(pieceOf('Mesh_12', { item: 'kote', outfit: 'samurai' }), { item: 'kote', outfit: 'samurai' })
assert.equal(pieceOf('Skin'), null)

// ---- what makes room ----
for (const part of ['Bracers', 'BracersStraps', 'Plates', 'HandWraps']) assert.ok(makesRoom(part, ['kote']) && makesRoom(part, ['bare']) && !makesRoom(part, ['menpo']), part)
assert.ok(makesRoom('ShoulderGuardBuckles', ['pauldrons']) && !makesRoom('Skin', ['kote', 'pauldrons']))

// ---- on a body whose bones are in another order, with some of its own between them ----
const NAMES = ['root', 'arm', 'hand']
const bones = (names: readonly string[], shift = 0): THREE.Skeleton => {
  const list = names.map((n) => Object.assign(new THREE.Bone(), { name: n }))
  return new THREE.Skeleton(list, names.map((n) => new THREE.Matrix4().makeTranslation(NAMES.indexOf(n) + shift, 0, 0)))
}
const wrap = new THREE.MeshStandardMaterial({ name: 'wrap' }), armour = new THREE.MeshStandardMaterial({ name: 'armour' })
const scene = new THREE.Group()
const made = bones(NAMES)
for (const outfit of ['Robe', 'Samurai']) for (const [name, mat] of [['Kote_Bracers', armour], ['Kote_HandWraps', wrap], ['Wraps_Wraps', wrap], ['Wraps_HandWraps', wrap], ['Cape_Cape', wrap]] as const) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3))
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array([1, 0, 0, 0, 1, 2, 0, 0, 2, 0, 0, 0]), 4))
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array([1, 0, 0, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0]), 4))
  g.setIndex([0, 1, 2])
  const m = new THREE.SkinnedMesh(g, mat)
  m.name = `${outfit}_${name}`
  m.bind(made, new THREE.Matrix4())
  scene.add(m)
}
const kit = readKit(scene)!
assert.equal(kit.pieces.length, 10)
assert.equal(readKit(new THREE.Group()), null)
const body = bones(['hand', 'cloth', 'root', 'arm'])
body.boneInverses[1].identity()
{
  const parts = kitParts(kit, ['kote', 'cape'], 'samurai', body, true)!
  assert.deepEqual(parts.map((p) => [p.mat.name, p.geo.index!.count / 3]).sort(), [['armour', 1], ['wrap', 2]], 'one mesh a material')
  const idx = parts.find((p) => p.mat === armour)!.geo.getAttribute('skinIndex')
  assert.deepEqual([idx.getX(0), idx.getX(1), idx.getY(1), idx.getX(2)], [3, 3, 0, 0], 'on the body\'s own bones')
  assert.deepEqual([...kit.pieces[0].geo.getAttribute('skinIndex').array].slice(0, 6), [1, 0, 0, 0, 1, 2], 'the file\'s own are left as they are')
}
{
  // no gauntlets: the forearm, and the hand only where the body has none under its wraps; never one mesh with the cape
  const count = (hands: boolean) => kitParts(kit, ['bare', 'cape'], 'robes', body, hands)!.map((p) => [p.bare, p.geo.index!.count / 3])
  assert.deepEqual(count(false), [[true, 1], [false, 1]])
  assert.deepEqual(count(true), [[true, 2], [false, 1]])
}
assert.equal(kitParts(kit, ['menpo'], 'robes', body, true), null, 'not in the file')
assert.equal(kitParts(kit, ['kote'], 'battlegear', body, true), null, 'not for this outfit')
assert.equal(kitParts(kit, ['kote'], 'robes', bones(NAMES, 0.05), true), null, 'bound somewhere else: made for another body')
assert.equal(kitParts(kit, ['kote'], 'robes', bones(['root', 'arm']), true), null, 'a bone is missing')
console.log('forge gear: ok')
