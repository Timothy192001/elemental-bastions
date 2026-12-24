// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/hero-outfit-wardrobe/wardrobe.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { crestGeometry } from './crestDecal.ts'
import { OPTIONS, OUTFIT_PARTS, OWN_COLORS, PLAIN_OUTFIT, PRESETS, isFaction, normalizeOutfit, optionOf, presetOf, sameOutfit, shownColor } from './outfitCatalog.ts'
import { buildShapes } from '../../walker/index.ts'
import { PreviewView, VIEW, clearSide, frameBeside, viewDistance } from './previewView.ts'
import { WARDROBE_KEY, loadOutfit, parseWardrobe, saveOutfit } from './outfitPersistence.ts'

// ---- the lists: ids once each, the first of each list changes nothing
for (const p of OUTFIT_PARTS) {
  const list = OPTIONS[p]
  assert.equal(new Set(list.map((o) => o.id)).size, list.length, `${p}: ids once each`)
  assert.equal(new Set(list.map((o) => o.name)).size, list.length, `${p}: names once each`)
  assert.equal(list[0].id, PLAIN_OUTFIT[p])
}
// ---- presets: four a faction, each made of options that exist, each a different outfit
const ids = new Set<string>()
for (const f of FACTION_IDS) {
  assert.equal(PRESETS[f].length, 4)
  assert.ok(sameOutfit(PRESETS[f][0].outfit, PLAIN_OUTFIT))
  for (const p of PRESETS[f]) {
    ids.add(p.id)
    assert.deepEqual(normalizeOutfit(p.outfit), { ...p.outfit }, `${p.id} names real options`)
    assert.equal(presetOf(f, { ...p.outfit }), p, `${p.id} is told from the others`)
    // a crest that cannot be told from the cloth it is on is none
    const o = p.outfit
    const lum = (hex: number): number => ((hex >> 16) * 0.3 + ((hex >> 8) & 255) * 0.59 + (hex & 255) * 0.11) / 255
    const thread = lum(shownColor(f, 'metal', o.metal))
    if (optionOf('crest', o.crest).chest) assert.ok(Math.abs(thread - lum(shownColor(f, 'fabric', o.fabric))) > 0.03, `${p.id}: its chest crest shows`)
    if (optionOf('crest', o.crest).back) assert.ok(Math.abs(thread - lum(shownColor(f, optionOf('mantle', o.mantle).cape ? 'sash' : 'fabric', optionOf('mantle', o.mantle).cape ? o.sash : o.fabric))) > 0.15, `${p.id}: its back crest shows`)
  }
  assert.equal(shownColor(f, 'sash', 'own'), OWN_COLORS[f].sash)
}
assert.equal(ids.size, 16)
assert.equal(presetOf('gale', { ...PLAIN_OUTFIT, sash: 'dusk' }), null)

// ---- anything a save may hold
for (const bad of [undefined, null, 7, 'x', [], {}, { fabric: 'neon', metal: 3, sash: null, mantle: 'toString', crest: {} }]) assert.deepEqual(normalizeOutfit(bad), { ...PLAIN_OUTFIT })
assert.deepEqual(normalizeOutfit({ fabric: 'moss', extra: 1 }), { ...PLAIN_OUTFIT, fabric: 'moss' })
assert.ok(isFaction('tide') && !isFaction('water') && !isFaction(null))
for (const bad of [null, '', '{', '7', '[]', '{"outfits":3}', '{"outfits":{"stone":4,"nobody":{}}}']) assert.deepEqual(parseWardrobe(bad), {})

// ---- saving: one outfit a faction, the others kept
const store = new Map<string, string>()
let full = false
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error('full')
      store.set(k, v)
    },
  },
})
assert.deepEqual(loadOutfit('stone'), { ...PLAIN_OUTFIT })
assert.equal(store.size, 0, 'reading writes nothing')
const mason = { ...PRESETS.stone[2].outfit }
assert.equal(saveOutfit('stone', mason), true)
assert.equal(saveOutfit('tide', { ...PLAIN_OUTFIT, sash: 'wave' }), true)
assert.deepEqual(loadOutfit('stone'), mason)
assert.equal(loadOutfit('tide').sash, 'wave')
assert.deepEqual(loadOutfit('gale'), { ...PLAIN_OUTFIT })
assert.deepEqual([...store.keys()], [WARDROBE_KEY])
full = true
assert.equal(saveOutfit('gale', { ...PLAIN_OUTFIT, metal: 'silver' }), false)
assert.equal(loadOutfit('gale').metal, 'silver', 'lasts until the page closes')
assert.deepEqual(loadOutfit('stone'), mason, 'and the others are still there')
full = false
assert.equal(saveOutfit('flame', { ...PLAIN_OUTFIT }), true)
assert.equal(parseWardrobe(store.get(WARDROBE_KEY)!).gale?.metal, 'silver', 'stored with the next one that is taken')

