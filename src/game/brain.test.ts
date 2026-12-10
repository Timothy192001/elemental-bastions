import { LAYOUTS } from './elements.ts'
import {
  BRAIN,
  assess,
  type Attacker,
  closeIn,
  elementEdge,
  gatherDecision,
  hash01,
  retreatDecision,
  retreatPoint,
  slotBase,
  slotOffset,
  type BrainUnit,
} from './brain.ts'

function assert(cond: unknown, msg?: string): asserts cond {
  if (!cond) throw new Error(msg || 'assertion failed')
}
function equal<T>(actual: T, expected: T, msg?: string): void {
  if (actual !== expected) {
    throw new Error(msg || `expected ${String(expected)} but got ${String(actual)}`)
  }
}

let nextId = 1
function unit(over: Partial<BrainUnit> & { faction: BrainUnit['faction'] }): BrainUnit {
  return { id: nextId++, role: 'march', x: 0, z: 0, hp: 100, maxHp: 100, alive: true, ...over }
}
const opts = { currentId: -1, seed: 1 }

equal(hash01(5, 9), hash01(5, 9), 'hash is deterministic')
for (let i = 0; i < 200; i++) {
  const h = hash01(i, i * 3)
  assert(h >= 0 && h < 1, 'hash stays in [0,1)')
}

{
  const me = unit({ faction: 'earth' })
  const near = unit({ faction: 'air', x: 3 })
  const far = unit({ faction: 'air', x: 8 })
  equal(assess(me, [far, near, me], opts).target, near, 'closer enemy wins on distance alone')
  equal(assess(me, [unit({ faction: 'air', x: 12 })], opts).target, null, 'out of range is ignored')
  equal(assess(me, [unit({ faction: 'earth', x: 2 })], opts).target, null, 'allies are not targets')
  equal(assess(me, [unit({ faction: 'air', x: 2, alive: false })], opts).target, null, 'the dead are not targets')
  equal(assess(me, [], opts).nearestDist, Infinity, 'no enemies means infinite distance')
}

// team modes: bastions on the same side are not targets either
{
  const me = unit({ faction: 'earth' })
  const allyAir = unit({ faction: 'air', x: 2 })
  const foe = unit({ faction: 'fire', x: 5 })
  const friendly = (a: string, b: string) => (a === 'earth' || a === 'air') === (b === 'earth' || b === 'air')
  equal(assess(me, [allyAir, foe], { ...opts, friendly }).target, foe, 'allied bastion skipped for a farther enemy')
  equal(assess(me, [allyAir], { ...opts, friendly }).target, null, 'only allies: no target')
  equal(assess(me, [allyAir], { ...opts, friendly }).nearestDist, Infinity, 'allies do not count as nearby enemies')
  equal(assess(me, [allyAir, foe], opts).target, allyAir, 'without the option every other bastion is an enemy')
}

{
  const me = unit({ faction: 'earth' })
  const healthy = unit({ faction: 'air', x: 4 })
  const hurt = unit({ faction: 'air', x: 7, hp: 20 })
  equal(assess(me, [healthy, hurt], opts).target, hurt, 'finish off the wounded')
}

{
  const me = unit({ faction: 'earth' })
  const bot = unit({ faction: 'air', x: 5 })
  const hero = unit({ faction: 'air', x: 5, z: 0.1, role: 'player' })
  equal(assess(me, [bot, hero], opts).target, hero, 'player is preferred')
}

{
  const me = unit({ faction: 'fire' })
  const rival = unit({ faction: 'water', x: 5 })
  const other = unit({ faction: 'air', x: 5, z: 0.05 })
  equal(assess(me, [other, rival], opts).target, rival, 'RIVAL element is preferred')
  const water = unit({ faction: 'water' })
  const earth = unit({ faction: 'earth', x: 5 })
  const fire = unit({ faction: 'fire', x: 5, z: 0.05 })
  equal(assess(water, [earth, fire], opts).target, fire, 'earth resists, so pick the softer target')
  const air = unit({ faction: 'air' })
  equal(assess(air, [earth, fire], opts).target, earth, 'but air marches on earth, so the rival bonus wins')
  assert(elementEdge('fire', 'water') > elementEdge('fire', 'earth'), 'edge: rival beats resist')
  assert(elementEdge('fire', 'fire') < 0, 'fire mirror wastes burn')
  assert(elementEdge('air', 'air') === 0, 'air mirror is neutral')
}

