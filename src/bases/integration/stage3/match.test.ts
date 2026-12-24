// The base siege's rules put together: whole sieges, and a player on either side.
// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/integration/stage3/match.test.ts
import assert from 'node:assert/strict'
import * as YUKA from 'yuka'
import { RUINED_PLAIN } from '../../../game/map-defs.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { yukaSteering, type YukaLib } from '../../siege/squads/index.ts'
import { FACE, fixedCircles, siegeMap } from './ground.ts'
import { HudView, objective } from './hud-view.ts'
import { SiegeMatch } from './match.ts'
import { simulate } from './simulate.ts'
import type { MatchOptions } from './types.ts'

// ---- whole sieges, the computer on both sides ----
const heard = new Map<string, number>()
const won = { attacker: 0, defender: 0 }
const breaches = new Set<string>()
for (const a of FACTION_IDS) for (const [k, d] of FACTION_IDS.entries()) {
  if (a === d) continue
  const { m, r, heard: h } = simulate(a, d, 11 + k * 13, k % 2 ? 800 : 1300, k % 2 ? { stance: 'sally' } : {})
  for (const [n, v] of h) heard.set(n, (heard.get(n) ?? 0) + v)
  won[r.winner]++
  if (r.breached) breaches.add(a)
  const why = `${a} v ${d}`
  assert.ok(r.stage1Time > 20 && r.stage1Time + r.stage2Time < 600, `${why}: ${r.stage1Time} + ${r.stage2Time}`)
  assert.ok(r.destroyed >= 0 && r.destroyed <= 1, why)
  assert.equal(!!r.breached, r.stage2Time > 0, `${why}: Stage 2 begins with a breach and only then`)
  if (r.reason === 'citadel-captured' || r.reason === 'core-destroyed') assert.equal(r.winner, 'attacker')
  for (const s of ['attacker', 'defender'] as const) assert.ok(m.own(s).left <= m.own(s).total && r.survivors[s] <= r.deployed[s], why)
}
assert.ok(won.attacker >= 2 && won.defender >= 1, `both sides can win: ${JSON.stringify(won)}`)
assert.equal(breaches.size, 4, 'every element gets through a wall')
// every system of the siege was at work
for (const n of [
  'turrets:fired', 'turrets:impact', 'siege:turret-down', 'walls:breach', 'shield:hit', 'traps:burst', 'inner:citadel-open', 'siege:phase', 'traps:triggered', 'stances:barrier-up', 'stances:phase', 'inner:zone-taken', 'siege:result',
]) assert.ok([...heard.keys()].includes(n), `${n} was never heard: ${[...heard.keys()].join(' ')}`)
for (const f of ['stone', 'flame', 'gale', 'tide', 'commands', 'counter-fire', 'champion']) assert.ok([...heard.keys()].some((k) => k.startsWith(`${f}:`)), `nothing from ${f}`)

// ---- the same seed plays the same siege ----
{
  const [a, b] = [simulate('gale', 'tide', 5, 800), simulate('gale', 'tide', 5, 800)]
  assert.deepEqual(a.r, b.r)
  assert.deepEqual([...a.heard], [...b.heard])
}

// ---- a player ----
const men = (id: string): MatchOptions['attackers'][number] => ({ id, troops: [{ role: 'vanguard', tier: 1, count: 3 }, { role: 'ranged', tier: 1, count: 2 }, { role: 'breacher', tier: 1, count: 1 }] })
const made = (o: Partial<MatchOptions>): SiegeMatch => {
  const m = new SiegeMatch({
    seed: 3, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd'].map(men), defenders: ['e', 'f', 'g', 'h'].map(men), wallLevel: 1, turretLevel: 1,
    player: 'attacker', trophies: { attack: 0, defend: 0 }, steering: yukaSteering(YUKA as unknown as YukaLib), ...o,
  })
  m.begin()
  return m
}
const run = (m: SiegeMatch, seconds: number, until: () => boolean = () => false): void => {
  for (let t = 0; t < seconds && !m.result && !until(); t += 1 / 30) {
    m.step(1 / 30)
    m.events.length = 0
  }
}

