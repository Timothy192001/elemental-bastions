// The twelve formations, whole sieges and raids with and without them, and what they cost.
// node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/squad-formations/squad-formations.test.ts
import assert from 'node:assert/strict'
import type * as THREE from 'three'
import * as YUKA from 'yuka'
import { SOLDIER_ORDERS } from '../../bases/city-expansion/wall-defense/soldierOrders.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityDefense, RAIDERS as REAL, type CityDefenseOptions } from '../../bases/integration/city-defense/defense.ts'
import { MATCH, SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { COMMAND_IDS } from '../../bases/siege/commands/index.ts'
import { isFit, yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import { WavePacer } from '../siege-wave-pacing/pacer.ts'
import { NAMES, SEEN, TACTICS, answerTo, ofCommand, ofOrder, ofPost, placesOf, type Place, type Tactic } from './formations.ts'
import { RAIDERS, ROAD, RaidFormations } from './raid.ts'
import { SiegeFormations } from './siege.ts'

const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number }; argv: string[] } }
const gapOf = (at: readonly { x: number; z: number }[]): number => {
  let least = Infinity
  at.forEach((a, i) => at.forEach((b, j) => j > i && (least = Math.min(least, Math.hypot(a.x - b.x, a.z - b.z)))))
  return least
}
const flat = (p: readonly Place[]) => p.map((s) => ({ x: s.right, z: -s.back }))
const span = (v: readonly number[]): number => Math.max(...v) - Math.min(...v)

// ---- the formations ----
for (let n = 1; n <= ROAD.most; n++) {
  for (const t of TACTICS) {
    for (const f of FACTION_IDS) {
      const at = placesOf(f, t, n)
      assert.equal(at.length, n)
      assert.deepEqual([at[0].right + 0, at[0].back + 0], [0, 0], `${f} ${t}: the leader is where the squad is`)
      if (n > 1) assert.ok(gapOf(flat(at)) >= 1.2, `${f} ${t} of ${n}: ${gapOf(flat(at))} m apart`)
      assert.ok(at.every((p) => Math.abs(p.right) < 15 && Math.abs(p.back) < 14), `${f} ${t} of ${n}`)
    }
    // no two factions draw up alike, nor one faction two of them
    if (n < 5) continue
    const far = (a: Place[], b: Place[]): number => Math.max(...a.map((p) => Math.min(...b.map((q) => Math.hypot(p.right - q.right, p.back - q.back)))))
    for (const a of FACTION_IDS) {
      for (const b of FACTION_IDS) if (a !== b) assert.ok(far(placesOf(a, t, n), placesOf(b, t, n)) > 0.35, `${t} of ${n}: ${a} and ${b}`)
      for (const o of TACTICS) if (o !== t) assert.ok(far(placesOf(a, t, n), placesOf(a, o, n)) > 0.6, `${a} of ${n}: ${t} and ${o}`)
    }
  }
  for (const f of n >= 5 ? FACTION_IDS : []) {
    const wide = (t: Tactic): number => span(placesOf(f, t, n).map((p) => p.right))
    assert.ok(wide('skirmish') > wide('wall'), `${f}: a skirmish line is wider than a shield wall`)
  }
}
assert.equal(new Set(FACTION_IDS.flatMap((f) => Object.values(NAMES[f]))).size, 12)
assert.deepEqual(RAIDERS, REAL)
for (const c of COMMAND_IDS) assert.ok(TACTICS.includes(ofCommand(c)), c)
for (const o of SOLDIER_ORDERS) assert.ok(TACTICS.includes(ofOrder(o)), o)
// the drawer's Charge, Hold Line and Flank are the three, on every battlefield
assert.deepEqual([ofCommand('attack-wall'), ofCommand('regroup'), ofCommand('flank-left'), ofCommand('flank-right')], ['wedge', 'wall', 'skirmish', 'skirmish'])
assert.deepEqual([ofOrder('forward-sally'), ofOrder('lockdown-gate'), ofOrder('focus-breachers')], ['wedge', 'wall', 'skirmish'])
assert.deepEqual([ofPost('sally', false), ofPost('lockdown', false), ofPost('lockdown', true)], ['wedge', 'wall', 'skirmish'])
assert.equal(new Set(TACTICS.map(answerTo)).size, 3)

