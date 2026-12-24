// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/build-edit-mode/build-edit-mode.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createFactionBanner, createGuardianStatue } from '../../city-details/banners-emblems-water/index.ts'
import { createBuilding } from '../../city-details/modular-buildings/index.ts'
import { PROPS } from '../../city-details/street-props/index.ts'
import { createFortressWallSegment, createWatchtower } from '../../city-details/walls-gates-towers/index.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { planCityDetails } from '../../integration/city-details/plan.ts'
import { distanceToSegment, rectPolygon } from '../../layout/index.ts'
import { GROUP_LIMIT, PIECE_KINDS, pieceInfo, type PieceKind } from './catalog.ts'
import { adoptCity } from './citySite.ts'
import { LAYOUT_KEY, LayoutHistory, loadCityLayout, nextId, normalizePieces, saveCityLayout } from './layoutStore.ts'
import { PlacementGrid, laneDistance, nextTurn, pieceArea, pieceOnRay, piecesClash, snap, type EditSite, type Piece } from './placementGrid.ts'

const Q = Math.PI / 2
let ids = 0
const at = (kind: PieceKind, x: number, z: number, yaw = 0): Piece => ({ id: ++ids, kind, x, z, yaw })

// ---- the grid
assert.equal(snap(3.4, 1), 3)
assert.equal(snap(-0.2, 0.5), 0)
assert.ok(Object.is(snap(-0.1, 1), 0), 'no minus nought in a save')
assert.equal(nextTurn(0), Q)
assert.equal(nextTurn(3 * Q), 0)
assert.equal(nextTurn(0, -1), 3 * Q)
assert.equal(nextTurn(Q + 0.2), 2 * Q, 'an odd angle goes on to a quarter')
{
  // a quarter turn takes the front from +z to +x, as everywhere in the game
  const a = pieceArea(at('merchant-house', 0, 0, Q))
  assert.ok(Math.abs(Math.max(...a.map((p) => p.x)) - 6.6) < 1e-9 && Math.abs(Math.min(...a.map((p) => p.x)) + 5.8) < 1e-9)
}

// walls join end to end, at corners and to towers, and never stand in one another
assert.ok(!piecesClash(at('wall-long', 0, 0), at('wall-long', 8, 0)))
assert.ok(piecesClash(at('wall-long', 0, 0), at('wall-long', 7, 0)))
for (const yaw of [Q, 3 * Q]) assert.ok(!piecesClash(at('wall-short', 0, 0), at('wall-short', 3, 1, yaw)), 'a corner, whichever way it faces')
assert.ok(!piecesClash(at('wall-short', 0, 0), at('watchtower', 4, 0)))
assert.ok(piecesClash(at('wall-short', 0, 0), at('barrel', 0, 1.5)), 'nothing stands in a buttress')
assert.ok(!piecesClash(at('wall-short', 0, 0), at('barrel', 1.5, 1.5)))

const box = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 }
const site: EditSite = {
  inner: box,
  lanes: [{ a: { x: 0, z: -20 }, b: { x: 0, z: 20 }, width: 6, street: true }, { a: { x: 10, z: 0 }, b: { x: 18, z: 0 }, width: 1, street: false }],
  blocked: [rectPolygon({ minX: -20, maxX: -14, minZ: -20, maxZ: -14 })],
  reserved: [rectPolygon({ minX: 14, maxX: 20, minZ: 14, maxZ: 20 })],
  people: [{ x: -10, z: 10 }],
  start: { x: 0, z: 0 },
  goals: [{ x: -18, z: 18 }, { x: -17, z: -17 }],
}
const grid = new PlacementGrid(site)
assert.equal(grid.check(at('wall-short', 8, 8), []), null)
assert.equal(grid.check(at('wall-short', 19, 8), []), 'outside')
assert.equal(grid.check(at('wall-short', 0, 8), []), 'street', 'across the street, no corner in it')
assert.equal(grid.check(at('wall-short', 4, 8), []), 'street')
assert.equal(grid.check(at('wall-short', 5, 8), []), null, 'flush with the kerb')
assert.equal(grid.check(at('barrel', 14, 0), []), 'people')
assert.equal(grid.check(at('barrel', -10, 10.5), []), 'people')
assert.equal(grid.check(at('barrel', -16, -16), []), 'blocked')
assert.equal(grid.check(at('barrel', 16, 16), []), 'blocked')
const one = at('wall-short', 8, 8)
assert.equal(grid.check(at('barrel', 8, 8), [one]), 'occupied')
assert.equal(grid.check(at('merchant-house', 10, -10), []), null)
{
  // walling a corner off: the last wall is refused; the goal inside the city's own stone never counted
  const three = [at('wall-long', -16, 13), at('wall-short', -11, 14, Q)]
  assert.equal(grid.check(three[0], []), null)
  assert.equal(grid.check(three[1], [three[0]]), null)
  assert.equal(grid.check(at('wall-short', -11, 18, Q), three), 'cut-off')
  assert.ok(grid.connected(three))
}
{
  const lots: Piece[] = Array.from({ length: GROUP_LIMIT.tower }, (_, i) => at('watchtower', 100 + i * 10, 0))
  assert.equal(grid.check(at('watchtower', 8, 8), lots), 'limit')
  assert.equal(grid.check(at('barrel', 8, 8), lots), null)
}
assert.equal(laneDistance({ x: -5, z: 0 }, { x: 5, z: 0 }, rectPolygon({ minX: -1, maxX: 1, minZ: -1, maxZ: 1 })), 0)
assert.equal(laneDistance({ x: -5, z: 3 }, { x: 5, z: 3 }, rectPolygon({ minX: -1, maxX: 1, minZ: -1, maxZ: 1 })), 2)

