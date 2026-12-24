import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import {
  SURFACE_IDS,
  SURFACE_TILE,
  THEME_VARIANTS,
  VARIANT_WEAR,
  applyThemeToCityGroup,
  buildThemeSample,
  createCityThemeKit,
  disposeThemeKit,
  getCityThemePreset,
  listCityThemes,
  markSurface,
  metricUVs,
  paintSurface,
  type SurfaceMaps,
} from './index.ts'

const SIZE = 128
const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)
const same = (a: Uint8ClampedArray, b: Uint8ClampedArray): boolean => a.every((v, i) => v === b[i])

// ---- presets
assert.deepEqual(listCityThemes().map((t) => t.id), [...FACTION_IDS])
for (const t of listCityThemes()) {
  assert.equal(getCityThemePreset(t.id), t)
  for (const [k, c] of Object.entries(t.palette)) assert.ok(Number.isInteger(c) && c >= 0 && c <= 0xffffff, `${t.id} ${k}`)
  if (t.roofLook.shape !== 'barrel') assert.equal(t.roofLook.rows % 2, 0, `${t.id}: staggered rows meet at the edge`)
}

// ---- the pictures
const mean = (m: Uint8ClampedArray, c: number): number => {
  let s = 0
  for (let i = c; i < m.length; i += 4) s += m[i]
  return s / (m.length / 4)
}
/** Mean step between two neighbouring columns (or rows) of a picture. */
const step = (m: Uint8ClampedArray, a: number, b: number, rows: boolean): number => {
  let s = 0
  for (let k = 0; k < SIZE; k++) {
    for (let c = 0; c < 3; c++) {
      const i = rows ? a * SIZE + k : k * SIZE + a
      const j = rows ? b * SIZE + k : k * SIZE + b
      s += Math.abs(m[i * 4 + c] - m[j * 4 + c])
    }
  }
  return s / SIZE
}
for (const t of listCityThemes()) {
  for (const s of SURFACE_IDS) {
    const what = `${t.id} ${s}`
    const m: SurfaceMaps = paintSurface(t, s, 5, 1, SIZE)
    for (const map of [m.albedo, m.normal, m.orm]) {
      assert.equal(map.length, SIZE * SIZE * 4)
      // It tiles: the step over the edge is no bigger than the biggest inside.
      for (const rows of [false, true]) {
        let most = 0
        for (let i = 0; i < SIZE - 1; i++) most = Math.max(most, step(map, i, i + 1, rows))
        assert.ok(step(map, SIZE - 1, 0, rows) <= most * 1.15 + 1, `${what} has a seam`)
      }
    }
    let relief = 0
    // The weave needs the smallest size the game really uses: at 128 a thread is two pixels.
    const bumps = s === 'cloth' ? paintSurface(t, s, 5, 1, 256).normal : m.normal
    for (let i = 0; i < bumps.length; i += 4) {
      const [x, y, z] = [0, 1, 2].map((c) => bumps[i + c] / 127.5 - 1)
      near(Math.hypot(x, y, z), 1, 0.03, `${what} normal length`)
      relief = Math.max(relief, Math.hypot(x, y))
    }
    for (let i = 3; i < m.albedo.length; i += 4) if (m.albedo[i] !== 255) throw new Error(`${what} is not solid`)
    assert.ok(relief > 0.15, `${what} is flat`)
    const metal = mean(m.orm, 2) / 255
    assert.ok(s === 'metal' ? metal > 0.5 : metal === 0, `${what} metalness ${metal}`)
    assert.equal(m.emissive !== null, t.id === 'flame' && s === 'basalt', `${what} glow`)
    if (m.emissive) assert.ok(mean(m.emissive, 0) > 1 && mean(m.emissive, 0) < 60, `embers, not a lamp: ${mean(m.emissive, 0)}`)
    // Same seed, same bytes; another seed, another picture; another faction, another look.
    const again = paintSurface(t, s, 5, 1, SIZE)
    assert.ok(same(m.albedo, again.albedo) && same(m.normal, again.normal) && same(m.orm, again.orm), `${what} repeats`)
    assert.ok(!same(m.albedo, paintSurface(t, s, 6, 1, SIZE).albedo), `${what} follows its seed`)
    for (const o of listCityThemes()) if (o !== t) assert.ok(!same(m.normal, paintSurface(o, s, 5, 1, SIZE).normal) || s === 'cloth', `${what} is not ${o.id}'s`)
    for (const v of THEME_VARIANTS) if (v !== 'weathered') assert.ok(!same(m.albedo, paintSurface(t, s, 5, VARIANT_WEAR[v], SIZE).albedo), `${what} ${v}`)
  }
}
// The styles read as themselves: dark basalt, pale limestone and marble, indigo and crimson roofs.
const tone = (f: (typeof FACTION_IDS)[number], s: (typeof SURFACE_IDS)[number]): number[] => {
  const m = paintSurface(getCityThemePreset(f), s, 1, 1, SIZE)
  return [0, 1, 2].map((c) => mean(m.albedo, c))
}
assert.ok(tone('flame', 'basalt')[0] < 60)
assert.ok(tone('gale', 'masonry')[0] > 140 && tone('tide', 'masonry')[2] > 140)
assert.ok(tone('flame', 'roofTile')[0] > tone('flame', 'roofTile')[2] * 1.8)
assert.ok(tone('tide', 'roofTile')[2] > tone('tide', 'roofTile')[0] * 1.5)