// ---- a base siege ----
const men = (n: number) => (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: n }] })
const siege = (attacker: FactionId, defender: FactionId, player: 'attacker' | 'defender' | null, seed = 7): SiegeMatch => new SiegeMatch({
  seed, attacker, defender, attackers: ['a', 'b', 'c', 'd'].map(men(6)), defenders: ['e', 'f', 'g'].map(men(6)),
  wallLevel: 2, turretLevel: 2, player, trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
})
const STEP = 1 / 30
const go = (m: SiegeMatch, f: SiegeFormations | null, s: number): void => {
  for (let i = 0; i < s / STEP && !m.result; i++) {
    m.step(STEP)
    m.events.length = 0
    f?.step(STEP)
  }
}
type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
/** How far a squad's soldiers are from their faction's places, on average, whoever stands where. */
const offBy = (b: Band, t: Tactic): number => {
  const { q } = b
  const at = placesOf(q.faction, t, q.members.length)
  const lead = q.members[0]
  return q.members.reduce((n, s, i) => {
    const x = lead.x - q.hx * at[i].back + q.hz * at[i].right
    const z = lead.z - q.hz * at[i].back - q.hx * at[i].right
    return n + Math.hypot(s.x - x, s.z - z)
  }, 0) / q.members.length
}

for (const f of FACTION_IDS) {
  // attacking: hold, then flank; the squads really stand so, and the enemy answers a moment later
  const m = siege(f, f === 'stone' ? 'tide' : 'stone', 'attacker')
  const s = new SiegeFormations(m)
  m.begin()
  go(m, s, 1)
  assert.equal(s.call, null)
  assert.equal(s.tacticOf('a1'), null, 'no order yet: as they were')
  assert.equal(s.tacticOf('d1'), m.bands.get('d1')!.onWall ? null : ofPost(m.stances.stance, false))
  assert.ok(m.command({ command: 'regroup' }).ok)
  go(m, s, STEP)
  assert.equal(s.call, 'wall')
  go(m, s, SEEN + 0.1)
  assert.equal(s.info().answer, 'skirmish')
  // (they turn and close up now and then: each squad at its tidiest; one may be pressed for room beside another)
  const off = new Map<string, number>()
  for (let i = 0; i < 48; i++) {
    go(m, s, 0.25)
    for (const b of m.bands.values()) {
      if (b.q.side === 'attack' && b.q.members.length > 3 && b.q.members.every(isFit) && !b.chasing) off.set(b.id, Math.min(off.get(b.id) ?? Infinity, offBy(b, 'wall')))
    }
  }
  assert.ok(off.size >= 3 && [...off.values()].filter((o) => o < 0.5).length >= off.size - 1 && Math.max(...off.values()) < 0.9, `${f}: they stand in their shield wall (${[...off.values()].map((o) => o.toFixed(2))})`)
  for (const b of m.bands.values()) assert.ok(gapOf(b.q.members) > 0.8, `${f} ${b.id}: nobody stands in another`)
  assert.ok(m.command({ command: 'flank-left' }).ok)
  go(m, s, SEEN + 0.2)
  assert.deepEqual([s.call, s.tacticOf('a1'), s.info().answer], ['skirmish', 'skirmish', 'wedge'])
  // a leader falls: another takes the head, and there is still a place for each
  const b = m.bands.get('a2')!
  const head = b.q.members[0]
  m.strikeAt('defender', head.id, 1e5, 0, head.x, head.z + 1)
  assert.ok(b.q.members.length === b.q.slots.length && b.q.members[0] !== head)
  assert.deepEqual(b.q.members.map((q) => q.rank), b.q.members.map((_, i) => i))
  s.dispose()
  assert.ok('value' in Object.getOwnPropertyDescriptor(b.q, 'slots')!, 'left as it was found')
  go(m, null, 2)
}

