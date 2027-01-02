import { expect, it } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import type { Soldier } from '../src/bases/siege/squads/index.ts'
import plugin, { Duels } from '../src/features/siege-bf-paired-duels/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

function siege(player: 'attacker' | 'defender' = 'attacker') {
  const m = new SiegeMatch({
    player, seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  m.begin()
  return m
}

function field() {
  const m = siege()
  m.bands.clear()
  m.army.clear()
  const duels = new Duels(m)
  const z = m.ground.field.camp.maxZ + 10
  function line(side: 'attacker' | 'defender', n: number, width: number, depth: number) {
    const out: Soldier[] = []
    for (let i = 0; i < n; i += 6) {
      const men = Array.from({ length: Math.min(n - i, 6) }, () => ({ role: 'vanguard', tier: 1, levy: true } as const))
      const b = m['join'](side, { id: 'rank' + m.bands.size, order: 'hold', men }, 0, z + depth, side === 'attacker' ? 0 : Math.PI)
      for (const s of b.q.members) {
        s.x = (out.length - (n - 1) * 0.5) * width
        s.z = z + depth
        out.push(s)
      }
    }
    return out
  }
  function tick() {
    m.t += 1 / 30
    m.army.step(1 / 30)
    m['blows'](1 / 30)
  }
  return { m, duels, front: duels.front, line, tick }
}

it('leaves defense, the march and explicit regroup orders alone and restores the driver', () => {
  const off = plugin.mount!({} as FeatureContext)
  const m = siege()
  const steer = m.army.steering.steer
  try {
    expect(plugin.modes).toEqual(['siege'])
    expect(followersOf(siege('defender'))).toHaveLength(0)
    const group = followersOf(m)[0] as Duels
    m.step(0.05)
    expect(group.front.pairs).toBe(0)
    const a = m.bands.get('a1')!, d = m.bands.get('d1')!
    d.onWall = false
    d.q.members.forEach((s, i) => {
      s.z = a.q.members[i].z + 1
      s.x = a.q.members[i].x
    })
    group.front.plan()
    expect(a.q.members.some(s => group.front.partner[s.id])).toBe(true)
    expect(m.command({ command: 'regroup', squads: ['a1'] }).ok).toBe(true)
    group.front.plan()
    expect(a.q.members.every(s => !group.front.partner[s.id])).toBe(true)
  } finally { off?.() }
  expect(m.army.steering.steer).toBe(steer)
  expect(followersOf(m)).toHaveLength(0)
})

it('spreads actual fighting pairs and trades real blows without crowding', () => {
  const { line, tick, front, m } = field()
  const a = line('attacker', 12, 1.25, -1.6)
  const d = line('defender', 12, 1.25, 1.6)
  let max = 0
  const spacing: number[] = []
  for (let frame = 0; frame < 180; frame++) {
    tick()
    if (frame < 30 || frame % 5) continue
    const centres = a.map(s => {
      const t = front.men[front.partner[s.id]]
      return { x: (s.x + t.x) / 2, z: (s.z + t.z) / 2 }
    })
    for (const c of centres) {
      spacing.push(Math.min(...centres.map(p => p === c ? Infinity : Math.sqrt((c.x - p.x) * (c.x - p.x) + (c.z - p.z) * (c.z - p.z)))))
    }
    for (const s of m.army.soldiers) {
      const close = m.army.soldiers.filter(t => (s.x - t.x) * (s.x - t.x) + (s.z - t.z) * (s.z - t.z) <= 2.25)
      max = Math.max(max, close.length)
    }
  }
  const median = spacing.sort((x, y) => x - y)[spacing.length >> 1]
  console.info('Median spacing', median, 'max within 1.5 m', max)
  expect(front.pairs).toBe(12)
  expect(front.doubles).toBe(0)
  expect(median).toBeGreaterThanOrEqual(2)
  expect(median).toBeLessThanOrEqual(4)
  expect(max).toBeLessThanOrEqual(4)
  for (const line of [a, d]) expect(line.filter(s => s.hitsN > 0).length).toBeGreaterThanOrEqual(10)
})

it('offers free gaps to relief first, then allows only one helper per pair', () => {
  const { line, front, m } = field()
  const a = line('attacker', 5, 3, -1)
  const d = line('defender', 5, 3, 1)
  front.plan()
  const gap = front.partner[a[2].id]
  m.army.hit(a[2].id, { damage: 999, knock: 0, fromX: 0, fromZ: 0 })
  const relief = line('attacker', 1, 1, -4.5)[0]
  relief.x = 2.7
  front.plan()
  expect(front.target(relief.id)).toBe(gap)
  expect(front.partner[gap]).toBe(relief.id)
  const extra = line('attacker', 8, 1.25, -1.8)
  front.plan()
  expect(front.doubles).toBeGreaterThan(0)
  expect(front.doubles).toBeLessThan(front.pairs)
  for (const s of d) {
    const n = [...a, relief, ...extra].filter(t => t.alive && front.target(t.id) === s.id).length
    expect(n).toBeGreaterThan(0)
    expect(n).toBeLessThanOrEqual(2)
  }
  m.army.hit(gap, { damage: 999, knock: 0, fromX: 0, fromZ: 0 })
  const replacement = line('defender', 1, 1, 1)[0]
  front.plan()
  expect(front.target(replacement.id)).toBeTruthy()
  expect(front.target(relief.id)).not.toBe(gap)
})

it('lands melee on the claimed opponent when another fighter passes closer', () => {
  const { m, line, front } = field()
  const a = line('attacker', 2, 3, -0.75)
  const d = line('defender', 2, 3, 0.75)
  front.plan()
  expect(front.partner[a[0].id]).toBe(d[0].id)
  d[1].x = a[0].x + 1
  d[1].z = a[0].z
  for (const s of m.army.soldiers) front.kits[s.id].cool = s === a[0] ? 0 : 1
  m['blows'](1 / 30)
  expect(d[0].hitsN).toBe(1)
  expect(d[1].hitsN).toBe(0)
  front.bands[d[0].id].q.broken = true
  front.plan()
  expect(front.pairs).toBe(0)
})

it('plants in a quiet guard under reduced motion', () => {
  const { m, line, front } = field()
  const s = line('attacker', 1, 1, -1)[0]
  line('defender', 1, 1, 1)
  front.still = true
  for (let k = 0; k < 90; k++) m.army.step(1 / 30)
  const planted = [s.x, s.z]
  for (let k = 0; k < 90; k++) {
    m.t += 1 / 30
    m.army.step(1 / 30)
  }
  expect(s.pace).toBe(0)
  expect([s.x, s.z]).toEqual(planted)
})

it('keeps 240 soldiers within the tick allocation budget', () => {
  const { m, line, front } = field()
  for (let i = 0; i < 5; i++) {
    line('attacker', 24, 3.1, -i * 10 - 1)
    line('defender', 24, 3.1, -i * 10 + 1)
  }
  const out = { x: 0.1, z: 0.1 }
  function run(n: number) {
    for (let k = 0; k < n; k++) {
      m.t += 1 / 60
      front.plan()
      for (let i = 0; i < m.army.soldiers.length; i++) front.steer(m.army.soldiers[i], 1 / 60, out)
      front.faceFoes(1 / 60)
    }
  }
  run(2000)
  const samples: number[] = []
  for (let k = 0; k < 9; k++) {
    const before = process.memoryUsage().heapUsed
    run(200)
    const diff = process.memoryUsage().heapUsed - before
    if (diff >= 0) samples.push(diff / 200)
  }
  expect(front.pairs).toBe(120)
  const median = samples.sort((a, b) => a - b)[samples.length >> 1]
  console.info('240 soldiers', median, 'bytes per tick')
  expect(median).toBeLessThan(6000)
})
