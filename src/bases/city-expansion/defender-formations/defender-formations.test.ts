import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { FORMATIONS, FORMATION_IDS, pickTarget, planFormation, siteFromLayout, type FormationPlan, type GarrisonFoe, type GarrisonMan, type GarrisonRole } from './formationPresets.ts'
import { BRIDGE, GarrisonOrderBridge, stanceFor, toWallDefense, type GarrisonHost } from './garrisonOrderBridge.ts'

const ROLES: GarrisonRole[] = ['archer', 'guard', 'archer', 'guard', 'caster']
const army = (n: number): GarrisonMan[] => Array.from({ length: n }, (_, i) => ({ id: i + 1, role: ROLES[i % 5], x: ((i % 5) - 2) * 1.2, y: 0, z: 28 - Math.floor(i / 5) * 1.3 }))
const layout = starterBaseLayout('stone', 7)
const site = siteFromLayout(layout)
const role = (men: readonly GarrisonMan[], id: number): GarrisonRole => men.find((m) => m.id === id)!.role
const ram: GarrisonFoe = { id: 900, x: 24, z: 52, engine: 'ram' }

// every formation, base and size: one post each, apart from one another, and nobody inside a building or a wall
for (const f of FACTION_IDS)
  for (const seed of [1, 7, 42]) {
    const s = siteFromLayout(starterBaseLayout(f, seed))
    for (const n of [0, 1, 2, 5, 20, 60])
      for (const id of FORMATION_IDS)
        for (const foes of [[], [ram]]) {
          const men = army(n)
          const p = planFormation(id, men, s, foes)
          const at = `${id} ${f} ${seed} x${n}`
          assert.equal(new Set(p.posts.map((o) => o.soldier)).size, n, `${at}: everybody has one post`)
          assert.equal(p.posts.length, n, at)
          p.posts.forEach((a, i) => {
            assert.ok([a.x, a.y, a.z, a.yaw].every(Number.isFinite), at)
            if (!a.up && a.z < s.gate.minZ) assert.ok(s.open(a.x, a.z), `${at}: ${a.x},${a.z} is free`)
            if (!a.up && a.group !== 'field') assert.ok(a.z < s.gate.minZ, `${at}: inside the gate`)
            for (const b of p.posts.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.8 || a.up !== b.up, `${at}: room for each`)
          })
          assert.ok(Number.isFinite(p.anchor.x + p.anchor.y + p.anchor.z), at)
          for (const z of p.zones) assert.ok(z.halfX > 0 && z.halfZ > 0 && Number.isFinite(z.x + z.z), at)
        }
  }

// each does what its name says
{
  const men = army(20)
  const plan = (id: FormationPlan['id'], foes: GarrisonFoe[] = []): FormationPlan => planFormation(id, men, site, foes)
  const of = (p: FormationPlan, r: GarrisonRole) => p.posts.filter((o) => role(men, o.soldier) === r)

  const hold = plan('hold-ramparts')
  assert.ok([...of(hold, 'archer'), ...of(hold, 'caster')].every((o) => o.up && o.y === layout.walls.height), 'bows and elements on the wall')
  assert.ok(of(hold, 'guard').every((o) => !o.up && o.stance === 'shield'))

  const wall = plan('shield-wall')
  const shields = of(wall, 'guard')
  assert.equal(wall.gate, 'shut')
  assert.ok(shields.every((o) => Math.abs(o.x) < 5 && o.z > site.gate.minZ - 8), 'tight behind the gate')
  assert.ok(of(wall, 'caster').every((o) => o.z < Math.min(...shields.map((s) => s.z))), 'staffs behind the shields')
  assert.ok(of(wall, 'archer').filter((o) => o.up).every((o) => Math.abs(o.x) <= 9), 'bows over the gate')

  const sally = plan('sally-forth', [{ id: 1, x: 20, z: 60 }])
  assert.equal(sally.gate, 'open')
  assert.ok(of(sally, 'guard').every((o) => o.z > site.gate.maxZ && o.stance === 'charge'), 'out of the gate')
  assert.ok(sally.posts.find((o) => o.group === 'field')!.yaw > 0.3, 'toward where they are')
  assert.ok(FORMATION_IDS.filter((id) => plan(id).gate === 'open').join() === 'sally-forth', 'only the sally opens it')

  const focus = plan('focus-engines', [ram])
  const mean = (p: FormationPlan): number => p.posts.filter((o) => o.up).reduce((n, o) => n + o.x, 0) / p.posts.filter((o) => o.up).length
  assert.ok(Math.abs(mean(focus) - ram.x) < 8, 'the wall by the ram is manned')
  assert.ok(focus.enginesFirst && !hold.enginesFirst)

  const hurt = men.map((m) => ({ ...m, health: m.id <= 4 ? 0.2 : 1 }))
  const rally = planFormation('reserve-rally', hurt, site)
  const off = (o: { x: number; z: number }): number => Math.hypot(o.x - site.plaza.x, o.z - site.plaza.z)
  assert.ok(rally.posts.every((o) => off(o) <= site.plaza.radius + 0.01), 'all on the plaza')
  const inmost = Math.min(...rally.posts.map(off))
  assert.ok(rally.posts.filter((o) => o.soldier <= 4).every((o) => off(o) < inmost + 0.01), 'the worst hurt inmost')
}