{
  // defending: the base starts out holding the line, which the Orders drawer shows as given
  const m = siege('flame', 'gale', 'defender')
  const s = new SiegeFormations(m)
  m.begin()
  go(m, s, 14)
  assert.deepEqual([s.call, s.info().answer, s.tacticOf('a1')], ['wall', 'skirmish', 'skirmish'])
  assert.equal(m.setStance('sally'), null)
  go(m, s, 0.1)
  assert.equal(s.call, 'wedge')
  go(m, s, SEEN + 0.1)
  for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length) assert.equal(s.tacticOf(b.id), 'wall', 'shields against the sally')
}

{
  // sieges end much as they did: the computer against itself, every faction, with and without
  const seeds = [1, 2, 3, 4, 5, 6]
  const tally = [0, 0]
  const time = [0, 0]
  for (const on of [0, 1]) for (const seed of seeds) FACTION_IDS.forEach((f, i) => {
    const m = siege(f, FACTION_IDS[(i + 1 + (seed % 3)) % 4], null, seed)
    const s = on ? new SiegeFormations(m) : null
    m.begin()
    go(m, s, 900)
    assert.ok(m.result, `${f} ${seed}: it ends`)
    tally[on] += m.result!.winner === 'attacker' ? 1 : 0
    time[on] += m.stage1Time
  })
  const n = seeds.length * 4
  console.log(`sieges won by the attacker: ${tally[0]} of ${n} before, ${tally[1]} with formations; outer siege ${(time[0] / n).toFixed(0)} s, ${(time[1] / n).toFixed(0)} s`)
  assert.ok(Math.abs(tally[0] - tally[1]) <= n * 0.2, 'no side is favoured')
  assert.ok(Math.abs(time[0] / time[1] - 1) < 0.2)
}

// ---- the raid on the base ----
const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
const materials = new Map<FactionId, Map<string, THREE.Material>>()
function city(faction: FactionId): CityDefense {
  const layout = starterBaseLayout(faction, 1)
  let mine = materials.get(faction)
  if (!mine) {
    materials.set(faction, (mine = new Map()))
    buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' })).group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined
      if (m) mine!.set(m.name, m)
    })
  }
  return new CityDefense({ faction, layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials: mine, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
}
const frame = { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }

for (const faction of FACTION_IDS) {
  const d = city(faction)
  const f = new RaidFormations(d)
  const pacer = new WavePacer(d.raid, 1)
  const run = (s: number, each?: () => void): void => {
    for (let t = 0; t < s; t += 1 / 20) {
      d.update(1 / 20, frame)
      pacer.update(1 / 20, { gate: d.report().gate, men: 1, near: pacer.near() })
      f.update(1 / 20)
      each?.()
    }
  }
  const spears = () => d.walls.garrison.living.filter((s) => s.role === 'guard')
  const posts = () => d.walls.posts!.posts.filter((p) => spears().some((s) => s.id === p.soldier) && !p.up)
  const lay = (): string => posts().map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).sort().join(' ')
  run(1)
  assert.equal(f.call, 'wall')
  const seen = new Set<string>()
  for (const o of ['lockdown-gate', 'forward-sally', 'focus-breachers'] as const) {
    d.order(o)
    assert.equal(f.call, ofOrder(o))
    assert.ok(gapOf(posts()) > 0.9, `${faction} ${o}: ${gapOf(posts())} m apart`)
    if (o === 'lockdown-gate') assert.ok(posts().every((p) => p.z <= d.walls.space.plan.gate.minZ - 4.5), 'clear of the doors')
    if (o === 'forward-sally') assert.ok(posts().every((p) => p.z > d.walls.space.plan.gate.maxZ + 6), 'ahead of the bows')
    assert.ok(f.leaders.length === (o === 'focus-breachers' ? 2 : 1), `${faction} ${o}: leaders ${f.leaders}`)
    seen.add(lay())
  }
  assert.equal(seen.size, 3)
  d.order('lockdown-gate')
  run(12)
  const wall = posts().map((p) => { const s = spears().find((q) => q.id === p.soldier)!; return Math.hypot(s.x - p.x, s.z - p.z) })
  assert.ok(Math.max(...wall) < 0.5, `${faction}: the spears stand in it (${wall.map((v) => v.toFixed(1))})`)

  // on the road: the raiders take the answer up, and hold it until they break
  d.raid.sound()
  let best = Infinity
  let checked = 0
  run(16, () => {
    for (const r of d.raid.living) assert.ok(Math.abs(r.x) <= 40 && Number.isFinite(r.x + r.z))
    for (const q of f.troops) {
      if (q.tactic !== 'skirmish' || q.men.length < 5 || q.men.some((r) => r.z < ROAD.breaks)) continue
      checked++
      const front = q.men.reduce((n, r, i) => n + r.z - q.places[i].back, 0) / q.men.length
      best = Math.min(best, q.men.reduce((n, r, i) => n + Math.hypot(r.x - q.middle + q.places[i].right, r.z - q.places[i].back - front), 0) / q.men.length)
    }
  })
  assert.ok(checked > 20 && best < 0.8, `${faction}: raiders in formation ${checked} times, ${best.toFixed(2)} m off at best`)
  let pennants = 0
  f.lead((l) => { pennants++; assert.ok([faction, RAIDERS[faction]].includes(l.faction)) })
  assert.ok(pennants >= 2, `${faction}: ${pennants} pennants`)
  f.dispose()
  assert.ok(!Object.hasOwn(d.walls.garrison, 'carryOut') || !/ordered/.test(String(d.walls.garrison.carryOut)))
  d.dispose()
}

