// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/soldier-squads/soldier-squads.test.ts
// The rules only (routes, drill, simplifier, gear); the soldiers themselves need a browser: see lab/.
import assert from 'node:assert/strict'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { planCityDetails } from '../../integration/city-details/plan.ts'
import { SQUAD_LOOKS, WORN, buildGear } from './gear.ts'
import { DRILL, SquadMarch, Way, columnRoom, massed, type SquadState } from './formationMarch.ts'
import { openGroundOf, planMarches, type March } from './openGround.ts'
import { simplify } from './simplify.ts'

// `... soldier-squads.test.ts stone`: one city only (they do not need each other)
const only = (globalThis as unknown as { process?: { argv: string[] } }).process?.argv[2] as FactionId | undefined

// a way: its length, its ends, and no jump in direction
{
  const w = new Way([{ x: 0, z: 0 }, { x: 0, z: 10 }, { x: 10, z: 10 }]), p = { x: 0, z: 0, dx: 0, dz: 0 }
  assert.ok(w.length > 15 && w.length < 20)
  w.at(0, p)
  assert.ok(Math.hypot(p.x, p.z) < 1e-6 && p.dz > 0.99)
  w.at(w.length, p)
  assert.ok(Math.hypot(p.x - 10, p.z - 10) < 1e-6 && p.dx > 0.99)
  let last = 0, worst = 0
  for (let s = 0; s <= w.length; s += 0.05) {
    w.at(s, p)
    const a = Math.atan2(p.dx, p.dz)
    worst = Math.max(worst, Math.abs(a - last))
    last = a
  }
  assert.ok(worst < 0.12, `turns in clicks: ${worst}`)
}

// the drill on an open field
{
  const march: March = { way: [{ x: 0, z: 0 }, { x: 0, z: 30 }], watch: Math.PI / 2, wall: 'left' }
  const make = (): SquadMarch => new SquadMarch({ marches: [march], size: 12, files: 2, seed: 3, strideLength: 1.5 })
  const s = make(), [q] = s.squads
  assert.equal(s.soldiers.length, 12)
  assert.equal(s.soldiers.filter((m) => m.bearer).length, 1)
  s.sound()
  const seen: SquadState[] = [q.state]
  for (let t = 0; t < 40; t += 1 / 60) {
    s.update(1 / 60)
    if (q.state !== seen[seen.length - 1]) seen.push(q.state)
    if (q.state === 'march' && q.speed > 1) {
      // in step, dressed in ranks and files
      assert.ok(s.soldiers.every((m) => m.stride === s.soldiers[0].stride))
      assert.ok(Math.abs(s.soldiers[0].z - s.soldiers[2].z - DRILL.rank) < 1e-6)
      assert.ok(Math.abs(Math.abs(s.soldiers[0].x - s.soldiers[1].x) - DRILL.file) < 1e-6)
    }
  }
  assert.deepEqual(seen, ['muster', 'march', 'watch'])
  assert.ok(s.soldiers.every((m) => Math.abs(m.yaw - Math.PI / 2) < 0.02 && m.going < 0.01), 'stands facing the wall')
  // feet: a stride for every stride's length walked
  assert.ok(Math.abs(s.soldiers[0].stride - (30 - columnRoom(12, 2).length) / 1.5) < 0.01)

  // somebody in the way: nobody walks into them, and on they go
  const h = make(), person = { x: 0.2, z: 14 }
  h.sound()
  for (let t = 0; t < 30; t += 1 / 30) h.update(1 / 30, [person])
  assert.ok(h.squads[0].held && h.squads[0].speed === 0)
  assert.ok(h.soldiers.every((m) => Math.hypot(m.x - person.x, m.z - person.z) > 0.8))
  for (let t = 0; t < 20; t += 1 / 30) h.update(1 / 30)
  assert.equal(h.squads[0].state, 'watch')

  // the same seed, the same march; a page that slept does not make them leap
  const a = make(), b = make()
  for (let t = 0; t < 20; t += 1 / 30) {
    a.update(1 / 30)
    b.update(1 / 30)
  }
  assert.deepEqual(a.soldiers, b.soldiers)
  const z = a.soldiers[0].z
  a.update(60)
  assert.ok(Math.abs(a.soldiers[0].z - z) < 1)
}

