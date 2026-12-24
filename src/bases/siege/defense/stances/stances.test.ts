import assert from 'node:assert/strict'
import { FACTION_IDS, makeRng, type FactionId } from '../../../core/index.ts'
import { starterBaseLayout } from '../../../layout/index.ts'
import type { StanceId } from '../../../war-gate/index.ts'
import {
  BARRIER, BARRIERS, DefenseStances, ForwardBarrier, STANCE_RULES, StanceAi, chooseStance, gateSite, isInside,
  place, sallyShare, siteOf, uOf, vOf,
  type BaseComposition, type DefensePart, type DefenseScene, type DefenseSite, type StanceEvent,
} from './index.ts'

const DT = 1 / 16
const base = siteOf(starterBaseLayout('stone', 1))
// the siege field's wall (EB 3.3) looks to -z, and one at an angle
const field = gateSite({ x: 0, z: 50, outX: 0, outZ: -1, half: 5, thickness: 4 })
const slanted = gateSite({ x: 20, z: -7, outX: 0.6, outZ: 0.8, half: 5, thickness: 3 })

interface World {
  site: DefenseSite
  d: DefenseStances
  scene: DefenseScene
  events: StanceEvent[]
}

function world(stance: StanceId, faction: FactionId = 'stone', site = base): World {
  const g = site.gate
  const at = (u: number, v: number) => place(g, u, v, { x: 0, z: 0 })
  const part = (id: string, kind: 'wall' | 'gate', x: number, z: number, hp: number): DefensePart => ({
    id, kind, box: { minX: x - 5, maxX: x + 5, minZ: z - 1.5, maxZ: z + 1.5 }, outX: 0, outZ: 1, hp, maxHp: hp,
  })
  return {
    site,
    d: new DefenseStances({ faction, site, stance }),
    scene: {
      squads: [
        { id: 'a', ...at(-6, -20), soldiers: 6, ranged: 0 },
        { id: 'b', ...at(6, -20), soldiers: 6, ranged: 1 },
        { id: 'c', ...at(0, -24), soldiers: 6, ranged: 6 },
      ],
      hero: { ...at(0, -18), up: true },
      attackers: [],
      parts: [part('war-gate', 'gate', 0, 41.5, 3000), part('front-left-1', 'wall', -30, 41.5, 2000)],
      turrets: [{ id: 't1', x: 12, z: 40, hp: 650, maxHp: 650 }],
      breach: null,
    },
    events: [],
  }
}

/** Everybody walks as ordered; attackers head for the gate, kept back by the barrier only. */
function run(w: World, seconds: number, each?: () => void): void {
  const g = w.site.gate
  const walk = (b: { x: number; z: number }, x: number, z: number, step: number): void => {
    const d = Math.hypot(x - b.x, z - b.z)
    if (d < 1e-6) return
    const k = Math.min(1, step / d)
    b.x += (x - b.x) * k
    b.z += (z - b.z) * k
  }
  for (let t = 0; t < seconds; t += DT) {
    w.d.step(w.scene, DT)
    w.events.push(...w.d.events)
    for (const s of w.scene.squads) {
      const o = w.d.orders.get(s.id)
      if (o) walk(s, o.x, o.z, 5 * o.pace * DT)
    }
    if (w.scene.hero?.up) walk(w.scene.hero, w.d.hero.x, w.d.hero.z, 6 * w.d.hero.pace * DT)
    for (const a of w.scene.attackers) {
      const { x, z } = a
      walk(a, g.x, g.z, 4 * DT)
      w.d.barrier.block(a, 0.5, x, z)
    }
    each?.()
  }
}
const order = (w: World, id: string) => w.d.orders.get(id)!
const kinds = (w: World): string[] => w.events.map((e) => (e.type === 'phase' ? e.phase : e.type))