{
  // whole raids: left alone a city still falls, well held it still stands
  const defend = (faction: FactionId, well: boolean, on: boolean): [string, number, number] => {
    const d = city(faction)
    const f = on ? new RaidFormations(d) : null
    const pacer = new WavePacer(d.raid, 1)
    if (well) d.order('man-cannons')
    let gate = 1
    for (let t = 0; t < 900 && !d.raid.over; t += 1 / 20) {
      if (well) {
        if (d.gate.braces.standing === 0 && d.gate.doorsFree && d.raid.phase !== 'wave') d.brace()
        if (d.gate.portcullis.state === 'raised') d.portcullis()
        if (d.raid.living.filter((r) => r.z < 48).length >= 4) d.drop()
      }
      d.update(1 / 20, frame)
      pacer.update(1 / 20, { gate: d.report().gate, men: 1, near: pacer.near() })
      f?.update(1 / 20)
      gate = Math.min(gate, d.report().gate)
    }
    f?.dispose()
    const out: [string, number, number] = [d.raid.phase, d.raid.wave, +gate.toFixed(2)]
    d.dispose()
    return out
  }
  for (const f of FACTION_IDS) {
    const [alone, well, before] = [defend(f, false, true), defend(f, true, true), defend(f, true, false)]
    console.log(`${f}: alone ${alone}, well held ${well}, before ${before}`)
    assert.equal(alone[0], 'lost', f)
    assert.equal(well[0], before[0], `${f}: a raid well fought ends as it did`)
  }
}

// ---- what it costs a tick ----
if (gc && node) {
  const m = siege('flame', 'stone', 'attacker')
  const s = new SiegeFormations(m)
  m.begin()
  m.command({ command: 'attack-wall' })
  go(m, s, 3)
  const measure = (): number => {
    gc()
    const was = node.memoryUsage().heapUsed
    for (let i = 0; i < 2000; i++) s.step(STEP)
    return (node.memoryUsage().heapUsed - was) / 2000
  }
  measure()
  const bytes = Math.min(measure(), measure(), measure())
  const t = performance.now()
  for (let i = 0; i < 5000; i++) s.step(STEP)
  const ms = (performance.now() - t) / 5000
  console.log(`a tick with nothing new: ${bytes.toFixed(0)} bytes, ${ms.toFixed(4)} ms`)
  assert.ok(bytes < 200 && ms < 0.1)
}
assert.ok(MATCH.speed > 0)
console.log('squad formations: ok')