{
  const me = unit({ faction: 'earth' })
  const held = unit({ faction: 'air', x: 5 })
  const closer = unit({ faction: 'air', x: 4 })
  equal(assess(me, [closer, held], { currentId: held.id, seed: 1 }).target, held, 'held target survives a small gain')
  equal(assess(me, [closer, held], { currentId: -1, seed: 1 }).target, closer, 'without the bonus the closer one wins')
  const weak = unit({ faction: 'air', x: 4, hp: 15 })
  equal(assess(me, [weak, held], { currentId: held.id, seed: 1 }).target, weak, 'a nearly dead enemy overrides stickiness')
}

{
  const me = unit({ faction: 'earth' })
  const edge = unit({ faction: 'air', x: 12 })
  equal(assess(me, [edge], { currentId: edge.id, seed: 1 }).target, edge, 'held target keeps within the leash')
  equal(assess(me, [edge], { currentId: -1, seed: 1 }).target, null, 'a fresh target is not picked past engage range')
  const gone = unit({ faction: 'air', x: 14 })
  equal(assess(me, [gone], { currentId: gone.id, seed: 1 }).target, null, 'beyond the leash it is dropped')
}

{
  const me = unit({ faction: 'earth' })
  const piled = unit({ faction: 'air', x: 4 })
  const free = unit({ faction: 'air', x: 5, z: 0.1 })
  const attackers = new Map<number, Attacker[]>([[piled.id, [901, 902, 903, 904].map((id) => ({ id, base: 0 }))]])
  equal(assess(me, [piled, free], { currentId: -1, seed: 1, attackers }).target, free, 'pick the free target')
  equal(assess(me, [piled, free], opts).target, piled, 'no pile, nearest wins')
  const withSelf = new Map<number, Attacker[]>([[piled.id, [{ id: me.id, base: 0 }]]])
  equal(assess(me, [piled, free], { currentId: -1, seed: 1, attackers: withSelf }).target, piled, 'self does not count as crowd')
}

{
  const me = unit({ faction: 'earth' })
  const a = assess(me, [unit({ faction: 'fire', x: 6 }), unit({ faction: 'fire', x: 20 })], opts)
  equal(a.enemiesNear, 1, 'one enemy inside nearRadius')
  equal(Math.round(a.nearestDist), 6, 'nearest distance')
}

{
  const base = { hpFrac: 0.2, defending: false, nearestEnemy: 4, cooling: false, seed: 3 }
  const r = retreatDecision(base)
  assert(r.retreat, 'badly wounded and threatened: back off')
  assert(r.duration >= BRAIN.retreatMin && r.duration <= BRAIN.retreatMin + BRAIN.retreatSpan, 'retreat is a few seconds')
  equal(retreatDecision({ ...base, seed: 3 }).duration, r.duration, 'duration is deterministic')
  assert(!retreatDecision({ ...base, defending: true }).retreat, 'defenders hold the line')
  assert(!retreatDecision({ ...base, cooling: true }).retreat, 'no back-to-back retreats')
  assert(!retreatDecision({ ...base, hpFrac: 0.6 }).retreat, 'healthy bots stay')
  assert(!retreatDecision({ ...base, nearestEnemy: 20 }).retreat, 'no threat, no retreat')
  const rally = { x: 0, z: 0 }
  const tower = { x: 20, z: 0 }
  const toTower = retreatPoint({ x: 24, z: 0 }, rally, [tower])
  equal(toTower.kind, 'tower', 'falls back to the closer tower')
  assert(Math.abs(Math.hypot(toTower.x - tower.x, toTower.z - tower.z) - BRAIN.retreatStandoff) < 1e-6, 'stops at the standoff')
  const toCore = retreatPoint({ x: 10, z: 0 }, rally, [tower])
  equal(toCore.kind, 'core', 'falls back to the rally point when it is closer')
  const already = retreatPoint({ x: 1, z: 1 }, rally, [])
  equal(already.x, 1, 'already there: stay put')
}

