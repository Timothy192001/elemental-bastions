// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-tower-traps/siege-tower-traps.test.ts
// (with a faction's name: only that one's raids)
import assert from 'node:assert/strict'
import type * as THREE from 'three'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/defense.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { readProgression, saveProgression } from '../../progression/store.ts'
import { TRAP_SPOTS } from '../combat-siege/adapters/traps.ts'
import plugin from './register.ts'
import { PADS, TRAPS, TRAP_KINDS, TrapField, readLayout, refund, type SiegeTrapKind, type TrapBlow, type TrapFoe, type TrapLayout } from './rules.ts'
import { TRAPS_KEY, buyTrap, loadTraps, readCoins, sellTrap } from './store.ts'
import { SiegeTraps } from './works.ts'

const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
const FRAME = { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }

function city(faction: FactionId): CityDefense {
  const layout = starterBaseLayout(faction, 1)
  const walls = buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' }))
  const materials = new Map<string, THREE.Material>()
  walls.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  return new CityDefense({ faction, layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
}
/** (three.js asks the page for a picture for the rock's textures; the city must find no page, or it paints) */
function over(d: CityDefense): SiegeTraps {
  const g = globalThis as { document?: unknown }
  g.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) }
  const s = new SiegeTraps(d)
  delete g.document
  return s
}
const same = (kind: SiegeTrapKind): TrapLayout => Object.fromEntries(PADS.map((p) => [p.id, kind]))

const kept = new Map<string, string>()
let full = ''
;(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => { if (k === full) throw new Error('full'); kept.set(k, v) },
  removeItem: (k: string) => kept.delete(k),
}

// ---- where they lie ----

for (const p of PADS) {
  for (const k of TRAP_KINDS) {
    const s = TRAPS[k]
    assert.ok(Math.abs(p.x) - s.hx >= 1.5, `${p.id} ${k}: three metres stay open down the road`)
    assert.ok(p.z - s.hz > 47.5, 'clear of the doors and the ram at them')
    for (const o of PADS) if (o !== p && o.x === p.x) assert.ok(Math.abs(o.z - p.z) > s.hz + 2 + 0.7, `${p.id} and ${o.id}`)
    for (const t of TRAP_SPOTS) assert.ok(Math.abs(t.x - p.x) > s.hx + 2.2 || Math.abs(t.z - p.z) > s.hz + 2.2, `${p.id} ${k}: not on the raid's own ${t.kind}`)
  }
}

// ---- how they work ----