// ---- pointing
{
  const house = at('merchant-house', 0, 0)
  const barrel = at('barrel', 0, 12)
  assert.equal(pieceOnRay([barrel, house], [0, 20, 30], [0, -0.6, -1]), house)
  assert.equal(pieceOnRay([barrel, house], [0, 10, 12], [0, -1, 0]), barrel)
  assert.equal(pieceOnRay([barrel, house], [30, 10, 12], [0, -1, 0]), null)
  const turned = at('wall-long', 0, 0, Q)
  assert.equal(pieceOnRay([turned], [0, 10, 3.5], [0, -1, 0]), turned)
  assert.equal(pieceOnRay([turned], [3.5, 10, 0], [0, -1, 0]), null)
}

// ---- history and save
{
  const h = new LayoutHistory([one])
  assert.ok(!h.changed && !h.canUndo && !h.undo())
  h.commit([])
  assert.ok(h.changed && h.canUndo)
  h.commit([one])
  assert.ok(!h.changed, 'back where it was, by hand')
  assert.ok(h.undo() && h.pieces.length === 0 && h.redo() && h.pieces[0] === one && !h.redo())
  h.undo()
  h.commit([one, one])
  assert.ok(!h.canRedo)
  assert.equal(nextId([{ ...one, id: 41 }]), 42)
  assert.equal(nextId([]), 1)
}
const memory = (): Storage & { all: Map<string, string> } => {
  const all = new Map<string, string>()
  return { all, getItem: (k: string) => all.get(k) ?? null, setItem: (k: string, v: string) => void all.set(k, v) } as unknown as Storage & { all: Map<string, string> }
}
{
  const s = memory()
  assert.equal(loadCityLayout('stone', s), null)
  const pieces: Piece[] = [at('wall-long', 8, -4, Q), { ...at('merchant-house', 3.25, 1, 0.2), scale: 0.9, variant: 1 }]
  assert.ok(saveCityLayout('stone', pieces, s) && saveCityLayout('tide', [], s))
  const got = loadCityLayout('stone', s)!
  assert.deepEqual(got.map((p) => [p.kind, p.x, p.z, p.scale, p.variant]), [['wall-long', 8, -4, undefined, undefined], ['merchant-house', 3.25, 1, 0.9, 1]])
  assert.ok(Math.abs(got[0].yaw - Q) < 1e-3 && !piecesClash(got[0], { ...got[0], id: 9, z: 4 }), 'walls still join after a save')
  assert.deepEqual(loadCityLayout('tide', s), [], 'an emptied city stays empty')
  assert.equal(loadCityLayout('gale', s), null)
  s.all.set(LAYOUT_KEY, '{oops')
  assert.equal(loadCityLayout('stone', s), null)
  const newer = JSON.stringify({ version: 99, cities: { stone: [{ new: 1 }] } })
  s.all.set(LAYOUT_KEY, newer)
  assert.equal(loadCityLayout('stone', s), null)
  assert.ok(!saveCityLayout('stone', pieces, s) && s.all.get(LAYOUT_KEY) === newer, 'a newer save is left alone')
  assert.ok(!saveCityLayout('stone', pieces, { getItem: () => null, setItem: () => { throw new Error('full') } }))
  assert.deepEqual(normalizePieces([null, 4, { kind: 'toString', x: 0, z: 0, yaw: 0 }, { kind: 'well', x: NaN, z: 0, yaw: 0 }, { kind: 'well', x: 1, z: 2, yaw: 0, scale: 900 }]), [{ id: 1, kind: 'well', x: 1, z: 2, yaw: 0 }])
  assert.equal(normalizePieces(Array.from({ length: 500 }, () => ({ kind: 'barrel', x: 0, z: 0, yaw: 0 }))).length, GROUP_LIMIT.decoration)
}