// whom to shoot at
{
  const foes: GarrisonFoe[] = [{ id: 1, x: 0, z: 5 }, { id: 2, x: 0, z: 30, engine: 'tower' }, { id: 3, x: 0, z: 32, breacher: true }, { id: 4, x: 0, z: 90, engine: 'ram' }]
  assert.equal(pickTarget({ enginesFirst: false }, { x: 0, z: 0 }, foes, 46)?.id, 1)
  assert.equal(pickTarget({ enginesFirst: true }, { x: 0, z: 0 }, foes, 46)?.id, 3, 'the ram in range')
  assert.equal(pickTarget({ enginesFirst: true }, { x: 0, z: 0 }, foes, 10)?.id, 1, 'no engine in range: the nearest')
  assert.equal(pickTarget(null, { x: 0, z: 0 }, [], 46), null)
}

// the bridge: orders, refusals, arrival, losses, wounds
{
  let men = army(20).map((m) => ({ ...m, health: 0.5 }))
  let foes: GarrisonFoe[] = []
  let ready = true
  const heard: string[] = []
  const sent: [FormationPlan, boolean][] = []
  const host: GarrisonHost = {
    men: () => men, foes: () => foes, ready: () => ready,
    carryOut: (plan, again) => void sent.push([plan, again]),
    heal: (id, share) => (men.find((m) => m.id === id)!.health += share),
  }
  const b = new GarrisonOrderBridge(site, host)
  for (const k of ['ordered', 'refused', 'reflowed', 'formed', 'healed', 'cleared'] as const) b.on(k, () => heard.push(k))
  const stop = b.on('ordered', () => heard.push('extra'))
  stop()
  const count = (k: string): number => heard.filter((h) => h === k).length
  const run = (s: number): void => { for (let i = 0; i < Math.round(s * 20); i++) b.update(0.05) }
  const walk = (): void => {
    const at = new Map(b.plan!.posts.map((p) => [p.soldier, p]))
    men = men.map((m) => ({ ...m, ...(({ x, y, z }) => ({ x, y, z }))(at.get(m.id)!) }))
  }
  const { order } = b
  assert.ok(order('hold-ramparts'), 'given at once, and without its object')
  assert.equal(order('sally-forth'), null, 'a double press is one')
  assert.equal(b.active, 'hold-ramparts')
  assert.deepEqual(b.items().filter((i) => i.active).map((i) => i.key), ['1'])
  run(1)
  assert.equal(count('formed'), 0)
  walk()
  run(2)
  assert.equal(count('formed'), 1, 'said once')
  assert.equal(b.arrived.size, 20)
  assert.equal(sent.length, 1, 'nothing changed: nobody is sent again')
  assert.equal(count('healed'), 0, 'only the rally heals')

  // two fall: the gaps close, and most stay where they are
  const before = new Map(b.plan!.posts.map((p) => [p.soldier, p]))
  men = men.filter((m) => m.id !== 1 && m.id !== 2)
  run(1.1)
  assert.equal(sent.length, 2)
  assert.equal(sent[1][1], true)
  assert.equal(count('ordered'), 1, 'and no second banner')
  const moved = b.plan!.posts.filter((p) => Math.hypot(p.x - before.get(p.soldier)!.x, p.z - before.get(p.soldier)!.z) > 0.7)
  assert.ok(moved.length <= 4, `${moved.length} had to move`)

  assert.ok(order('reserve-rally'))
  walk()
  run(4)
  const share = men[0].health
  assert.ok(share > 0.65 && share < 0.75, `bound at the plaza: ${share}`)
  foes = [{ id: 5, x: site.plaza.x + 3, z: site.plaza.z }]
  run(2)
  assert.equal(men[0].health, share, 'not with an enemy among them')
  foes = []
  run(20)
  assert.ok(men.every((m) => m.health <= 1.0001), 'never more than whole')

  // under Focus a new engine draws the line to it
  assert.ok(order('focus-engines'))
  const n = sent.length
  foes = [ram]
  run(1.1)
  assert.equal(sent.length, n + 1)

  ready = false
  assert.equal(order('shield-wall'), null)
  ready = true
  men = []
  run(BRIDGE.again + 1)
  assert.equal(order('shield-wall'), null)
  assert.equal(count('refused'), 3)
  b.clear()
  b.clear()
  assert.equal(count('cleared'), 1)
  assert.equal(b.active, null)
}

// what other modules read
for (const id of FORMATION_IDS) {
  const p = toWallDefense(planFormation(id, army(10), site))
  assert.equal(p.posts.length, 10)
  assert.ok(p.posts.every((o) => ['shoot', 'shield', 'charge'].includes(o.stance)))
  assert.equal(stanceFor(id) === 'sally', p.gate === 'open')
}
assert.equal(new Set(FORMATION_IDS.map((id) => FORMATIONS[id].tone)).size, 5)
console.log('defender formations: ok')