{
  const foe = (id: number, x: number, z: number): TrapFoe => ({ id, x, y: 0, z, r: 0.4, hp: 100 })
  /** One trap, `foes` standing about, for so long: what each was dealt. */
  const run = (kind: SiegeTrapKind, seconds: number, foes: TrapFoe[], step = 1 / 60, live = true): { hits: { id: number; at: number; blow: TrapBlow }[]; said: string[]; field: TrapField } => {
    const hits: { id: number; at: number; blow: TrapBlow }[] = []
    const said: string[] = []
    let at = 0
    const field = new TrapField({ hurt: (id, blow) => { if (blow.damage) hits.push({ id, at, blow }) }, onEvent: (w) => said.push(w) })
    field.lay({ 'mid-left': kind })
    field.setLive(live)
    for (; at < seconds; at += step) field.update(step, foes)
    return { hits, said, field }
  }
  for (const k of TRAP_KINDS) {
    const s = TRAPS[k]
    assert.equal(run(k, 5, [foe(1, 4, 75)], 1 / 60, false).hits.length, 0, 'none between waves')
    assert.equal(run(k, 5, [foe(1, -4, 75)]).said.length, 0, 'the other side of the road is safe')
    assert.equal(run(k, 5, [{ ...foe(1, 4, 75), y: 2 }]).said.length, 0, 'nor from the air')
    assert.equal(run(k, 5, [{ ...foe(1, 4, 75), hp: 0 }]).said.length, 0)
    const beside = foe(2, 4 + s.hx + s.reach, 75)
    const per = s.every ? Math.round(s.active / s.every) : 1
    for (const step of [1 / 120, 1 / 60, 1 / 30, 0.1, 0.5]) {
      const { hits, said } = run(k, s.fuse + s.active + s.cooldown - 0.6, [foe(1, 4, 75), beside], step)
      assert.deepEqual(said, ['triggered', 'fired'], `${k} once at ${step}`)
      assert.deepEqual([1, 2].map((id) => hits.filter((h) => h.id === id).length), [per, per], `${k}: ${per} hits at a step of ${step}`)
    }
    assert.ok(run(k, 3, [foe(1, 4, 75)]).hits[0].at >= s.fuse - 1 / 30)
    assert.equal(run(k, s.fuse + s.active + s.cooldown + s.fuse + 0.4, [foe(1, 4, 75)]).said.length, 4, 'armed again')
    assert.ok(run(k, 1, [foe(1, 4, 75)]).hits[0].blow.dirZ === 1, 'back up the road')
  }
  // laid anew: what stays goes on, and the next wave finds all ready
  const { field } = run('oil-trough', 2, [foe(1, 4, 75)])
  field.lay({ 'mid-left': 'oil-trough', 'far-left': 'gust-vent' })
  assert.deepEqual(field.traps.map((t) => t.phase), ['armed', 'active'])
  field.setLive(false)
  field.setLive(true)
  assert.ok(field.traps.every((t) => t.phase === 'armed'))
}

// ---- the shop: paid and laid, or nothing changes ----

{
  const coins = (n: number): void => { saveProgression({ ...readProgression(), coins: n }) }
  coins(100)
  assert.ok(buyTrap('flame', 'far-left', 'oil-trough').ok)
  assert.equal(readCoins(), 40)
  assert.equal(buyTrap('flame', 'far-left', 'spike-barricade').ok, false, 'one a pad')
  assert.match(buyTrap('flame', 'far-right', 'gust-vent').text, /10 more Coins/)
  assert.equal(buyTrap('flame', 'moon', 'spike-barricade').ok, false)
  assert.equal(readCoins(), 40)
  assert.deepEqual(loadTraps('flame'), { 'far-left': 'oil-trough' })
  assert.deepEqual(loadTraps('tide'), {}, 'each city its own')
  assert.ok(sellTrap('flame', 'far-left').ok)
  assert.equal(readCoins(), 70)
  assert.equal(sellTrap('flame', 'far-left').ok, false)
  for (const k of TRAP_KINDS) assert.ok(refund(k) < TRAPS[k].price)
  full = TRAPS_KEY
  assert.equal(buyTrap('flame', 'far-left', 'spike-barricade').ok, false)
  assert.equal(readCoins(), 70, 'no room: nothing is paid')
  full = ''
  assert.ok(buyTrap('flame', 'far-left', 'spike-barricade').ok)
  full = TRAPS_KEY
  assert.equal(sellTrap('flame', 'far-left').ok, false)
  assert.equal(readCoins(), 10)
  coins(100)
  full = 'eb_progression_v1'
  assert.equal(buyTrap('flame', 'near-left', 'spike-barricade').ok, false)
  assert.equal(readCoins(), 100)
  assert.deepEqual(loadTraps('flame'), { 'far-left': 'spike-barricade' }, 'not laid unpaid')
  full = ''
  for (const bad of ['{', '7', 'null', '{"cities":{"stone":{"far-left":"nuke","x":"oil-trough","mid-left":"gust-vent"}}}']) {
    kept.set(TRAPS_KEY, bad)
    for (const f of FACTION_IDS) assert.deepEqual(loadTraps(f), f === 'stone' && bad.length > 9 ? { 'mid-left': 'gust-vent' } : {})
  }
  assert.deepEqual(readLayout(['oil-trough']), {})
  assert.deepEqual(readLayout({ 'far-left': 'toString' }), {})
}