// whole cities, twelve minutes each: every squad gets to its wall and home, through nobody and nothing
for (const f of FACTION_IDS) {
  if (only && only !== f) continue
  const plan = planCityDetails(f), open = openGroundOf(plan.layout, plan.taken)
  const marches = planMarches(plan.layout, { count: 4, ...columnRoom(12, 2), open })
  assert.ok(marches.length >= 3, `${f}: ${marches.length} marches`)
  assert.ok(new Set(marches.map((m) => m.wall)).size >= 2, `${f}: more than one wall is watched`)
  assert.deepEqual(JSON.parse(JSON.stringify(marches)), marches)
  const s = new SquadMarch({ marches, size: 12, files: 2, seed: 1 }), turns = marches.map(() => new Set<SquadState>())
  let near = Infinity, walls = 0
  for (let i = 0; i < 12 * 60 * 20; i++) {
    s.update(1 / 20)
    s.squads.forEach((q, k) => turns[k].add(q.state))
    if (i % 10) continue
    const all = s.soldiers
    for (let j = 0; j < all.length; j++) {
      if (!open(all[j].x, all[j].z, 0.22)) walls++
      for (let k = j + 1; k < all.length; k++) near = Math.min(near, Math.hypot(all[j].x - all[k].x, all[j].z - all[k].z))
    }
  }
  assert.equal(walls, 0, `${f}: walks through a wall`)
  assert.ok(near > 0.45, `${f}: two soldiers ${near.toFixed(2)} m apart`)
  for (const t of turns) assert.equal(t.size, 4, `${f}: a squad is stuck`)
}

if (!only || only === 'stone') {
  // an army on a field: nobody on somebody's toes, one banner a block
  const army = massed(500, { block: 40, files: 8, across: 5 })
  assert.equal(army.length, 500)
  assert.equal(army.filter((m) => m.bearer).length, 13)
  assert.equal(new Set(army.map((m) => `${m.x.toFixed(2)},${m.z.toFixed(2)}`)).size, 500)

  // the simplifier: a ball stays a closed ball, and keeps its size and its facing
  const rows = 40, cols = 60, positions: number[] = [], index: number[] = []
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    const a = (i / rows) * Math.PI, b = (j / cols) * Math.PI * 2
    positions.push(Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b))
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const k = i * (cols + 1) + j
    index.push(k, k + 1, k + cols + 1, k + 1, k + cols + 2, k + cols + 1)
  }
  const point = (i: number): number[] => positions.slice(i * 3, i * 3 + 3), key = (i: number): string => point(i).map((x) => Math.round(x * 1e4) + 0).join()
  for (const [list, want] of simplify({ positions, normals: positions, index }, [1200, 300]).map((l, i) => [l, [1200, 300][i]] as const)) {
    assert.ok(list.length / 3 <= want && list.length / 3 > want * 0.9)
    const edges = new Map<string, number>()
    let volume = 0
    for (let t = 0; t < list.length; t += 3) {
      const [a, b, c] = [point(list[t]), point(list[t + 1]), point(list[t + 2])]
      const v = (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
      assert.ok(v > 0, 'a triangle turned over')
      volume += v
      for (let j = 0; j < 3; j++) {
        const e = [key(list[t + j]), key(list[t + ((j + 1) % 3)])].sort().join('|')
        edges.set(e, (edges.get(e) ?? 0) + 1)
      }
    }
    assert.ok([...edges.values()].every((n) => n === 2), 'a hole')
    assert.ok(volume > 4.18879 * 0.94, `volume ${volume}`)
  }

  // the gear: whole numbers of everything, and every faction its own
  assert.equal(new Set(Object.values(SQUAD_LOOKS).map((l) => l.weapon + l.shield + l.trim)).size, 4)
  for (const f of FACTION_IDS) for (const p of buildGear(SQUAD_LOOKS[f])) {
    const n = p.position.length / 3
    assert.ok(n > 0 && p.normal.length === n * 3 && p.uv.length === n * 2 && p.color.length === n * 3)
    assert.ok([...p.position, ...p.normal, ...p.uv, ...p.color].every(Number.isFinite) && p.index.every((i) => i >= 0 && i < n))
    assert.ok((Object.values(WORN) as number[]).includes(p.worn))
  }
}
console.log(`soldier squads: ok${only ? ` (${only})` : ''}`)