// ---- Forward Sally: out through the gate behind the hero, barrier up, archers on the wall
for (const site of [base, field, slanted]) {
  const w = world('sally', 'stone', site)
  const g = site.gate
  let heroOut = -1
  let squadOut = -1
  let t = 0
  run(w, 20, () => {
    t += DT
    if (heroOut < 0 && vOf(g, w.scene.hero!.x, w.scene.hero!.z) > 0) heroOut = t
    for (const s of w.scene.squads) {
      const v = vOf(g, s.x, s.z)
      if (squadOut < 0 && v > 0) squadOut = t
      if (s.id !== 'c' && v < 0 && v > -g.thickness) assert.ok(Math.abs(uOf(g, s.x, s.z)) < g.half, 'through the gateway')
    }
  })
  assert.ok(heroOut > 0 && heroOut < squadOut, 'the hero leads')
  assert.equal(w.d.phase, 'field')
  assert.equal(w.d.gate, 'guarded')
  assert.ok(w.d.barrier.closed)
  assert.ok(kinds(w).indexOf('barrier-raising') < kinds(w).indexOf('barrier-up'))
  for (const s of w.scene.squads.slice(0, 2)) {
    const v = vOf(g, s.x, s.z)
    assert.ok(v > 3 && v < BARRIER.depth, `${s.id} stands between gate and barrier`)
    assert.equal(order(w, s.id).task, 'hold')
  }
  assert.equal(order(w, 'c').task, 'man-wall')
  assert.ok(w.d.squadEffect('a').damage > 1)
  assert.ok(w.d.squadEffect('c').taken < 1)
}

// ---- Lockdown Fort: gate sealed, everyone on the wall, turrets boosted, no barrier
{
  const w = world('lockdown')
  run(w, 20)
  assert.equal(w.d.phase, 'sealed')
  assert.equal(w.d.gate, 'sealed')
  assert.ok(w.d.gateTaken < 1)
  assert.equal(w.d.barrier.phase, 'down')
  const posts = new Set<string>()
  for (const s of w.scene.squads) {
    const o = order(w, s.id)
    assert.equal(o.task, 'man-wall')
    assert.ok(o.there && o.onWall && isInside(base.gate, s.x, s.z))
    assert.ok(w.d.squadEffect(s.id).taken < 1)
    posts.add(`${o.x},${o.z}`)
  }
  assert.equal(posts.size, 3, 'a post each')
  const boost = w.d.turretScale({ damage: 0, fireRate: 0, range: 0 })
  assert.ok(boost.damage > 1 && boost.fireRate > 1 && boost.range > 1)

  const out = world('sally')
  run(out, 20)
  const thin = out.d.turretScale({ damage: 0, fireRate: 0, range: 0 })
  assert.ok(thin.fireRate < 1 && thin.damage === 1, 'a sally has no boost')

  // the same attackers: the wall shoots without moving, the field squads go for them
  for (const x of [w, out]) x.scene.attackers = [{ id: 'foe', ...place(base.gate, 8, 17, { x: 0, z: 0 }), soldiers: 6 }]
  const before = w.scene.squads.map((s) => ({ ...s }))
  w.d.step(w.scene, DT)
  assert.deepEqual(w.scene.squads, before)
  assert.equal(order(w, 'a').task, 'man-wall')
  assert.ok(w.scene.squads.some((s) => order(w, s.id).target === 'foe'))
  out.d.step(out.scene, DT)
  assert.ok(['a', 'b'].some((id) => order(out, id).task === 'fight' && order(out, id).target === 'foe'))
}

// ---- the wall squads go where the attack is
{
  const w = world('lockdown')
  run(w, 15)
  w.scene.attackers = [{ id: 'foe', x: -60, z: -20, soldiers: 6 }]
  for (let i = 0; i < 400; i++) {
    w.scene.attackers[0].x = -50
    run(w, DT)
    w.scene.attackers = [{ id: 'foe', x: -50, z: -20, soldiers: 6 }]
  }
  assert.ok(w.scene.squads.some((s) => s.x < -35), 'somebody holds the left wall')
}

