// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-details/street-props/street-props.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { polygonsOverlap } from '../../layout/index.ts'
import { buildShapes } from '../../walker/index.ts'
import {
  buildPropGeometry, createStreetProp, createTheme, layoutForgeYard, layoutMarketStreet, layoutWellSquare, movePlacements, paintAtlas, PROP_KINDS,
  propColliders, propFootprint, PROPS, resolveTheme, StreetPropCluster, StreetPropLibrary, SWAY, swingAt, TILES, type PropPlacement, type TileId,
} from './index.ts'

const data = (g: THREE.BufferGeometry, n: string): Float32Array => (g.getAttribute(n) as THREE.BufferAttribute).array as Float32Array
const same = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => a.length === b.length && Array.prototype.every.call(a, (v: number, i: number) => v === b[i])

// ---- themes: plain data, the same for the same seed, four of them unlike each other
for (const f of FACTION_IDS) {
  assert.deepEqual(createTheme(f, 5), createTheme(f, 5))
  assert.deepEqual(JSON.parse(JSON.stringify(createTheme(f, 5))), createTheme(f, 5), 'a theme can be stored')
  assert.notEqual(createTheme(f, 5).colors.wood, createTheme(f, 6).colors.wood)
}
for (const k of ['canopy', 'valance', 'lantern', 'finial'] as const) assert.equal(new Set(FACTION_IDS.map((f) => createTheme(f)[k])).size, 4, k)
const own = createTheme('tide', 2, { canopy: 'gable', colors: { clothA: 0x123456 } })
assert.equal(own.canopy, 'gable')
assert.equal(own.colors.clothA, 0x123456)
assert.equal(own.colors.wood, createTheme('tide', 2).colors.wood)
assert.equal(resolveTheme(own), own)
assert.throws(() => createTheme('sand' as never))

// ---- the atlas: tiles inside the sheet and apart; every map painted
const cells = new Set<string>()
for (const id of Object.keys(TILES) as TileId[]) {
  const t = TILES[id]
  assert.ok(t.x + t.span <= 8 && t.y + t.span <= 8, id)
  for (let i = 0; i < t.span; i++) for (let j = 0; j < t.span; j++) {
    const c = `${t.x + i},${t.y + j}`
    assert.ok(!cells.has(c), `${id} lies on another tile`)
    cells.add(c)
  }
}
const sheet = paintAtlas(128)
assert.ok(same(sheet.color, paintAtlas(128).color))
const mean = (id: TileId, map: Uint8Array, ch: number): number => {
  const t = TILES[id]
  let sum = 0
  const n = t.span * 16
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) sum += map[((t.y * 16 + j) * 128 + t.x * 16 + i) * 4 + ch]
  return sum / (n * n * 255)
}
assert.ok(mean('steel', sheet.surface, 2) > 0.95 && mean('iron', sheet.surface, 2) > 0.5, 'metal is metal')
for (const id of ['wood', 'cloth', 'stone', 'clay', 'water'] as const) assert.equal(mean(id, sheet.surface, 2), 0, id)
assert.ok(mean('water', sheet.surface, 1) < 0.15 && mean('cloth', sheet.surface, 1) > 0.85)
for (const id of Object.keys(TILES) as TileId[]) assert.ok(mean(id, sheet.normal, 2) > 0.7, `${id}'s relief faces out`)
assert.throws(() => paintAtlas(100))