// ---- over a raid ----

const lay = (f: FactionId, layout: TrapLayout): void => { kept.set(TRAPS_KEY, JSON.stringify({ version: 1, cities: { [f]: layout } })) }

{
  // nothing laid: nothing in the picture; and nothing left behind
  kept.delete(TRAPS_KEY)
  const d = city('tide')
  const before = Object.keys(d).sort()
  const bare = over(d)
  assert.equal(bare.looks, null)
  bare.dispose()
  lay('tide', { 'far-left': 'oil-trough', 'far-right': 'snare-rune', 'mid-left': 'spike-barricade', 'mid-right': 'gust-vent', 'near-left': 'gust-vent', 'near-right': 'oil-trough' })
  const s = over(d)
  const meshes = s.looks!.group.children as THREE.InstancedMesh[]
  for (let i = 0; i < 30 && s.fired < 6; i += 1 / 30) d.update(1 / 30, FRAME)
  const shown = meshes.filter((m) => m.visible)
  let triangles = 0
  for (const m of shown) triangles += (m.count * (m.geometry.index?.count ?? m.geometry.attributes.position.count)) / 3
  console.log('draw calls', shown.length, 'triangles', triangles, 'fired', s.fired)
  assert.ok(meshes.length <= 8 && triangles < 16000)
  assert.ok(s.fired > 0)
  const other = d.update
  d.update = (dt, f) => other.call(d, dt, f)
  s.dispose()
  const { fired } = s
  for (let i = 0; i < 20; i += 1 / 20) d.update(1 / 20, FRAME)
  assert.equal(s.fired, fired, 'taken off under somebody else\'s wrapping, it only passes on')
  assert.equal(d.group.getObjectByName('siege-tower-traps'), undefined)
  delete (d as { update?: unknown }).update
  assert.deepEqual(Object.keys(d).sort(), before)
  d.dispose()
}

// ---- whole raids: nobody does anything at the gate ----

{
  type End = { wave: number; held: boolean; felled: number; seconds: number }
  const play = (f: FactionId, layout: TrapLayout): End => {
    lay(f, layout)
    const d = city(f)
    const s = over(d)
    let seconds = 0
    for (; seconds < 700 && !d.raid.over; seconds += 1 / 20) d.update(1 / 20, FRAME)
    const { wave, felled, phase } = d.raid
    s.dispose()
    d.dispose()
    return { wave, held: phase === 'held', felled, seconds: Math.round(seconds) }
  }
  const better = (a: End, b: End): boolean => (a.held && !b.held) || (a.held === b.held && (a.felled > b.felled || (a.held ? a.seconds < b.seconds : a.seconds > b.seconds)))
  const { argv } = (globalThis as unknown as { process: { argv: string[] } }).process
  for (const f of argv[2] ? [argv[2] as FactionId] : FACTION_IDS) {
    const none = play(f, {})
    const kinds = Object.fromEntries(TRAP_KINDS.map((k) => [k, play(f, same(k))])) as Record<SiegeTrapKind, End>
    console.log(f, JSON.stringify({ none, ...kinds }))
    for (const k of TRAP_KINDS) assert.ok(better(kinds[k], none), `${f}: six of ${k} are felt`)
  }
}

{
  // the plugin: nothing outside the city, and a clean end
  const heard: string[] = []
  ;(globalThis as { window?: unknown }).window = { addEventListener: (t: string) => heard.push(`+${t}`), removeEventListener: (t: string) => heard.push(`-${t}`) }
  const off = plugin.mount!({} as never) as () => void
  plugin.update!({ mode: 'duel', hook: () => { throw new Error('not asked') } } as never, 0.016)
  plugin.onModeChange!({} as never, 'menu')
  off()
  assert.deepEqual(heard, ['+keydown', '-keydown'])
}
console.log('siege-tower-traps ok')