// ---- the crest lies on the outermost cloth, on the side asked for, with that cloth's bones
const sheet = (z: number, bone: number): THREE.BufferGeometry => {
  const g = new THREE.PlaneGeometry(1, 1, 4, 4).translate(0, 1.2, z)
  const n = g.getAttribute('position').count
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(n * 4).map((_, i) => (i % 4 ? 0 : bone)), 4))
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)), 4))
  return g
}
const names = ['spine', 'cape']
const cloths = [{ geo: sheet(0.1, 0), bones: names }, { geo: sheet(-0.1, 0), bones: names }, { geo: sheet(-0.2, 1), bones: names }]
// (the hero's skeleton counts its bones otherwise)
const body = ['hips', 'cape', 'spine']
const front = crestGeometry({ x: 0.1, y: 1.3, size: 0.1, side: 1 }, cloths, body)!
const back = crestGeometry({ x: 0, y: 1.2, size: 0.2, side: -1 }, cloths, body)!
const at = (g: THREE.BufferGeometry, name: string, i = 0): number[] => [0, 1, 2].map((k) => Math.round(g.getAttribute(name).getComponent(i, k) * 1e4) / 1e4)
assert.deepEqual(at(front, 'position'), [0.05, 1.25, 0.103])
assert.equal(front.getAttribute('skinIndex').getX(0), 2)
assert.deepEqual(at(back, 'position'), [-0.1, 1.1, -0.203])
assert.equal(back.getAttribute('skinIndex').getX(0), 1, 'on the cape, not the coat under it')
assert.equal(back.getAttribute('uv').getX(0), 1, 'not mirrored for who looks at the back')
for (const [g, side] of [[front, 1], [back, -1]] as const) {
  const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(g.getAttribute('position'), g.index!.getX(k)))
  assert.ok(b.sub(a).cross(c.sub(a)).z * side > 0, 'its face is turned outwards')
}
assert.equal(crestGeometry({ x: 0.5, y: 1.2, size: 0.3, side: 1 }, cloths, body), null, 'half of it over nothing: not sewn on')

// ---- the view: the hero faces the camera, whole and beside the panel, and is never seen from further than there is room
assert.ok(viewDistance(58, 0.5) > viewDistance(58, 1))
const wall = buildShapes([{ kind: 'box', minX: -9, maxX: 9, minZ: 1, maxZ: 2 }, { kind: 'box', minX: 1, maxX: 2, minZ: -9, maxZ: 9 }])
assert.deepEqual(clearSide([], 0, 0, 0.4, 3), { yaw: 0.4, room: 3 }, 'nothing in the way: the camera keeps its side')
const open = clearSide(wall, 0, 0, 0, 3)
assert.ok(open.room >= 2.99 && Math.sin(open.yaw) * 3 < 0.71 && Math.cos(open.yaw) * 3 < 0.71, 'out of the corner')
const cell = buildShapes([[-1, -9, -0.9, 9], [0.9, -9, 1, 9], [-9, 0.9, 9, 1], [-9, -2, 9, -1.9]].map(([minX, minZ, maxX, maxZ]) => ({ kind: 'box' as const, minX, minZ, maxX, maxZ })))
assert.ok(Math.cos(clearSide(cell, 0, 0, 0, 3).yaw) < -0.9, 'walled in: the longest side')
Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {} } })
for (const [w, h, panel] of [[1280, 800, { left: 860, top: 0, width: 420 }], [844, 390, { left: 490, top: 0, width: 354 }], [390, 844, { left: 0, top: 422, width: 390 }]] as const) {
  const camera = new THREE.PerspectiveCamera(58, w / h, 0.1, 100)
  camera.position.set(3, 3.2, 14.5)
  const figure = new THREE.Object3D()
  figure.position.set(-1, 0, 10)
  figure.rotation.y = 2.5
  const view = new PreviewView({ camera, figure, surface: { addEventListener() {}, removeEventListener() {} } as unknown as HTMLElement })
  const room = camera.position.distanceTo(new THREE.Vector3(-1, VIEW.aim, 10))
  view.begin(w, h, panel)
  view.update(9, w, h, panel)
  const nose = new THREE.Vector3(0, 0, 1).applyEuler(figure.rotation)
  const off = camera.position.clone().sub(figure.position).setY(0).normalize()
  assert.ok(nose.dot(off) > 0.999, 'faces the camera')
  assert.ok(camera.position.distanceTo(new THREE.Vector3(-1, VIEW.aim, 10)) <= room + 1e-6)
  const free = panel.left > 0 ? [panel.left, h] : [w, panel.top]
  for (const y of [0, 1.9]) {
    const p = new THREE.Vector3(-1, y, 10).project(camera)
    const px = ((p.x + 1) / 2) * w
    const py = ((1 - p.y) / 2) * h
    assert.ok(Math.abs(px - free[0] / 2) < 2 && py > 0 && py < free[1], `${w}x${h}: ${px} ${py}`)
  }
  view.turnRound()
  view.update(9, w, h, panel)
  assert.ok(new THREE.Vector3(0, 0, 1).applyEuler(figure.rotation).dot(off) < -0.999, 'the back')
  view.end()
  assert.equal(figure.rotation.y, 2.5, 'stands as before')
  assert.ok(!camera.view?.enabled)
  frameBeside(camera, w, h, null)
}

console.log('wardrobe: ok')