// ---- every mesh of every faction: sound, within budget, standing on the ground inside its footprint
for (const f of FACTION_IDS) {
  const theme = createTheme(f, 3)
  for (const kind of PROP_KINDS) {
    const info = PROPS[kind]
    const shapes: Float32Array[] = []
    for (let v = 0; v < info.variants; v++) {
      for (const detail of ['near', 'far'] as const) {
        const name = `${f} ${kind} ${v} ${detail}`
        const g = buildPropGeometry(kind, theme, v, detail)
        const index = g.index!.array
        const pos = data(g, 'position')
        const nrm = data(g, 'normal')
        const uv = data(g, 'uv')
        const col = data(g, 'color')
        const hang = data(g, 'aHang')
        const tris = index.length / 3
        assert.ok(tris <= info.budget[detail], `${name}: ${tris} triangles`)
        for (const a of [pos, nrm, uv, col, hang]) assert.ok(a.every(Number.isFinite), name)
        assert.ok(uv.every((x) => x > 0 && x < 1), `${name}: uv in the sheet`)
        assert.ok(col.every((x) => x >= 0 && x < 2), name)
        const low = -(info.hx - (info.cx ?? 0))
        const high = info.hx + (info.cx ?? 0)
        for (let i = 0; i < pos.length; i += 3) {
          assert.ok(Math.abs(Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) - 1) < 1e-3, `${name}: normals`)
          assert.ok(pos[i + 1] > -0.02, `${name}: under the ground`)
          if (pos[i + 1] > 1.3) continue
          assert.ok(pos[i] > low - 0.03 && pos[i] < high + 0.03, `${name}: x ${pos[i]}`)
          assert.ok(Math.abs(pos[i + 2] - (info.cz ?? 0)) < info.hz + 0.03, `${name}: z ${pos[i + 2]}`)
        }
        // faces are wound the way their normals point, or they would be invisible (slivers in a sharp bend of thin rope aside)
        let wrong = 0
        const at = (i: number): THREE.Vector3 => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])
        for (let i = 0; i < index.length; i += 3) {
          const [a, b, c] = [at(index[i]), at(index[i + 1]), at(index[i + 2])]
          const n = b.sub(a).cross(c.sub(a))
          if (n.length() < 1e-9) continue
          let d = 0
          for (let k = 0; k < 3; k++) d += n.x * nrm[index[i + k] * 3] + n.y * nrm[index[i + k] * 3 + 1] + n.z * nrm[index[i + k] * 3 + 2]
          if (d < 0) wrong++
        }
        assert.ok(wrong <= tris * 0.01, `${name}: ${wrong} of ${tris} faces inside out`)
        if (detail === 'near') shapes.push(pos)
        g.dispose()
      }
    }
    for (let v = 1; v < shapes.length; v++) assert.ok(!same(shapes[0], shapes[v]), `${f} ${kind}: variant ${v} is its own`)
  }
}
const mesh = (f: 'stone' | 'flame', seed: number): Float32Array => data(buildPropGeometry('market-stall', createTheme(f, seed)), 'color')
assert.ok(same(mesh('stone', 4), mesh('stone', 4)), 'a seed always builds the same stall')
assert.ok(!same(mesh('stone', 4), mesh('stone', 9)))
assert.ok(!same(mesh('stone', 4), mesh('flame', 4)))
assert.throws(() => buildPropGeometry('cart' as never, createTheme('stone')))

// ---- what hangs and what glows
const lamp = buildPropGeometry('street-lantern', createTheme('gale'))
assert.ok(data(lamp, 'aGlow').some((g) => g === 1))
const swings = data(lamp, 'aHang').filter((_, i) => i % 4 === 3)
assert.ok(swings.some((k) => k > 0) && swings.some((k) => k === 0), 'the lantern swings, its post does not')
assert.ok(data(buildPropGeometry('coal-hearth', createTheme('flame')), 'aGlow').some((g) => g === 1))
assert.ok(!data(buildPropGeometry('bench', createTheme('flame')), 'aGlow').some((g) => g > 0))
let most = 0
for (let t = 0; t < 60; t += 0.05) {
  const s = swingAt(t, 3, -7, 1)
  most = Math.max(most, Math.abs(s.ax), Math.abs(s.az))
  const next = swingAt(t + 1 / 60, 3, -7, 1)
  assert.ok(Math.abs(next.ax - s.ax) < 0.006, 'gentle')
}
assert.ok(most > SWAY.angle * 0.6 && most <= SWAY.angle)
assert.equal(Math.abs(swingAt(5, 1, 1, 1, 0).ax), 0, 'still air')

// ---- districts: from a seed, nothing standing in anything, the lane open
const clear = (list: readonly PropPlacement[], what: string): void => {
  const shapes = list.map((p) => propFootprint(p))
  for (let i = 0; i < shapes.length; i++) for (let j = 0; j < i; j++) assert.ok(!polygonsOverlap(shapes[i], shapes[j]), `${what}: ${list[i].kind} in ${list[j].kind}`)
}
for (let seed = 0; seed < 25; seed++) {
  const street = layoutMarketStreet({ seed })
  assert.deepEqual(street, layoutMarketStreet({ seed }))
  clear(street, `street ${seed}`)
  assert.ok(street.filter((p) => p.kind === 'market-stall').length >= 8, `street ${seed} has stalls`)
  assert.ok(street.filter((p) => p.kind === 'street-lantern').length >= 3, `street ${seed} is lit`)
  for (const p of street) for (const c of propFootprint(p)) assert.ok(Math.abs(c.x) >= 2.2 && Math.abs(c.x) <= 6 && Math.abs(c.z) <= 20, `street ${seed}: ${p.kind}`)
  const yard = layoutForgeYard({ seed })
  clear(yard, `yard ${seed}`)
  for (const k of ['coal-hearth', 'anvil', 'quench-trough', 'weapon-rack', 'armor-rack'] as const) assert.ok(yard.some((p) => p.kind === k), `yard ${seed} has its ${k}`)
  clear(layoutWellSquare({ seed }), `square ${seed}`)
}
assert.throws(() => layoutMarketStreet({ seed: 1, width: 6 }))
// a turned copy keeps its shape: same distances, footprints turned with it
const moved = movePlacements(layoutForgeYard({ seed: 2 }), 30, -12, 1.1)
clear(moved, 'moved yard')
const solids = propColliders(moved)
assert.equal(buildShapes(solids).length, moved.length, 'the walker takes them')
assert.ok(solids.every((s) => (s.height ?? 0) > 0.4))