// attacking: the squads do what they are told, and the hero helps
{
  const m = made({})
  const hud = new HudView(m)
  assert.equal(m.phase, 'stage1_outer_siege')
  assert.match(objective(m), /Breach the outer wall of the Stone base/)
  run(m, 0.1)
  const before = m.scene.squads.map((s) => s.z)
  assert.equal(m.command({ command: 'shield-march', lane: 'center' }).ok, true)
  run(m, 14)
  let v = hud.update(m)
  assert.equal(v.side, 'attack')
  assert.equal(v.squads.length, 4)
  assert.ok(v.squads.some((s) => s.shield), 'shields are up')
  run(m, 14)
  assert.ok(m.scene.squads.some((s, i) => s.z > before[i] + 6), 'they march')
  m.command({ command: 'attack-wall' })
  // the hero breaks the wall by hand
  m.hero = { x: 0, z: FACE - 2, yaw: 0, up: true }
  run(m, 200, () => {
    const wall = m.heroTargets('attacker').filter((t) => t.thing).sort((a, b) => Math.hypot(a.x, a.z - FACE) - Math.hypot(b.x, b.z - FACE))[0]
    if (wall) m.strikeAt('attacker', wall.id, 40, 4, 0, FACE - 2)
    return m.phase !== 'stage1_outer_siege'
  })
  assert.equal(m.phase, 'breach_transition', 'the wall falls')
  assert.ok(m.opening)
  run(m, 20, () => m.phase === 'stage2_inner_citadel')
  assert.equal(m.phase, 'stage2_inner_citadel')
  assert.equal(m.stage, 'inner')
  v = hud.update(m)
  assert.equal(v.stage, 'inner')
  assert.ok(v.squads.length > 0 && v.foes.length > 0)
  // and wins inside
  run(m, 400, () => {
    for (const t of m.heroTargets('attacker').slice(0, 3)) m.strikeAt('attacker', t.id, 30, 4, t.x, t.z - 1)
    return false
  })
  assert.equal(m.result?.winner, 'attacker')
  assert.ok(m.result!.destroyed > 0.5)
}

// defending: squads to the lanes, traps, both stances
{
  const m = made({ player: 'defender' })
  const hud = new HudView(m)
  assert.match(objective(m), /Hold the outer wall/)
  const v = hud.update(m)
  assert.equal(v.side, 'defend')
  assert.ok(v.trapStock && Object.values(v.trapStock).some((n) => n > 0))
  assert.ok(v.squads.length > 1)
  assert.equal(m.send(v.squads[0].id, 'left'), null)
  assert.equal(typeof m.send('nobody', 'left'), 'string')
  for (const t of ['sinkpit', 'bramble-snare', 'cinder-cache']) if (m.trapStock()[t as 'sinkpit'] > 0) {
    const n = m.traps.traps.length
    assert.equal(m.layTrap(t, 'center'), null, t)
    assert.equal(m.traps.traps.length, n + 1)
  }
  const was = m.stances.stance
  run(m, 3)
  const other = was === 'sally' ? 'lockdown' : 'sally'
  assert.equal(m.setStance(other), null)
  run(m, 5)
  assert.equal(m.stances.stance, other)
  assert.equal(typeof m.setStance(was), 'string', 'a stance cannot be changed all the time, and it says so')
  run(m, 600)
  assert.ok(m.result, 'a defense ends by itself')
}

// giving up
{
  const m = made({})
  run(m, 2)
  m.retreat()
  assert.equal(m.result?.reason, 'retreat')
  assert.equal(m.result?.winner, 'defender')
}

// ---- the ground ----
for (const f of FACTION_IDS) {
  const map = siegeMap(f, 'fire', RUINED_PLAIN)
  assert.equal(new Set(Object.values(map.bases).map((b) => `${b.x},${b.z}`)).size, 4, 'four corners')
  assert.ok(map.modes?.includes('siege'))
}
{
  const m = made({ seed: 9 })
  const out = fixedCircles(m.ground)
  assert.ok(out.length > 20)
  // nobody starts inside something solid
  for (const s of m.scene.squads) for (const c of out) assert.ok(Math.hypot(s.x - c.x, s.z - c.z) > c.r - 0.2, `${s.id} stands in the scenery`)
}
console.log(`stage3 ok (attack won ${won.attacker} of 12)`)
