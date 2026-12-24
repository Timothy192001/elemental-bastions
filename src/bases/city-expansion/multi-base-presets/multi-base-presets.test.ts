import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { BaseWalker, WALKER, buildShapes, pushOut } from '../../walker/index.ts'
import {
  CELL, MAX_PIECES, PLOT_HALF, addPiece, baseStats, changePiece, countOf, dropPiece, emptyLayout, isEnclosed, layoutToBuilder,
  packLayout, pieceAt, placeBlock, quarterTurn, restyle, unpackLayout, walkSite, type BaseLayout,
} from './baseLayout.ts'
import { BASE_SLOTS_KEY, MAX_BASES, NAME_MAX, createBaseSlotStore, freeName, readSlots, tidyName, type SlotStorage } from './baseSlotStore.ts'
import { MAX_LEVEL, PIECES, PIECE_KINDS } from './pieces.ts'
import { BASE_PRESETS, presetById } from './presetCatalog.ts'

// ---------- the eight blueprints ----------

assert.equal(BASE_PRESETS.length, 8)
assert.equal(new Set(BASE_PRESETS.map((p) => p.id)).size, 8)
assert.equal(new Set(BASE_PRESETS.map((p) => p.name)).size, 8)
for (const f of FACTION_IDS) {
  assert.deepEqual(BASE_PRESETS.filter((p) => p.faction === f).map((p) => [p.size, p.level]), [['compact', 1], ['grand', 5]], f)
}
// No two share a plan, not even in another style.
const plan = (l: BaseLayout): string => JSON.stringify(l.pieces.map((p) => [p.kind, p.x, p.z, p.turn]).sort())
assert.equal(new Set(BASE_PRESETS.map((p) => plan(p.layout))).size, 8)

for (const p of BASE_PRESETS) {
  const { layout } = p
  assert.equal(layout.faction, p.faction, p.id)
  assert.ok(layout.pieces.length <= MAX_PIECES)
  // Everything a base needs, and nothing the builder would refuse: a round trip through its JSON drops no piece.
  for (const k of ['keep', 'workshop', 'training-yard', 'gatehouse', 'fountain', 'monument', 'storehouse', 'garden', 'lantern'] as const) {
    assert.ok(countOf(layout, k) >= 1, `${p.id} has a ${k}`)
  }
  assert.ok(countOf(layout, 'stall') >= 3, `${p.id} market`)
  assert.ok(countOf(layout, 'watchtower') >= 4 && countOf(layout, 'wall') >= 20, `${p.id} walls`)
  const back = unpackLayout(JSON.parse(layoutToBuilder(layout)))
  assert.equal(back?.dropped, 0, p.id)
  assert.deepEqual(back?.layout, layout, p.id)
  assert.ok(layout.pieces.every((q) => q.gift && q.level === p.level), `${p.id} level`)

  const stats = baseStats(layout)
  assert.equal(stats.level, p.level, p.id)
  assert.ok(stats.enclosed, `${p.id} wall has no gap`)

  // On foot, with the walker's own collisions: out of the gate, and to every door.
  const site = walkSite(layout)
  const shapes = buildShapes(site.colliders)
  const free = (x: number, z: number): boolean => {
    const at = pushOut(shapes, x, z, WALKER.radius)
    return at.free && Math.hypot(at.x - x, at.z - z) < 1e-6
  }
  assert.ok(free(site.spawn.x, site.spawn.z), `${p.id} spawn is clear`)
  const seen = new Set<string>(['0,0'])
  const queue: [number, number][] = [[0, 0]]
  for (let q = queue.pop(); q; q = queue.pop()) {
    for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
      const [x, z] = [q[0] + dx, q[1] + dz]
      const k = `${x},${z}`
      if (seen.has(k) || !free(x, z)) continue
      seen.add(k)
      queue.push([x, z])
    }
  }
  const reached = [...seen].map((k) => k.split(',').map(Number))
  for (const at of site.points) {
    assert.ok(reached.some(([x, z]) => Math.hypot(x - at.x, z - at.z) < 1), `${p.id}: ${at.zoneId} at ${at.x},${at.z} can be walked to`)
  }
  assert.equal(new Set(site.points.map((a) => a.zoneId)).size, site.points.length, `${p.id} prompt ids`)
  for (const id of ['blacksmith', 'army', 'marketplace', 'war-gate', 'keep']) assert.ok(site.points.some((a) => a.zoneId === id), `${p.id} ${id}`)
}
for (const f of FACTION_IDS) {
  const [a, b] = ['compact', 'grand'].map((s) => baseStats(presetById(`${f}-${s}`)!.layout))
  assert.ok(b.defense > a.defense * 2 && b.army > a.army * 5 && b.buildings > a.buildings * 2, `${f} grows`)
  assert.ok(b.defense <= 100)
}