// ---- the cluster: hundreds of props, few draw calls, phone triangles
const town = [0, 1, 2, 3, 4, 5].flatMap((i) => movePlacements(layoutMarketStreet({ seed: i }), (i % 3) * 26 - 26, Math.floor(i / 3) * 44 - 22))
assert.ok(town.length > 250, `${town.length} props`)
const lib = new StreetPropLibrary({ theme: 'tide', seed: 1, textureSize: 64 })
const c = new StreetPropCluster({ library: lib, placements: town, near: 11 })
const cam = new THREE.PerspectiveCamera(94, 1, 0.1, 300)
cam.position.set(0, 2, -22)
c.update(1, cam)
const s = c.stats()
assert.equal(s.near + s.far, town.length)
assert.ok(s.near > 5 && s.near < 40, `${s.near} near`)
assert.ok(s.drawCalls <= 36, `${s.drawCalls} draw calls`)
assert.ok(s.triangles < 260000, `${s.triangles} triangles`)
const drawn = (): number => c.group.children.reduce((n, m) => n + (m.visible ? (m as THREE.InstancedMesh).count : 0), 0)
// each prop once: near ones all round (their shadows show), far ones only where the camera looks
const looks = [0, 1, 2, 3].map((i) => { cam.rotation.y = (i * Math.PI) / 2; c.update(1, cam); return drawn() })
cam.fov = 20
cam.updateProjectionMatrix()
c.update(1, cam)
assert.ok(drawn() < looks[3], 'a new lens is noticed at once')
assert.ok(looks.every((n) => n >= s.near && n < town.length * 0.75), looks.join())
assert.ok(looks.reduce((a, b) => a + b) >= town.length + s.near * 3, 'nothing is missed on the way round')
const all = new THREE.Object3D()
all.position.copy(cam.position)
c.update(1, all)
assert.equal(drawn(), town.length)
const kids = c.group.children.length
cam.position.set(400, 2, 0)
c.update(2, cam)
assert.equal(drawn(), 0, 'nothing from far away')
all.position.set(26, 2, 22)
c.update(3, all)
assert.equal(drawn(), town.length)
assert.equal(c.group.children.length, kids, 'walking makes nothing new')
// moved with its group, near is still near
c.group.position.set(500, 0, 0)
all.position.set(526, 2, 22)
const before = c.stats().near
c.update(4, all)
assert.equal(c.stats().near, before)
assert.ok(c.group.children.every((m) => (m as THREE.InstancedMesh).material === lib.material), 'one material')
// a prop at the edge does not flicker
const one = new StreetPropCluster({ library: lib, placements: [{ kind: 'barrel', x: 0, z: 0 }], near: 10 })
const eye = new THREE.Object3D()
const nearAt = (x: number): number => { eye.position.set(x, 0, 0); one.update(0, eye); return one.stats().near }
assert.deepEqual([nearAt(9), nearAt(10.8), nearAt(12), nearAt(10.8), nearAt(9)], [1, 1, 0, 0, 1])
one.dispose()
const single = createStreetProp('anvil', { library: lib })
assert.equal(single.object.geometry, lib.geometry('anvil'))
single.update(1)
single.dispose()
assert.ok(lib.geometry('anvil').index, 'a shared library outlives its props')
c.dispose()
lib.dispose()
lib.dispose()
const alone = createStreetProp('barrel', { theme: 'flame', seed: 2, variant: 1, textureSize: 64 })
assert.equal(alone.object.castShadow, true)
alone.dispose()

console.log('street props ok')
