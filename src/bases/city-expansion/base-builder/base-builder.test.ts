import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { MAX_PIECE_LEVEL, PIECES, PIECE_KINDS, lookOf, pieceName, refundFor, upgradeCost } from './catalog.ts'
import { BaseCity, geometryPool } from './city.ts'
import { BaseBuilderController, simplePurse } from './controller.ts'
import {
  CELL, MAX_PIECES, PLOT_HALF, addPiece, asTurn, checkPlacement, countOf, deserializeBaseLayout, duplicateLayout, emptyLayout,
  footprint, layoutProblems, nearestFree, pieceSpots, readBaseLayout, serializeBaseLayout, starterLayout, turned,
  type BaseLayoutState, type Turn,
} from './layout-state.ts'
import { materialPool } from './material.ts'
import { makePiece } from './pieces.ts'
import { SURFACES, paintSurfaces } from './surfaces.ts'

const TURNS: readonly Turn[] = [0, 1, 2, 3]
const rich = { gold: 100_000, essence: 100_000 }
const builder = (layout: BaseLayoutState = emptyLayout('stone'), have = rich) => {
  const purse = simplePurse(have)
  return { purse, c: new BaseBuilderController({ layout, purse }) }
}

// ---------- prices ----------
for (const k of PIECE_KINDS) {
  const { w, d, cost, limit } = PIECES[k]
  assert.ok(w > 0 && d > 0 && limit > 0 && cost.gold > 0, k)
  let last = 0
  for (let l = 1; l < MAX_PIECE_LEVEL; l++) {
    const up = upgradeCost(k, l)!
    assert.ok(up.gold >= last, `${k} upgrades never get cheaper`)
    last = up.gold
  }
  assert.equal(upgradeCost(k, MAX_PIECE_LEVEL), null)
  assert.ok(refundFor(k, 1).gold <= cost.gold / 2, 'taking down never earns')
  assert.deepEqual(refundFor(k, 1, true), { gold: 0, essence: 0 }, 'a gift gives nothing back')
  for (const f of FACTION_IDS) assert.ok(pieceName(k, f).length > 0)
}
assert.deepEqual([1, 2, 3, 4, 5].map(lookOf), [0, 0, 1, 1, 2])

// ---------- standing ----------
const bare = emptyLayout('stone')
assert.equal(checkPlacement(bare, 'house', 4, 4, 0).ok, true)
assert.equal(checkPlacement(bare, 'house', -13, 4, 0).reason, 'outside')
assert.equal(checkPlacement(bare, 'house', 10, 4, 0).reason, 'outside', 'its far side counts')
assert.equal(checkPlacement(bare, 'house', -1, 6, 0).reason, 'road')
const one = addPiece(bare, 'house', 4, 4, 0)
const clash = checkPlacement(one, 'wall', 6, 6, 0)
assert.equal(clash.reason, 'occupied')
assert.deepEqual(clash.cells, [{ x: 6, z: 6, free: false }, { x: 7, z: 6, free: true }])
assert.equal(checkPlacement(one, 'house', 5, 4, 0, 1).ok, true, 'a moving piece is not in its own way')
assert.equal(checkPlacement(one, 'house', 7, 4, 0).ok, true, 'side by side is fine')
// The gatehouse alone may cross the road, and only square to it, its passage over the paving.
assert.equal(checkPlacement(bare, 'gatehouse', -4, 8, 0).ok, true)
assert.equal(checkPlacement(bare, 'gatehouse', -4, 8, 2).ok, true)
assert.equal(checkPlacement(bare, 'gatehouse', -3, 8, 0).reason, 'road')
assert.equal(checkPlacement(bare, 'gatehouse', -1, 4, 1).reason, 'road')
let full = addPiece(bare, 'keep', -8, -8, 0)
assert.equal(checkPlacement(full, 'keep', 4, 4, 0).reason, 'limit')
full = { ...bare, pieces: Array.from({ length: MAX_PIECES }, (_, i) => ({ id: i + 1, kind: 'wall', x: 0, z: 0, turn: 0, level: 1 })) }
assert.equal(checkPlacement(full, 'house', 4, 4, 0).reason, 'full')