// Really walked: straight down the avenue and through the gatehouse.
{
  const site = walkSite(presetById('stone-grand')!.layout)
  const w = new BaseWalker({ ...site, onInteract: () => {} })
  for (let i = 0; i < 60 * 25; i++) w.update(1 / 60, { moveX: 0, moveY: 1, sprint: true, lookX: 0, lookY: 0, wheel: 0, interact: false })
  assert.ok(w.state.z > site.half - 1, `stopped at ${w.state.z}`)
}

// ---------- the rules ----------

let l = emptyLayout('gale', 3)
assert.equal(placeBlock(l, 'house', -1, 4, 0), 'road')
assert.equal(placeBlock(l, 'house', 10, 4, 0), 'outside')
assert.equal(placeBlock(l, 'gatehouse', -4, 10, 0), null, 'a gatehouse may cross the road')
assert.equal(placeBlock(l, 'gatehouse', -5, 10, 0), 'road', 'but only with its passage over it')
l = addPiece(l, 'keep', 3, 3, 0)
assert.equal(placeBlock(l, 'house', 5, 5, 0), 'occupied')
assert.equal(placeBlock(l, 'keep', -9, -9, 0), 'limit')
assert.equal(placeBlock(l, 'keep', 4, 3, 0, 1), null, 'a piece is not in its own way')
assert.equal(pieceAt(l, 8, 8)?.id, 1)
assert.equal(pieceAt(l, 9, 8), null)
let t = { kind: 'gatehouse' as const, x: -4, z: 10, turn: 0 as const }
for (let i = 0; i < 4; i++) t = { ...t, ...quarterTurn(t) } as typeof t
assert.deepEqual(t, { kind: 'gatehouse', x: -4, z: 10, turn: 0 }, 'four turns end where they began')

// A hole in the wall costs half the points; higher levels and more pieces are always worth more.
const compact = presetById('tide-compact')!.layout
const holed = dropPiece(compact, compact.pieces.find((p) => p.kind === 'wall')!.id)
assert.equal(isEnclosed(holed), false)
assert.ok(baseStats(holed).defense < baseStats(compact).defense)
const raised = changePiece(compact, compact.pieces[0].id, { level: 2 })
assert.ok(baseStats(raised).defense >= baseStats(compact).defense)
assert.deepEqual(baseStats(emptyLayout('tide')), { level: 1, defense: 0, army: 0, buildings: 0, enclosed: false })
assert.equal(plan(restyle(compact, 'flame')), plan(compact))
assert.equal(restyle(compact, 'flame').faction, 'flame')

// Broken files.
for (const bad of [null, 5, [], {}, { v: 2, faction: 'tide', pieces: [] }, { v: 1, faction: 'mud', pieces: [] }]) assert.equal(unpackLayout(bad), null)
const messy = unpackLayout({
  v: 1, faction: 'stone', seed: 1, plot: 99, next: 2,
  pieces: [['house', 3, 3, 0, 1, 7, 0], ['house', 3, 3, 0, 1, 8, 0], ['constructor', 9, 9, 0, 1, 9, 0], ['house', 9, 9, 5, 1, 10, 0], ['house', 9, 9, 0, 99, 11, 0], ['house', 9, 9, 0, 1, 7, 0], null, 'x'],
})
assert.equal(messy?.dropped, 7)
assert.equal(messy?.layout.pieces.length, 1)
assert.equal(messy?.layout.nextId, 8)
assert.equal(messy?.layout.plotLevel, PLOT_HALF.length - 1)

// ---------- the slots ----------

function memory(): SlotStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}