// ---- the barrier blocks attackers, from any side, at any frame length
for (const site of [base, field, slanted]) {
  for (const f of FACTION_IDS) {
    const b = new ForwardBarrier(f, site.gate)
    assert.equal(b.block({ x: site.gate.x, z: site.gate.z }, 0.5, site.gate.x, site.gate.z), -1, 'nothing before it is raised')
    b.raise()
    for (let i = 0; i < 100; i++) b.step(DT, 1)
    assert.ok(b.closed)
    const rng = makeRng(7)
    for (let n = 0; n < 60; n++) {
      const a = place(site.gate, (rng() - 0.5) * 60, BARRIER.depth + 3 + rng() * 25, { x: 0, z: 0 })
      const speed = [0.1, 0.5, 3, 60][n % 4]
      for (let i = 0; i < 400; i++) {
        const { x, z } = a
        const to = place(site.gate, (rng() - 0.5) * 8, rng() * 3, { x: 0, z: 0 })
        const d = Math.hypot(to.x - x, to.z - z)
        a.x += ((to.x - x) / d) * Math.min(d, speed)
        a.z += ((to.z - z) / d) * Math.min(d, speed)
        b.block(a, 0.5, x, z)
        // (the wall itself: no attacker behind its face)
        const v = vOf(site.gate, a.x, a.z)
        if (v < 0.5) place(site.gate, uOf(site.gate, a.x, a.z), 0.5, a)
        const u = uOf(site.gate, a.x, a.z) / BARRIER.half
        const inside = b.sections.every((s) => (a.x - s.ax) * s.nx + (a.z - s.az) * s.nz < 0)
        assert.ok(!inside, `${f}: got in at u ${u}`)
      }
    }
    // those already inside stay inside, and a body it rises under is put to one side
    const inn = place(site.gate, 0, 5, { x: 0, z: 0 })
    const { x, z } = inn
    place(site.gate, 0, 40, inn)
    assert.ok(b.block(inn, 0.5, x, z) >= 0)
    assert.ok(vOf(site.gate, inn.x, inn.z) < BARRIER.depth)

    // shots at head height stop, high ones pass over; its health runs out and leaves one gap
    const stop = { section: -1, x: 0, y: 0, z: 0 }
    const far = place(site.gate, 0, 30, { x: 0, z: 0 })
    assert.ok(b.stopsShot(far.x, 1.4, far.z, site.gate.x, 1.4, site.gate.z, stop))
    assert.ok(Math.abs(vOf(site.gate, stop.x, stop.z) - vOf(site.gate, b.middle.x, b.middle.z)) < 1)
    assert.ok(!b.stopsShot(far.x, 12, far.z, site.gate.x, 6, site.gate.z, stop))
    const i = b.sectionAt(b.middle.x, b.middle.z, 2)
    assert.equal(i, 3)
    assert.equal(b.hurt(i, 100), 100)
    assert.equal(b.hurt(i, 1e6), BARRIERS[f].hp - 100)
    assert.ok(!b.closed && !b.broken)
    assert.ok(!b.stopsShot(far.x, 1.4, far.z, site.gate.x, 1.4, site.gate.z, stop))
    const walker = { ...far }
    for (let k = 0; k < 200; k++) {
      const p = { ...walker }
      place(site.gate, 0, vOf(site.gate, walker.x, walker.z) - 0.2, walker)
      b.block(walker, 0.5, p.x, p.z)
    }
    assert.ok(vOf(site.gate, walker.x, walker.z) < 2, 'through the gap')
  }
  // the counter triangle: Tide breaks Flame faster than Gale does
  const flame = new ForwardBarrier('flame', site.gate)
  flame.raise()
  assert.ok(flame.hurt(0, 100, 'tide') > 100 && flame.hurt(0, 100, 'gale') < 100)
}