// ---- the real cities
for (const faction of FACTION_IDS) {
  const plan = planCityDetails(faction)
  const before = plan.lots.length + plan.props.length
  const city = adoptCity(plan)
  assert.equal(plan.lots.length + plan.props.length + city.starter.length, before, 'taken over, not lost or doubled')
  assert.deepEqual(plan.lots.map((l) => l.prefab).sort(), ['craftsman-guildhall', 'watch-gate-annex'], 'the Citadel and the smithy stay')
  assert.ok(city.starter.length > 20)
  const real = city.site(plan.layout.solids.filter((s) => s.id !== 'keep').map((s) => ({ kind: 'poly' as const, points: s.area.map((p) => [p.x, p.z] as const) })))
  const g = new PlacementGrid(real)
  assert.ok(g.connected(city.starter), `${faction}: every door can be walked to`)
  // a wall right across the avenue, and one before the gate
  assert.equal(g.check(at('wall-long', 0, 20), []), 'street')
  assert.equal(g.check(at('wall-short', 0, 36), []), 'street')
  // a full city takes no other house until one goes
  const others = city.starter.filter((p) => pieceInfo(p.kind).group !== 'building')
  assert.equal(g.check(at('courtyard-shrine', -28, 31), city.starter), 'occupied', faction)
  assert.equal(g.check(at('courtyard-shrine', -28, 31), others), null, faction)
  const street = plan.layout.paths[0]
  for (const l of real.lanes) assert.ok(Number.isFinite(l.a.x + l.b.x))
  assert.ok(distanceToSegment(street.start, street.end, 0, 10) === 0)
}

// ---- the footprints are those of what is drawn
for (const kind of PIECE_KINDS) {
  const { box, spur, source, height } = pieceInfo(kind)
  const fits = (b: THREE.Box3, slack: number, what: string): void => {
    assert.ok(b.min.x >= box.x0 - slack && b.max.x <= box.x1 + slack && b.min.z >= box.z0 - slack && b.max.z <= Math.max(box.z1, spur?.z1 ?? 0) + slack, `${what}: ${JSON.stringify([b.min, b.max])}`)
  }
  if (source.by === 'prop') {
    const p = PROPS[source.prop]
    const cx = p.cx ?? 0
    const cz = p.cz ?? 0
    fits(new THREE.Box3(new THREE.Vector3(cx - p.hx, 0, cz - p.hz), new THREE.Vector3(cx + p.hx, p.height, cz + p.hz)), 0.001, kind)
    continue
  }
  for (const faction of FACTION_IDS) {
    if (source.by === 'building') {
      const b = createBuilding(source.prefab, { faction, detail: 'far' })
      fits(b.meta.bounds, 0.15, `${faction} ${kind}`)
      b.dispose()
    } else if (source.by === 'wall' || source.by === 'tower') {
      const m = source.by === 'wall'
        ? createFortressWallSegment({ faction, wallLength: source.length, height: source.height, thickness: source.thickness, detail: 'lite', textureSize: 64 })
        : createWatchtower({ faction, radius: source.radius, height: source.height, detail: 'lite', textureSize: 64 })
      for (const c of m.colliders) fits(new THREE.Box3(new THREE.Vector3(c.min.x, 0, c.min.z), new THREE.Vector3(c.max.x, 1, c.max.z)), 0.01, `${faction} ${kind} ${c.kind}`)
      m.dispose()
    } else {
      const m = source.by === 'statue' ? createGuardianStatue({ faction, detail: 'low' }) : createFactionBanner({ faction, detail: 'low' }, { kind: 'war' })
      const b = new THREE.Box3().setFromObject(m.object)
      if (source.by === 'statue') fits(b, 0.1, `${faction} ${kind}`)
      assert.ok(Math.abs(b.max.y - height) < 1, `${faction} ${kind} is ${b.max.y} m tall`)
      m.dispose()
    }
  }
}
console.log('build-edit-mode.test.ts ok')