// ---- kits
const kit = createCityThemeKit({ faction: 'stone', seed: 3, textureSize: 64 })
assert.equal(createCityThemeKit({ faction: 'stone', seed: 3, textureSize: 64, variant: 'weathered' }), kit, 'one kit per style')
const other = createCityThemeKit({ faction: 'stone', seed: 3, textureSize: 64, palette: { stone: 0xff0000 } })
assert.notEqual(other, kit)
assert.equal(other.preset.palette.stone, 0xff0000)
assert.equal(other.preset.palette.roof, getCityThemePreset('stone').palette.roof)
assert.throws(() => createCityThemeKit('fog' as 'gale'))
assert.equal(createCityThemeKit('gale').textureSize, 256, 'the phone size where nothing says otherwise')

const wall = kit.material('masonry')
assert.equal(kit.material('masonry'), wall)
assert.ok(wall instanceof THREE.MeshStandardMaterial)
assert.equal(wall.map!.colorSpace, THREE.SRGBColorSpace)
assert.equal(wall.normalMap!.colorSpace, THREE.NoColorSpace)
assert.equal(wall.map!.wrapS, THREE.RepeatWrapping)
const tinted = kit.material('masonry', { vertexColors: true })
assert.notEqual(tinted, wall)
assert.equal(tinted.map, wall.map, 'variants of a material share its pictures')
assert.equal(kit.material('cloth').side, THREE.DoubleSide)
await kit.warm()
assert.equal(kit.material('masonry'), wall, 'warming keeps what is there')
// Warmed in slices, painted at once: the same picture. Letting go half way leaves nothing behind.
const pixels = (m: THREE.MeshStandardMaterial): Uint8ClampedArray => new Uint8ClampedArray((m.map!.image as { data: Uint8Array }).data)
const slow = createCityThemeKit({ faction: 'tide', seed: 4, textureSize: 64 })
await slow.warm(['paver'])
assert.ok(same(pixels(slow.material('paver')), paintSurface(getCityThemePreset('tide'), 'paver', 4, 1, 64).albedo))
const cut = createCityThemeKit({ faction: 'tide', seed: 5, textureSize: 512 })
const warming = cut.warm()
disposeThemeKit(cut)
await warming
assert.throws(() => cut.material('paver'))

// ---- UVs in metres
const span = (g: THREE.BufferGeometry, axis: 0 | 1, pick: (n: THREE.Vector3) => boolean): number => {
  const uv = g.getAttribute('uv')
  const nrm = g.getAttribute('normal')
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i < uv.count; i++) {
    if (!pick(new THREE.Vector3().fromBufferAttribute(nrm, i))) continue
    lo = Math.min(lo, uv.getComponent(i, axis))
    hi = Math.max(hi, uv.getComponent(i, axis))
  }
  return hi - lo
}
const block = metricUVs(new THREE.BoxGeometry(4.8, 2.4, 1.2), 'masonry')
near(span(block, 0, (n) => n.z > 0.9), 4.8 / SURFACE_TILE.masonry, 1e-5, 'wall length')
near(span(block, 1, (n) => n.z > 0.9), 1, 1e-5, 'wall height')
near(span(block, 0, (n) => n.x > 0.9), 0.5, 1e-5, 'wall end')
for (const turn of [0.3, 0.7, 1.2]) {
  const angled = metricUVs(new THREE.BoxGeometry(4.8, 2.4, 0.001).rotateY(turn), 'masonry')
  const out = new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn))
  near(span(angled, 0, (n) => n.dot(out) > 0.99), 2, 1e-4, `a wall at ${turn} keeps its length`)
}
const fall = metricUVs(new THREE.PlaneGeometry(3.2, 1.6).rotateX(-Math.PI / 2 + 0.6), 'roofTile')
near(span(fall, 0, () => true), 2, 1e-4, 'roof width')
near(span(fall, 1, () => true), 1, 1e-4, 'roof fall')
const uv = fall.getAttribute('uv')
const pos = fall.getAttribute('position')
for (let i = 0; i < uv.count; i++) assert.equal(uv.getY(i) > 0, pos.getY(i) > 0, 'V climbs the roof')
for (const size of [[3, 0.3, 0.2], [0.3, 3, 0.2], [0.2, 0.3, 3]]) {
  const beam = metricUVs(new THREE.BoxGeometry(size[0], size[1], size[2]), 'timber')
  near(span(beam, 1, (n) => Math.abs([n.x, n.y, n.z][size.indexOf(3)]) < 0.1), 3 / SURFACE_TILE.timber, 1e-5, 'grain along the beam')
}

