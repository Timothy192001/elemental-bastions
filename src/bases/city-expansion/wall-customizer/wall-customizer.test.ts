// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/wall-customizer/wall-customizer.test.ts
import assert from 'node:assert/strict'
import { InstancedMesh, Mesh, type BufferGeometry } from 'three'
import { FACTION_IDS, FACTION_NAMES } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { choiceIcon } from './choiceIcons.ts'
import { planFortress } from './fortPlan.ts'
import { paintSurface, ROOF_SURFACE, WOOD_SURFACE } from './surfacePainter.ts'
import { breadthOf } from './towerParts.ts'
import { FORT_PARTS, PART_FIELDS, createFortress } from './towerCustomizer.ts'
import {
  CRESTS, MASONRY, STYLE_FIELDS, STYLE_SETS, choicesFor, defaultWallStyle, normalizeWallStyle, sameStyle, shuffledStyle, type StylePatch,
} from './wallStylePresets.ts'
import { BASE_SLOTS, WALL_STYLE_KEY, WallCustomizer, activeWallStyle, loadWallStyles, saveWallStyle } from './wallStyleStore.ts'

const ok = (v: unknown, what: string): void => assert.equal(Boolean(v), true, what)

// ---------- the choices ----------
for (const f of FACTION_IDS) {
  const choices = choicesFor(f)
  for (const field of STYLE_FIELDS) {
    const ids = choices[field].map((c) => c.id)
    ok(ids.length >= 3 && new Set(ids).size === ids.length, `${f} ${field}: at least three, no id twice`)
    ok(choices[field].every((c) => c.name.length > 2), `${f} ${field}: all named`)
  }
  // every ready-made look uses only what this faction has, or it would be quietly changed
  for (const set of STYLE_SETS[f]) for (const field of STYLE_FIELDS) ok(choices[field].some((c) => c.id === set.style[field]), `${f} ${set.id}: ${field}`)
  assert.equal(new Set(STYLE_SETS[f].map((s) => s.style.masonry)).size, MASONRY[f].length, `${f}: each masonry has a look`)
  for (const field of STYLE_FIELDS) for (const c of choices[field]) ok(!/NaN|undefined/.test(choiceIcon(field, c.id, defaultWallStyle(f))), `${field} ${c.id} icon`)
  for (const c of CRESTS[f]) {
    // inside its 100 x 100 box
    const n = [...c.path.matchAll(/-?\d+(\.\d+)?/g)].map((m) => Number(m[0]))
    ok(n.every((v) => v >= 0 && v <= 100), `${c.id} stays in its box`)
  }
  assert.deepEqual(shuffledStyle(f, 7), shuffledStyle(f, 7))
  ok([1, 2, 3, 4].some((s) => !sameStyle(shuffledStyle(f, s), shuffledStyle(f, s + 9))), 'seeds differ')
}
// the two asked for by name, per faction
const names = (f: (typeof FACTION_IDS)[number]): string => MASONRY[f].map((m) => m.name).join('|')
ok(/Frosted slate\|Glacial marble/.test(names('tide')) && /Mossy granite\|Sandstone bastion/.test(names('stone')), 'tide and stone masonry')
ok(/Obsidian basalt\|Forged iron ribs/.test(names('flame')) && /Pale limestone\|Cedar timber walkways/.test(names('gale')), 'flame and gale masonry')
assert.deepEqual(FACTION_IDS.map((f) => FACTION_NAMES[f]).sort(), ['Flame', 'Gale', 'Stone', 'Tide'])

// ---------- making anything safe ----------
for (const bad of [null, 7, 'x', [], {}, { masonry: 5 }, { roof: '__proto__' }]) assert.deepEqual(normalizeWallStyle(bad, 'gale'), defaultWallStyle('gale'))
assert.deepEqual(normalizeWallStyle(defaultWallStyle('flame'), 'tide'), defaultWallStyle('tide'))
assert.equal(normalizeWallStyle({ roof: 'dome', masonry: 'obsidian-basalt' }, 'tide').roof, 'dome')
assert.equal(normalizeWallStyle({ roof: 'dome', masonry: 'obsidian-basalt' }, 'tide').masonry, 'frosted-slate')