// Turning never drifts.
for (const k of PIECE_KINDS) {
  for (const t of TURNS) {
    let p: { x: number; z: number; turn: Turn } = { x: 3, z: -5, turn: t }
    for (let i = 0; i < 4; i++) p = turned(k, p.x, p.z, p.turn, 1)
    assert.deepEqual(p, { x: 3, z: -5, turn: t }, k)
    const there = turned(k, 3, -5, t, 1)
    assert.deepEqual(turned(k, there.x, there.z, there.turn, -1), { x: 3, z: -5, turn: t }, `${k} and back`)
  }
}
assert.equal(asTurn(-1), 3)
assert.deepEqual(footprint('wall', 1), { w: 1, d: 2 })
assert.deepEqual(nearestFree(one, 'house', 4, 4, 0), { x: 4, z: 1 })

// ---------- starter bases and copies ----------
for (const f of FACTION_IDS) {
  const seen = new Set<string>()
  for (let seed = 1; seed <= 25; seed++) {
    const s = starterLayout(f, seed)
    assert.deepEqual(layoutProblems(s), [], `${f} ${seed}`)
    assert.equal(countOf(s, 'keep'), 1)
    assert.equal(countOf(s, 'gatehouse'), 1)
    assert.equal(countOf(s, 'watchtower'), 4)
    assert.equal(serializeBaseLayout(s), serializeBaseLayout(starterLayout(f, seed)), 'the same every time')
    seen.add(JSON.stringify(s.pieces))
  }
  assert.ok(seen.size > 6, `${f}: seeds differ (${seen.size})`)
}
const home = starterLayout('stone', 5)
const copy = duplicateLayout(home, { faction: 'tide', seed: 9 })
assert.deepEqual(copy.pieces, home.pieces)
assert.notEqual(JSON.stringify(pieceSpots(copy).map((s) => s.variant)), JSON.stringify(pieceSpots(home).map((s) => s.variant)), 'another seed, other shapes')
const spot = pieceSpots(addPiece(bare, 'wall', 2, 4, 1))[0]
assert.deepEqual([spot.x, spot.z, spot.width, spot.depth], [2.5 * CELL, 5 * CELL, CELL, 2 * CELL])

// ---------- saving ----------
const upgraded = { ...home, plotLevel: 1, pieces: home.pieces.map((p, i) => (i % 3 ? p : { ...p, level: 4 })) }
assert.deepEqual(deserializeBaseLayout(serializeBaseLayout(upgraded)), upgraded)
for (const junk of ['', 'null', '[]', '{}', '{"v":99,"faction":"stone","pieces":[]}', '{"v":1,"faction":"mud","pieces":[]}']) assert.equal(deserializeBaseLayout(junk), null, junk)
const damaged = readBaseLayout(JSON.stringify({
  v: 1, faction: 'gale', seed: 'x', plot: 99, next: 2,
  pieces: [
    ['house', 4, 4, 0, 1, 7, 0], ['house', 5, 5, 0, 1, 8, 0], ['castle', 8, 8, 0, 1, 9, 0], ['toString', 8, 8, 0, 1, 9, 0], ['wall', 8.5, 8, 0, 1, 10, 0],
    ['wall', 9, 9, 7, 1, 11, 0], ['wall', 9, 9, 0, 99, 12, 0], ['wall', 9, 9, 0, 1, 7, 0], null, 'wall', ['lantern', 3, -4, 0, 2, 20, 1],
  ],
}))!
assert.deepEqual(damaged.layout.pieces.map((p) => p.id), [7, 20])
assert.equal(damaged.dropped, 9)
assert.equal(damaged.layout.nextId, 21, 'new pieces never take an old number')
assert.equal(damaged.layout.plotLevel, PLOT_HALF.length - 1)