{
  const target = { x: 0, z: 0 }
  const bots = [
    { id: 30, x: -3, z: -9 },
    { id: 10, x: 0, z: -9 },
    { id: 20, x: 3, z: -9 },
  ]
  const group: Attacker[] = bots.map((b) => ({ id: b.id, base: slotBase(b, target) }))
  const slots = bots.map((b, i) => {
    const o = slotOffset(b.id, group[i].base, group)
    return { id: b.id, x: o.x, z: o.z }
  })
  assert(slots[0].x < slots[1].x && slots[1].x < slots[2].x, 'slots keep the bots left-to-right order, whatever the ids')
  const angle = (p: { x: number; z: number }) => Math.atan2(p.x, p.z)
  assert(Math.abs(angle(slots[0]) - angle(slots[1])) > 0.9, 'neighbours get distinct slots')
  assert(Math.abs(angle(slots[1]) - angle(slots[2])) > 0.9, 'all three are spread')
  for (const s of slots) {
    assert(Math.abs(Math.hypot(s.x, s.z) - BRAIN.slotRadius) < 1e-6, 'slot sits on the ring')
  }
  const reversed = slotOffset(10, group[1].base, [...group].reverse())
  equal(Math.round(reversed.x * 1000), Math.round(slots[1].x * 1000), 'slot ignores list order')
  const without = slotOffset(10, group[1].base, [group[0], group[2]])
  equal(Math.round(without.x * 1000), Math.round(slots[1].x * 1000), 'same slot whether or not the list includes self')
  const solo = slotOffset(5, slotBase({ x: 0, z: 8 }, target), [])
  assert(Math.abs(solo.x) < 1e-6 && solo.z > 0, 'a lone attacker takes its own side')
  const crowd: Attacker[] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((id) => ({ id, base: id * 0.05 }))
  for (const c of crowd) {
    const s = slotOffset(c.id, c.base, crowd)
    assert(Math.abs(Math.atan2(s.x, s.z) - c.base) <= BRAIN.slotMaxOffset + 1e-9, 'slots never wrap round the back')
  }
  const wrap: Attacker[] = [
    { id: 1, base: Math.PI - 0.1 },
    { id: 2, base: -Math.PI + 0.1 },
  ]
  const w1 = slotOffset(1, wrap[0].base, wrap)
  const w2 = slotOffset(2, wrap[1].base, wrap)
  assert(Math.abs(Math.atan2(w1.x, w1.z) - Math.atan2(w2.x, w2.z)) > 0.5, 'bearings either side of +-pi are still ordered')
  assert(!closeIn(false, 6, 9), 'far from the slot: keep walking to it')
  assert(closeIn(false, 1, 9), 'at the slot: run in')
  assert(closeIn(false, 6, BRAIN.slotRadius), 'already inside the ring: just fight')
  assert(closeIn(true, 6, 7), 'once running in, keep running in')
  assert(!closeIn(true, 6, BRAIN.slotRadius + 3.5), 'target ran off: take a new slot')
  assert(BRAIN.slotRadius > 2.05 + 0.45 + 1, 'the ring sits outside the stop distance')
}