// ---- in a whole defence: attackers reach the gate in a lockdown, but not past the barrier
{
  const reach = (stance: StanceId): number => {
    const w = world(stance)
    run(w, 15)
    w.scene.attackers = [-8, 0, 8].map((u, i) => ({ id: `f${i}`, ...place(base.gate, u, 40, { x: 0, z: 0 }), soldiers: 6 }))
    run(w, 25)
    return Math.min(...w.scene.attackers.map((a) => Math.hypot(a.x - base.gate.x, a.z - base.gate.z)))
  }
  assert.ok(reach('lockdown') < 0.5)
  assert.ok(reach('sally') > BARRIER.depth * 0.8)
}

// ---- changing: refused with a reason, a cool-down, the barrier covers the retreat
{
  const w = world('lockdown')
  w.d.step(w.scene, DT)
  assert.equal(w.d.order('lockdown'), 'same')
  run(w, 10)
  w.events.length = 0
  assert.equal(w.d.order('sally'), null)
  assert.equal(w.d.order('lockdown'), 'changing')
  run(w, 25)
  assert.deepEqual(kinds(w).slice(0, 3), ['stance', 'muster', 'sortie'])
  assert.equal(w.d.phase, 'field')
  assert.equal(w.d.order('lockdown'), 'cooldown')
  assert.ok(w.d.cooldown > 0)
  run(w, STANCE_RULES.cooldown.sally)
  assert.equal(w.d.order('lockdown'), null)
  let covered = true
  run(w, 14, () => {
    if (w.d.phase === 'withdraw') covered &&= w.d.barrier.closed
  })
  assert.ok(covered)
  assert.equal(w.d.phase, 'sealed')
  assert.equal(w.d.barrier.phase, 'down')
  assert.ok(w.scene.squads.every((s) => isInside(base.gate, s.x, s.z)), 'nobody left outside')
  // (whole again next time)
  w.d.barrier.raise()
  assert.ok(w.d.barrier.sections.every((s) => s.hp === s.maxHp))

  const few = world('lockdown')
  few.scene.squads = [{ id: 'a', x: 0, z: 20, soldiers: 3, ranged: 0 }]
  run(few, 3)
  assert.equal(few.d.order('sally'), 'troops')
}

// ---- without the hero the troops raise it, slower; heavy losses call the sally off; a breach does too
{
  const time = (hero: boolean): number => {
    const w = world('sally')
    if (!hero) w.scene.hero = null
    let from = 0
    let to = 0
    let t = 0
    run(w, 30, () => {
      t += DT
      if (!from && w.d.barrier.phase === 'raising') from = t
      if (!to && w.d.barrier.phase === 'up') to = t
    })
    assert.ok(to > 0)
    return to - from
  }
  assert.ok(time(false) > time(true) * 1.5)

  const w = world('sally')
  run(w, 20)
  w.scene.squads[0].soldiers = 0
  w.scene.squads[1].soldiers = 2
  run(w, 15)
  assert.ok(w.events.some((e) => e.type === 'stance' && e.why === 'rout'))
  assert.equal(w.d.phase, 'sealed')
  assert.equal(w.d.orders.has('a'), false)

  const b = world('sally')
  run(b, 20)
  b.scene.breach = { x: -30, z: 41.5 }
  b.scene.attackers = [{ id: 'foe', x: -30, z: 60, soldiers: 6 }]
  run(b, 25)
  assert.ok(b.events.some((e) => e.type === 'stance' && e.why === 'breach'))
  assert.equal(b.d.order('sally'), 'breached')
  assert.equal(b.scene.squads.filter((s) => order(b, s.id).task === 'plug').length, 2)

  // locked out: they stand before the gate
  const l = world('sally')
  run(l, 60)
  assert.equal(l.d.order('lockdown'), null)
  for (let t = 0; t < 15; t += DT) l.d.step(l.scene, DT)
  assert.equal(l.d.phase, 'sealed')
  assert.ok(vOf(base.gate, order(l, 'a').x, order(l, 'a').z) > 0)
}