// ---------- storage and slots ----------
class Store {
  kept = new Map<string, string>()
  full = false
  getItem(k: string): string | null { return this.kept.get(k) ?? null }
  setItem(k: string, v: string): void {
    if (this.full) throw new Error('full')
    this.kept.set(k, v)
  }
}
const store = new Store()
const c = new WallCustomizer({ faction: 'stone', storage: store })
assert.equal(store.kept.size, 0, 'looking stores nothing')
let heard = 0
const stop = c.onChange(() => { heard++ })
c.choose({ roof: 'dome' })
assert.equal(activeWallStyle('stone', store).roof, 'dome', 'stored at once')
c.choose({ roof: 'dome' })
assert.equal(heard, 1, 'the same choice again is no change')
c.choose({ masonry: 'pale-limestone' } as StylePatch)
assert.equal(c.style.masonry, 'mossy-granite', "another faction's stone is refused")
c.useSlot(1)
ok(sameStyle(c.style, defaultWallStyle('stone')) && !c.canUndo, 'a base of its own')
c.choose({ cannon: 'mortar' })
assert.equal(activeWallStyle('stone', store).cannon, 'mortar', 'the active slot moved along')
assert.equal(loadWallStyles('stone', store).slots[0].roof, 'dome', 'and the first base was left alone')
const again = new WallCustomizer({ faction: 'stone', storage: store })
ok(again.slot === 1 && again.style.cannon === 'mortar', 'back where the player left off')
c.undo()
assert.equal(activeWallStyle('stone', store).cannon, 'signature', 'undo is stored too')
c.redo()
assert.equal(c.style.cannon, 'mortar')
stop()
// other factions' bases stay; a damaged store and a full one do no harm
ok(saveWallStyle(2, shuffledStyle('gale', 3), store), 'gale saved')
assert.equal(loadWallStyles('stone', store).slots[0].roof, 'dome')
assert.equal(loadWallStyles('gale', store).active, 2)
c.useSlot(99)
assert.equal(c.slot, 0)
store.full = true
c.choose({ roof: 'open' })
ok(!c.stored && c.style.roof === 'open', 'kept for now, and said so')
store.full = false
c.choose({ roof: 'spire' })
ok(c.stored, 'stored again')
for (const text of ['{', '[]', '{"bases":7}', '{"bases":{"stone":{"active":-1,"slots":{"0":3}}}}']) {
  store.kept.set(WALL_STYLE_KEY, text)
  const l = loadWallStyles('stone', store)
  ok(l.active === 0 && l.slots.length === BASE_SLOTS && l.slots.every((s) => sameStyle(s, defaultWallStyle('stone'))), text)
}
ok(!new WallCustomizer({ faction: 'tide', storage: null }).canUndo, 'works with no storage at all')

// ---------- pictures ----------
for (const spec of [...FACTION_IDS.flatMap((f) => MASONRY[f]), ROOF_SURFACE, WOOD_SURFACE]) {
  const n = 64
  const a = paintSurface(spec, n)
  assert.deepEqual(a.color, paintSurface(spec, n).color, `${spec.id}: the same every time`)
  // it tiles: across the seam it changes no more than it does elsewhere
  const step = (x: number): number => {
    let d = 0
    for (let y = 0; y < n; y++) d += Math.abs(a.color[(y * n + x) * 4] - a.color[(y * n + ((x + 1) % n)) * 4])
    return d / n
  }
  const inside = Array.from({ length: n - 1 }, (_, x) => step(x))
  ok(step(n - 1) <= Math.max(...inside) * 1.35 + 2, `${spec.id}: no seam`)
}