{
  const rival = LAYOUTS.fire
  const home = LAYOUTS.earth
  const core = { x: rival.x, z: rival.z }
  const hm = { x: home.x, z: home.z }
  const dirX = (hm.x - core.x) / Math.hypot(hm.x - core.x, hm.z - core.z)
  const dirZ = (hm.z - core.z) / Math.hypot(hm.x - core.x, hm.z - core.z)
  const sx = core.x + dirX * BRAIN.stageDist
  const sz = core.z + dirZ * BRAIN.stageDist
  const me = unit({ faction: 'earth', x: sx, z: sz })
  const ally = (dx: number, over: Partial<BrainUnit> = {}) =>
    unit({ faction: 'earth', x: sx + dx, z: sz, ...over })
  const idle = { committed: false, waited: 0, seed: 1 }
  const distant = () => unit({ faction: 'earth', x: sx, z: sz + 40 })

  assert(gatherDecision(unit({ faction: 'earth', x: sx - 20, z: sz }), [], core, hm, idle).push, 'far away: keep walking')
  assert(gatherDecision(unit({ faction: 'earth', x: core.x + 10, z: core.z }), [], core, hm, idle).push, 'inside commit range: never stall')
  assert(gatherDecision(me, [me], core, hm, idle).push, 'nobody to wait for: go')
  assert(gatherDecision(me, [me, ally(1, { role: 'defend' })], core, hm, idle).push, 'defenders are not part of the push')

  const far = distant()
  const wait = gatherDecision(me, [me, ally(2), far], core, hm, idle)
  assert(!wait.push, 'two marchers exist but only one is here: hold')
  equal(wait.near, 1, 'counts the ally at the staging point')
  equal(wait.available, 2, 'counts every living non-defender ally')
  assert(Math.abs(Math.hypot(wait.x - core.x, wait.z - core.z) - BRAIN.stageDist) < 1e-6, 'holds at the staging point')

  const trio = [me, ally(2), ally(-2), ally(3)]
  const go = gatherDecision(me, trio, core, hm, idle)
  assert(go.push && go.commit, 'three allies gathered: push and commit')

  const pair = [me, ally(2), ally(-2), far]
  assert(!gatherDecision(me, pair, core, hm, idle).push, 'two allies is not enough at first')
  assert(gatherDecision(me, pair, core, hm, { ...idle, waited: 6 }).push, 'two allies is enough once patience runs out')
  assert(!gatherDecision(me, [me, far], core, hm, { ...idle, waited: 6 }).push, 'an ally that has not arrived is not waited out early')
  assert(gatherDecision(me, [me, far, distant()], core, hm, { ...idle, waited: BRAIN.groupTimeout }).push, 'timeout releases everyone')
  assert(gatherDecision(me, [me, far, distant()], core, hm, { ...idle, committed: true }).push, 'a committed bot stays committed')

  const ahead = unit({ faction: 'earth', x: core.x + 15, z: core.z })
  const joined = gatherDecision(me, [me, ahead, ally(2), ally(-2)], core, hm, idle)
  assert(joined.push, 'allies already pushing count toward the group')

  const hero = unit({ faction: 'earth', role: 'player', x: sx + 1, z: sz })
  const withHero = gatherDecision(me, [me, hero, ally(2), ally(-2)], core, hm, idle)
  assert(withHero.push, 'the player standing with the group counts')
  equal(withHero.available, 2, 'but the player is not someone to wait for')
}

{
  const me = unit({ faction: 'earth' })
  const list = [unit({ faction: 'air', x: 4 }), unit({ faction: 'fire', x: 6, hp: 30 })]
  const snapshot = JSON.stringify(list)
  const a = assess(me, list, opts)
  const b = assess(me, list, opts)
  equal(a.target, b.target, 'assess repeats')
  equal(a.score, b.score, 'score repeats')
  equal(JSON.stringify(list), snapshot, 'assess does not mutate its input')
}

// Speed pass: game.ts gives assess only the fighters within BRAIN.leashRange + 3 m (from its fighter grid).
// The chosen target and the retreat answer (a foe within retreatThreat?) must be the same as with everyone.
{
  const els = ['fire', 'water', 'earth', 'air'] as const
  let seed = 3
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
  for (let n = 0; n < 500; n++) {
    const units = []
    for (let i = 0; i < 120; i++) {
      units.push({ id: i, faction: els[Math.floor(rnd() * 4)], role: 'attack', x: rnd() * 80 - 40, z: rnd() * 80 - 40, hp: 50 + rnd() * 50, maxHp: 100, alive: rnd() > 0.1 })
    }
    const self = units[0]
    const near = units.filter((u) => Math.hypot(u.x - self.x, u.z - self.z) <= BRAIN.leashRange + 3)
    const opt = { currentId: n % 3 === 0 ? units[5].id : -1, seed: n }
    const all = assess(self, units, opt)
    const few = assess(self, near, opt)
    assert(few.target?.id === all.target?.id, `target differs in battle ${n}`)
    assert((few.nearestDist <= BRAIN.retreatThreat) === (all.nearestDist <= BRAIN.retreatThreat), `retreat answer differs in battle ${n}`)
    assert(few.enemiesNear === all.enemiesNear, `enemiesNear differs in battle ${n}`)
  }
}

console.log('brain tests passed')