// ---- soldiers who join during a sally man the wall
{
  const w = world('sally')
  run(w, 20)
  w.scene.squads = [...w.scene.squads, { id: 'late', x: 0, z: 0, soldiers: 6, ranged: 0 }]
  run(w, 20)
  assert.equal(order(w, 'late').task, 'man-wall')
  assert.ok(Number.isFinite(order(w, 'late').x))
}

// ---- repairs: only in lockdown, worst first, within the budget, never a fallen or burning part
{
  const w = world('lockdown')
  const [gate, wall] = w.scene.parts
  gate.hp = 2400
  wall.hp = 800
  const all = 3000 + 2000 + 650
  run(w, 12)
  assert.ok(wall.hp > 800 && gate.hp === 2400, 'the worst first')
  assert.equal(w.d.hero.task, 'repair')
  run(w, 200)
  assert.ok(Math.abs(w.d.repaired - all * STANCE_RULES.repair.budget) < 1e-6)
  assert.ok(Math.abs(wall.hp + gate.hp - 3200 - w.d.repaired) < 1e-6)

  const s = world('sally')
  s.scene.parts[1].hp = 800
  run(s, 30)
  assert.equal(s.scene.parts[1].hp, 800)

  const f = world('lockdown')
  f.scene.parts[0].hp = 0
  f.scene.parts[1].hp = 500
  f.scene.parts[1].burnLeft = 5
  run(f, 20)
  assert.equal(f.d.repaired, 0)
}

// ---- the computer's choice
{
  const b: BaseComposition = {
    faction: 'tide', walls: 1, wallLevel: 3, turrets: 4, turretLevel: 3, melee: 8, ranged: 6, hero: true, attackers: null,
  }
  assert.equal(chooseStance({ ...b, turrets: 0, wallLevel: 1, melee: 20 }), 'sally', 'an army and few turrets')
  assert.equal(chooseStance({ ...b, turrets: 8, wallLevel: 8 }), 'lockdown', 'a fortress')
  assert.equal(chooseStance({ ...b, melee: 2, ranged: 1 }), 'lockdown')
  // the same base: Flame marches out, Stone digs in
  assert.equal(chooseStance({ ...b, faction: 'flame' }), 'sally')
  assert.equal(chooseStance({ ...b, faction: 'stone' }), 'lockdown')
  assert.ok(sallyShare({ ...b, attackers: 40 }) < sallyShare(b))
  assert.ok(sallyShare({ ...b, walls: 0.2 }) > sallyShare(b))
  assert.ok(sallyShare({ ...b, hero: false }) < sallyShare(b))

  // in a siege it changes once the turrets are gone and the walls are going, and no more often than the rules allow
  const w = world('lockdown', 'flame')
  const ai = new StanceAi({ wallLevel: 6, turretLevel: 6 })
  w.scene.turrets = Array.from({ length: 6 }, (_, i) => ({ id: `t${i}`, x: 0, z: 0, hp: 650, maxHp: 650 }))
  w.scene.hero = null
  let changes = 0
  const go = (s: number): void => run(w, s, () => void (ai.step(w.d, w.scene, DT) && changes++))
  go(20)
  assert.equal(w.d.stance, 'lockdown')
  for (const t of w.scene.turrets) t.hp = 0
  for (const p of w.scene.parts) p.hp *= 0.4
  go(40)
  assert.equal(w.d.stance, 'sally')
  assert.equal(changes, 1)
}

// ---- the same siege twice is the same siege
{
  const play = (): unknown => {
    const w = world('sally', 'gale')
    run(w, 12)
    w.scene.attackers = [{ id: 'f', ...place(base.gate, 3, 35, { x: 0, z: 0 }), soldiers: 6 }]
    run(w, 20)
    return [w.scene.squads, w.scene.hero, w.scene.attackers, w.events]
  }
  assert.deepEqual(play(), play())
}

console.log('defense stances: ok')