// ---------- where things stand ----------
for (const f of FACTION_IDS) for (const seed of [1, 2]) {
  const layout = starterBaseLayout(f, seed)
  const plan = planFortress(layout)
  const { inner, gateOpening: g } = layout.walls
  assert.equal(plan.runs.length, layout.walls.segments.length)
  ok(plan.towers.length >= 10 && plan.cannons.length >= 10, 'towers and cannons all round')
  for (const t of plan.towers) {
    const r = Math.max(breadthOf('round', t), breadthOf('square', t))
    const dx = Math.max(inner.minX - t.x, t.x - inner.maxX, 0), dz = Math.max(inner.minZ - t.z, t.z - inner.maxZ, 0)
    ok(Math.hypot(dx, dz) >= r - 0.01, `${t.id} leaves the yard clear`)
    ok(Math.abs(t.x) - r >= g.maxX - 0.01 || t.z < 0 || Math.abs(t.z - g.maxZ) > r, `${t.id} leaves the gate clear`)
  }
  for (const k of plan.cannons) {
    ok(plan.towers.every((t) => Math.hypot(t.x - k.x, t.z - k.z) > t.radius + 1), 'no cannon in a tower')
    // it looks out: a step forward is further from the middle
    ok(Math.hypot(k.x + Math.sin(k.yaw), k.z + Math.cos(k.yaw)) > Math.hypot(k.x, k.z), 'cannons look outward')
  }
}

// ---------- the fortress ----------
const layout = starterBaseLayout('tide', 1)
for (const f of FACTION_IDS) for (const set of STYLE_SETS[f]) {
  const fort = createFortress({ layout, style: normalizeWallStyle(set.style, f), quality: 'low' })
  const { calls, triangles } = fort.info()
  ok(calls <= 32 && triangles < 130_000, `${f} ${set.id}: ${calls} calls, ${Math.round(triangles)} triangles`)
  fort.root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const geo = o.geometry as BufferGeometry
    for (const [name, a] of Object.entries(geo.attributes)) ok(!a.array.some((v) => !Number.isFinite(v)), `${set.id} ${o.parent?.name} ${name}`)
    const n = geo.getAttribute('normal')
    for (let i = 0; i < n.count; i += 97) ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 0.02, `${set.id} ${o.parent?.name}: normals of length 1`)
  })
  fort.dispose()
}
// a change rebuilds its own parts and no others, and following a customizer needs nothing more
const live = new WallCustomizer({ faction: 'tide', storage: new Store() })
const fort = createFortress({ layout, style: live.style, quality: 'low' }).follow(live)
const meshes = (): Map<string, unknown> => new Map(FORT_PARTS.map((p) => [p, fort.root.getObjectByName(p)?.children[0]]))
for (const field of STYLE_FIELDS) {
  const before = meshes()
  const next = choicesFor('tide')[field].find((k) => k.id !== live.style[field])
  live.choose({ [field]: next?.id } as StylePatch)
  const after = meshes()
  for (const p of FORT_PARTS) assert.equal(before.get(p) !== after.get(p), PART_FIELDS[p].includes(field), `${field} and the ${p}`)
}
const doorAt = (): number[] => (fort.root.getObjectByName('gate')?.children ?? []).filter((o) => !(o instanceof Mesh)).flatMap((o) => [o.position.y, o.rotation.y])
live.choose({ gate: 'lattice' })
fort.setGate(1)
ok(doorAt()[0] > 4 && doorAt()[1] === 0, 'a lattice goes up')
live.choose({ gate: 'banded' })
ok(doorAt()[0] === 0 && doorAt()[1] > 1 && doorAt()[3] < -1, 'doors swing in, and a new gate stands as open as the old one')
const cannons = fort.root.getObjectByName('cannons')?.children[0]
ok(cannons instanceof InstancedMesh && fort.partOf(cannons) === 'cannons' && fort.partOf(null) === null, 'a touched part is known')
fort.dispose()
live.choose({ roof: 'dome' })
assert.equal(fort.root.getObjectByName('roofs')?.children.length, 0, 'it no longer follows')

console.log('wall customizer: ok')