// ---------- building ----------
{
  const { c, purse } = builder(emptyLayout('flame'), { gold: 330, essence: 30 })
  const saves: string[] = []
  let calls = 0
  const saver = new BaseBuilderController({ layout: emptyLayout('flame'), purse: simplePurse(rich), onSave: (json) => saves.push(json) })
  const off = saver.subscribe(() => calls++)
  saver.beginPlace('house', 5, 5)
  assert.equal(saves.length, 0, 'a ghost is not saved')
  assert.equal(calls, 1)
  saver.confirm()
  assert.equal(saves.length, 1)
  assert.equal(deserializeBaseLayout(saves[0])!.pieces.length, 1)
  off()
  saver.cancel()
  assert.equal(calls, 2)

  assert.deepEqual(c.confirm(), { ok: false, reason: 'nothing' })
  c.beginPlace('house', 6, 6)
  assert.equal(c.ghost!.blocked, null)
  assert.equal(c.confirm().ok, true)
  assert.equal(purse.read().gold, 210)
  assert.equal(c.ghost!.kind, 'house', 'the next one is in hand')
  assert.equal(c.ghost!.check.ok, true)
  assert.equal(c.confirm().ok, true)
  assert.equal(purse.read().gold, 90)
  assert.equal(c.ghost!.blocked, 'gold')
  assert.deepEqual(c.confirm(), { ok: false, reason: 'gold' })
  assert.equal(c.layout.pieces.length, 2)

  // Undo and redo move the exact price.
  assert.equal(c.undo().ok, true)
  assert.equal(c.ghost, null)
  assert.equal(purse.read().gold, 210)
  assert.equal(c.redo().ok, true)
  assert.equal(purse.read().gold, 90)
  purse.spend({ gold: 90, essence: 0 }, 'elsewhere')
  c.undo()
  purse.spend({ gold: 100, essence: 0 }, 'elsewhere')
  assert.deepEqual(c.redo(), { ok: false, reason: 'gold' }, 'cannot be paid for any more')
  assert.equal(c.redoLabel, 'Build House', 'and is still there for later')
  assert.equal(c.layout.pieces.length, 1)
}
{
  // Moving, turning, upgrading, removing.
  const { c, purse } = builder(addPiece(addPiece(emptyLayout('gale'), 'house', 4, 4, 0), 'wall', 8, 4, 0))
  const start = c.serialize()
  assert.equal(c.beginMove(1), true)
  c.moveGhost(9.5, 5.5)
  assert.equal(c.ghost!.blocked, 'occupied')
  assert.deepEqual(c.confirm(), { ok: false, reason: 'occupied' })
  c.cancel()
  assert.equal(c.serialize(), start)
  assert.equal(c.selected!.id, 1)
  c.beginMove()
  c.moveGhost(100, -100)
  assert.deepEqual([c.ghost!.x, c.ghost!.z], [9, -12], 'held on the plot')
  assert.equal(c.confirm().ok, true)
  assert.equal(purse.read().gold, rich.gold, 'moving is free')
  assert.equal(c.undo().ok, true)
  assert.equal(c.rotate(2).ok, true)
  assert.equal(c.layout.pieces[1].turn, 1)
  c.undo()
  assert.equal(c.serialize(), start)
  c.beginMove(1)
  c.confirm()
  assert.equal(c.undoLabel, null, 'put back where it was: nothing to undo')

  c.select(1)
  for (let l = 1; l < MAX_PIECE_LEVEL; l++) assert.equal(c.upgrade().ok, true)
  assert.deepEqual(c.upgrade(), { ok: false, reason: 'top-level' })
  const spent = rich.gold - purse.read().gold
  assert.ok(spent > 0)
  assert.equal(c.remove().ok, true)
  assert.equal(c.selected, null)
  assert.equal(purse.read().gold, rich.gold - spent + refundFor('house', MAX_PIECE_LEVEL).gold)
  for (let i = 0; i < MAX_PIECE_LEVEL; i++) assert.equal(c.undo().ok, true)
  assert.equal(c.serialize(), start)
  assert.deepEqual(purse.read(), rich)
  assert.deepEqual(c.undo(), { ok: false, reason: 'nothing' })
}
{
  // Walls run on along their line, either way they are turned; a new edit ends the redo line.
  for (const turn of [0, 1] as const) {
    const { c } = builder()
    c.beginPlace('wall', 6, 0, turn)
    for (let i = 0; i < 3; i++) assert.equal(c.confirm().ok, true)
    const p = c.layout.pieces
    assert.deepEqual([p[1].x - p[0].x, p[1].z - p[0].z], turn ? [0, 2] : [2, 0])
    assert.deepEqual(layoutProblems(c.layout), [])
    c.undo()
    c.beginPlace('lantern', -5, -5)
    c.confirm()
    assert.equal(c.redoLabel, null)
  }
  const { c } = builder()
  c.beginPlace('keep', -6, -6)
  c.confirm()
  assert.equal(c.ghost, null, 'only one keep')
}
{
  // Growing the land; the faction follows through undo.
  const { c } = builder()
  assert.equal(c.expandPlot().ok, true)
  c.beginPlace('house', 14, 14)
  assert.equal(c.confirm().ok, true)
  c.setFaction('tide', 4)
  assert.equal(c.undo().ok, true)
  assert.equal(c.undo().ok, true)
  assert.deepEqual([c.layout.plotLevel, c.layout.faction, c.layout.seed], [0, 'tide', 4])
  for (let i = 1; i < PLOT_HALF.length; i++) assert.equal(c.expandPlot().ok, true)
  assert.equal(c.plotCost, null)
  assert.deepEqual(c.expandPlot(), { ok: false, reason: 'plot-full' })
  // The history has an end.
  const short = new BaseBuilderController({ layout: emptyLayout('stone'), purse: simplePurse(rich), history: 2 })
  short.beginPlace('lantern', 5, 5)
  for (let i = 0; i < 4; i++) short.confirm()
  assert.deepEqual([short.undo().ok, short.undo().ok, short.undo().ok], [true, true, false])
}