const disk = memory()
const store = createBaseSlotStore(disk)
assert.equal(store.active(), null)
let told = 0
const stop = store.onChange(() => told++)
const first = store.create(compact, '  Harbour\n One ', 'tide-compact')
assert.ok(first.ok && first.base.name === 'Harbour One' && first.base.from === 'tide-compact')
assert.equal(store.active()?.name, 'Harbour One', 'the first base is defended at once')
const copy = store.duplicate(first.ok ? first.base.id : '')
assert.ok(copy.ok && copy.base.name === 'Harbour One 2' && copy.base.id !== 'base-1')
assert.equal(store.active()?.id, 'base-1', 'a copy does not take over')
// Changing the copy leaves the first alone, and it is all still there on the next visit.
store.save('base-2', { layout: holed })
assert.ok(store.rename('base-2', 'Drydock').ok)
assert.deepEqual(store.rename('base-2', ' \n '), { ok: false, reason: 'name' })
assert.ok(store.setActive('base-2').ok)
const again = createBaseSlotStore(disk)
assert.deepEqual(again.slots(), store.slots())
assert.deepEqual(again.get('base-1')?.layout, compact)
assert.equal(again.active()?.name, 'Drydock')
assert.equal(told, 5)
stop()

// A second tab's work is not undone by the first.
assert.ok(again.create(compact, 'From the other tab').ok)
assert.ok(store.create(compact, 'From this one').ok)
assert.equal(store.slots().bases.length, 4)
assert.ok(store.create(compact, 'Fifth').ok)
assert.equal(store.slots().bases.length, MAX_BASES)
assert.deepEqual(store.create(compact, 'Sixth'), { ok: false, reason: 'full' })
assert.deepEqual(store.duplicate('base-1'), { ok: false, reason: 'full' })
assert.deepEqual(store.remove('base-77'), { ok: false, reason: 'missing' })

// Out and back in on another device.
const all = store.export()
const other = createBaseSlotStore(memory())
const taken = other.import(all)
assert.ok(taken.ok && taken.added.length === 5 && taken.dropped === 0 && taken.noRoom === 0)
assert.deepEqual(other.slots().bases.map((b) => b.name), store.slots().bases.map((b) => b.name))
assert.deepEqual(other.import(all), { ok: false, reason: 'full' })
other.remove('base-5')
const more = other.import(store.export())
assert.ok(more.ok && more.added.length === 1 && more.noRoom === 4)
const single = createBaseSlotStore(memory())
assert.ok(single.import(store.export('base-2')).ok)
assert.equal(single.active()?.name, 'Drydock')
// The base builder's own string comes in too, and nothing that comes in can be sold.
const bare = { ...packLayout(compact), pieces: compact.pieces.map((p) => [p.kind, p.x, p.z, p.turn, p.level, p.id, 0]) }
assert.ok(single.import(JSON.stringify(bare)).ok)
assert.ok(single.slots().bases[1].layout.pieces.every((p) => p.gift))
for (const bad of ['', 'hello', '[]', '{}', '{"format":"elemental-bases-designs","v":1,"bases":[{}]}', `"${'x'.repeat(500_000)}"`]) {
  assert.deepEqual(single.import(bad), { ok: false, reason: 'unreadable' }, bad.slice(0, 20))
}

// Taking down the defended base hands over to its neighbour; the last one leaves none.
assert.equal(store.active()?.id, 'base-2')
store.remove('base-2')
assert.equal(store.active()?.id, store.slots().bases[1].id)
for (const b of store.slots().bases) store.remove(b.id)
assert.deepEqual([store.active(), store.slots().bases.length], [null, 0])
const fresh = store.create(compact, 'New')
assert.ok(fresh.ok && fresh.base.id === 'base-6', 'an id is never used twice')

// Storage that is broken, shut, or from the future.
assert.deepEqual(readSlots('{oops'), { bases: [], active: null, next: 1 })
disk.data.set(BASE_SLOTS_KEY, '{"v":9,"bases":[]}')
assert.deepEqual(store.create(compact, 'x'), { ok: false, reason: 'newer' })
assert.equal(disk.data.get(BASE_SLOTS_KEY), '{"v":9,"bases":[]}', 'newer bases are left alone')
const shut = createBaseSlotStore({
  getItem: () => { throw new Error('shut') },
  setItem: () => { throw new Error('shut') },
})
assert.ok(shut.create(compact, 'Only here').ok)
assert.equal(shut.persisted, false)
assert.equal(shut.active()?.name, 'Only here')

assert.equal([...tidyName('x'.repeat(99))].length, NAME_MAX)
assert.equal(tidyName('\u0000\u202e  '), '')
assert.equal(freeName('Keep 2', ['Keep 2', 'Keep 3']), 'Keep 4')
assert.ok([...freeName('y'.repeat(NAME_MAX), ['y'.repeat(NAME_MAX)])].length <= NAME_MAX)
assert.ok(PIECE_KINDS.every((k) => PIECES[k].limit > 0) && MAX_LEVEL === 5 && CELL === 2)

console.log('multi-base presets: ok')