// ---- dressing a group
const group = new THREE.Group()
const plain = new THREE.MeshBasicMaterial()
const kept = new THREE.Mesh(new THREE.BoxGeometry(), plain)
const many = markSurface(new THREE.InstancedMesh(new THREE.BoxGeometry(), plain, 5), 'paver')
const coloured = markSurface(new THREE.Mesh(new THREE.BoxGeometry(), plain), 'masonry')
coloured.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(72).fill(1), 3))
const two = new THREE.Mesh(new THREE.BoxGeometry(), [kit.material('timber'), plain])
const told = new THREE.Mesh(new THREE.BoxGeometry(), plain)
told.name = 'gutter'
group.add(kept, many, coloured, two, told)
const flame = createCityThemeKit({ faction: 'flame', textureSize: 64 })
const done = applyThemeToCityGroup(group, flame, { surfaceOf: (m) => (m.name === 'gutter' ? 'metal' : null) })
assert.deepEqual([done.themed, done.skipped], [4, 1])
assert.deepEqual(done.replaced, [plain], "only the caller's own material")
assert.equal(kept.material, plain)
assert.equal(many.material as unknown, flame.material('paver'))
assert.equal(coloured.material as unknown, flame.material('masonry', { vertexColors: true }))
assert.equal((two.material as THREE.Material[])[0], flame.material('timber'))
assert.equal((two.material as THREE.Material[])[1], plain)
assert.equal(told.material as unknown, flame.material('metal'))
assert.equal(applyThemeToCityGroup(group, kit).themed, 4, 'a themed group is themed again, no hints needed')
assert.equal(told.material as unknown, kit.material('metal'))

// ---- the sample: every surface, one mesh each, light enough for a phone, the same for the same seed
const sample = buildThemeSample(kit, 9)
assert.deepEqual(sample.children.map((c) => c.userData.citySurface).sort(), [...SURFACE_IDS].sort())
let tris = 0
for (const c of sample.children as THREE.Mesh[]) {
  const p = c.geometry.getAttribute('position')
  assert.ok(Array.from(p.array).every(Number.isFinite) && Array.from(c.geometry.getAttribute('uv').array).every(Number.isFinite))
  assert.equal((c.material as THREE.Material).name, `stone-${c.userData.citySurface}`)
  tris += p.count / 3
}
assert.ok(tris < 14000, `${tris} triangles`)
const twin = buildThemeSample(kit, 9)
sample.children.forEach((c, i) => {
  const a = (c as THREE.Mesh).geometry.getAttribute('position').array
  const b = (twin.children[i] as THREE.Mesh).geometry.getAttribute('position').array
  assert.ok(a.length === b.length && a.every((v, k) => v === b[k]), 'the same bay again')
})

// ---- giving kits back
let freed = 0
wall.addEventListener('dispose', () => freed++)
wall.map!.addEventListener('dispose', () => freed++)
assert.equal(disposeThemeKit(kit), false, 'somebody else still holds it')
assert.equal(freed, 0)
assert.equal(disposeThemeKit(kit), true)
assert.equal(freed, 2)
assert.equal(disposeThemeKit(kit), false)
assert.throws(() => kit.material('masonry'))
const renewed = createCityThemeKit({ faction: 'stone', seed: 3, textureSize: 64 })
assert.notEqual(renewed, kit, 'a fresh one after that')

console.log('bases theme kits: ok')