// ---------- the shapes ----------
/** Eaves, banners and door steps may reach this far past the footprint. */
const OVERHANG = 0.45
for (const f of FACTION_IDS) {
  for (const k of PIECE_KINDS) {
    const { w, d, height, variants } = PIECES[k]
    for (let variant = 0; variant < variants; variant++) {
      for (const look of [0, 1, 2] as const) {
        const name = `${f} ${k} ${look}/${variant}`
        const near = makePiece(k, f, look, variant)
        const far = makePiece(k, f, look, variant, true)
        const b = near.boundingBox!
        assert.ok(b.max.x <= (w * CELL) / 2 + OVERHANG && -b.min.x <= (w * CELL) / 2 + OVERHANG, `${name} across`)
        assert.ok(b.max.z <= (d * CELL) / 2 + OVERHANG && -b.min.z <= (d * CELL) / 2 + OVERHANG, `${name} deep`)
        assert.ok(b.min.y > -0.3 && b.max.y < height + 5, `${name} high: ${b.max.y}`)
        const n = near.getAttribute('position').count / 3
        assert.ok(n < 24_000, `${name}: ${n} triangles`)
        assert.ok(far.getAttribute('position').count / 3 < Math.max(900, n * 0.45), `${name} is plainer from afar`)
        for (const g of [near, far]) {
          for (const a of ['position', 'normal', 'uv', 'color', 'aSurface']) {
            assert.ok((g.getAttribute(a).array as Float32Array).every(Number.isFinite), `${name} ${a}`)
          }
          g.dispose()
        }
      }
    }
  }
}

// ---------- the surfaces ----------
const paint = paintSurfaces('gale', 3, 32)
assert.equal(paint.color.length, 32 * 32 * 4 * SURFACES.length)
assert.deepEqual(paintSurfaces('gale', 3, 32), paint)
const differs = (a: Uint8Array, b: Uint8Array): boolean => a.some((v, i) => v !== b[i])
assert.ok(differs(paint.color, paintSurfaces('gale', 4, 32).color), 'the seed shows')
assert.ok(differs(paint.color, paintSurfaces('flame', 3, 32).color), 'the faction shows')

// ---------- a whole city ----------
{
  const city = new BaseCity(home, { textureSize: 16 })
  const twin = new BaseCity(copy, { textureSize: 16, triangles: 30_000 })
  assert.equal(city.info().pieces, home.pieces.length)
  assert.ok(city.info().calls <= 20, `${city.info().calls} calls`)
  assert.ok(twin.info().triangles < city.info().triangles / 2, 'the triangle budget holds')
  const near = city.info().calls
  city.setLayout(home, home.pieces[0].id)
  assert.equal(city.info().pieces, home.pieces.length - 1, 'the piece in hand is left out')
  city.setLayout(duplicateLayout(home, { faction: 'flame' }))
  assert.equal(city.info().calls, near)
  city.dispose()
  city.dispose()
  twin.dispose()
  assert.deepEqual([geometryPool.size, materialPool.size], [0, 0], 'everything is let go')
}

console.log('base builder: ok')
