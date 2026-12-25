import assert from 'node:assert/strict'
// @ts-expect-error (node's own types are not part of this project)
import { readFileSync, readdirSync } from 'node:fs'
import { CombatRunner } from '../../game/combat-run.ts'
import { DUEL_ELEMENT } from '../../game/duel-pace.ts'
import { GameFeel } from '../../game/feel.ts'
import { KitRunner, type KitHost } from '../../game/kit-run.ts'
import { TechniqueRunner } from '../../game/techniques-run.ts'
import { applyBalance } from '../duel-balance-win-loss/balance.ts'
import type { FeatureContext } from '../types.ts'
import { Foes, type Body } from './foes.ts'
import { ArenaBalance } from './register.ts'
import { BEAT, ChargeBeat, ENERGY, FLOW, MIND, Memory, Mind, REPEAT, Rhythm, SETTLE, TEAM_POWER, repeatDamage, repeatSlow, settleShare } from './rules.ts'

const DT = 1 / 60
const run = (seconds: number, tick: () => void): void => {
  for (let t = 0; t < seconds; t += DT) tick()
}
const calm = { stunned: false, free: true, near: true }

// the same move again: weaker and slower each time, another in between makes up for one, and it is forgotten in time
{
  for (let n = 1; n < 5; n++) assert.ok(repeatDamage(n) <= repeatDamage(n - 1) && repeatSlow(n) >= repeatSlow(n - 1))
  assert.ok(repeatDamage(0) === 1 && repeatDamage(9) >= 0.4)
  const m = new Memory()
  assert.deepEqual([m.use('a'), m.use('a'), m.use('a')], [0, 1, 2])
  assert.equal(m.use('b'), 0)
  assert.equal(m.use('a'), 2)
  const v = new Memory()
  assert.deepEqual([v.use('a'), v.use('b'), v.use('a'), v.use('b'), v.use('a')], [0, 0, 0, 0, 0], 'moves that take turns stay fresh')
  m.step(REPEAT.memory + 0.1)
  assert.equal(m.use('a'), 0)
}

// a mind in a team fight: a grace, a move shown before it goes, a short chance, and a rest in which nothing goes
{
  const m = new Mind(false, 'samurai', 0)
  assert.ok(!m.strikes && !m.casts)
  let t = 0
  let told = -1
  let went = -1
  while (went < 0 && t < 20) {
    if (m.step(DT, calm) === 'tell') told = t
    if (t < MIND.grace - 0.05) assert.ok(!m.strikes && !m.casts, 'nobody attacks in the grace')
    if (told >= 0 && m.casts) went = t
    t += DT
  }
  assert.ok(told >= MIND.grace && Math.abs(went - told - MIND.tell.samurai) < 0.05, `shown at ${told}, gone at ${went}`)
  m.began('tech', 'quake', 0.5)
  assert.ok(!m.strikes && !m.casts)
  let rest = 0
  while (!m.strikes) {
    m.step(DT, calm)
    rest += DT
  }
  assert.ok(Math.abs(rest - (MIND.recover.tech ?? 0)) < 0.05)
  // a blow that stuns breaks a move that is only shown
  const b = new Mind(false, 'samurai', 0)
  while (b.step(DT, calm) !== 'tell');
  b.step(DT, { ...calm, stunned: true })
  assert.equal(b.phase, 'recover')
  run(MIND.broken - 0.1, () => {
    b.step(DT, calm)
    assert.ok(!b.casts && !b.strikes)
  })
}

// energy: spent by every attack; winded there is no attack at all until enough is back
{
  const m = new Mind(true, 'samurai', 0)
  assert.ok(m.strikes && m.casts, 'one on one the Duel keeps the time')
  let n = 0
  while (!m.winded) {
    m.began('tech', `move ${n++}`, 0)
    run(1.2, () => m.step(DT, calm))
  }
  assert.ok(n >= 3 && n <= 8, `${n} great moves on end`)
  assert.ok(!m.strikes && !m.casts)
  let t = 0
  while (m.winded) {
    m.step(DT, calm)
    t += DT
  }
  assert.ok(m.energy >= ENERGY.ready && t > 1.5 && t < 4.5, `winded for ${t}`)
  const p = new Mind(true, 'samurai', 0)
  p.parried()
  assert.ok(p.energy === ENERGY.max - ENERGY.parried && !p.strikes)
  // the same great move three times on end
  const s = new Mind(true, 'samurai', 0)
  const worth = [0, 1, 2].map(() => (s.began('tech', 'quake', 0), s.cast))
  assert.deepEqual(worth, REPEAT.damage.slice(0, 3))
}

// three in a rhythm, closed by an element move
{
  const r = new Rhythm()
  const wait = (s: number): void => run(s, () => r.step(DT))
  r.blow()
  wait(0.5)
  r.blow()
  wait(0.5)
  assert.ok(r.closes('x') && r.move('x') && r.links === 0)
  // too late, and it starts over; mashing (two in one breath) is one link
  r.blow()
  wait(FLOW.late + 0.1)
  assert.equal(r.links, 0)
  r.blow()
  wait(FLOW.soon / 2)
  r.blow()
  assert.equal(r.links, 1)
  r.drop()
  // the same move three times is no chain; three different ones are
  assert.ok(!r.move('x'))
  wait(1)
  assert.ok(!r.move('x'))
  wait(1)
  assert.ok(!r.move('x') && r.links === 1)
  wait(0.5)
  assert.ok(!r.move('y'))
  wait(0.5)
  assert.ok(!r.closes('y') && r.closes('z') && r.move('z'))
  r.blow()
  wait(0.3)
  r.blow()
  r.struck()
  assert.equal(r.links, 1)
  r.struck()
  assert.equal(r.links, 0)
  // a parry is a link, and what follows soon answers it
  r.parried()
  assert.ok(r.answers && r.links === 1)
  wait(FLOW.answer + 0.05)
  assert.ok(!r.answers)
}

// a charge let go on the beat
{
  const after = (wait: number, level = 1): boolean => {
    const c = new ChargeBeat()
    let rang = 0
    for (let t = 0; t < 0.5; t += DT) if (c.step(DT, true, 0.5)) rang++
    for (let t = 0; t < wait; t += DT) if (c.step(DT, true, level)) rang++
    c.step(DT, false, 0)
    assert.equal(rang, level >= 1 ? 1 : 0)
    return c.thrown(level)
  }
  assert.ok(after(0.1) && after(BEAT.window - 0.05))
  assert.ok(!after(BEAT.window + 0.15) && !after(0.2, 0.9))
}

// the first picture: from standing still to standing still
{
  assert.ok(settleShare(0) === 0 && settleShare(SETTLE.time) === 1 && settleShare(9) === 1)
  let most = 0
  for (let t = 0; t < SETTLE.time; t += DT) most = Math.max(most, settleShare(t + DT) - settleShare(t))
  assert.ok(most < 0.04 && settleShare(DT) < 0.001)
}

for (const k of Object.values(TEAM_POWER)) assert.ok(k >= 0.5 && k <= 2.5)

// ---- the fighters of the game: their own waits are held and let go, and all is put back ----------------------------
const body = (id: number, faction: Body['faction'], role = 'defend'): Body => ({
  id, faction, role, x: id * 2, z: 0, yaw: 0, alive: true, hp: 200, maxHp: 200, damage: 10, swing: -1, cooldown: 0, stunT: 0, downT: -1, cast: '', castFaceT: 0, kitCd: 0, techCd: 0, mv: { y: 0, grounded: true },
  chargeCd: 0, ...{ wallCd: 0, moveCd: 0, moveThinkT: 0.3 },
})
type Waits = Body & { moveCd: number; moveThinkT: number }
{
  const own = [KitRunner.prototype.update, TechniqueRunner.prototype.start, CombatRunner.prototype.event, GameFeel.prototype.onHit] as unknown[]
  const told: string[] = []
  const foes = new Foes({ tell: (b) => void told.push(`tell ${b.id}`), winded: (b) => void told.push(`winded ${b.id}`) })
  const units = [body(1, 'air', 'player'), body(2, 'earth'), body(3, 'earth'), body(4, 'air')]
  const dealt: number[] = []
  const hit = (_v: unknown, _c: unknown, damage: number): void => void dealt.push(damage)
  const host = { units: () => units, foe: (a: string, b: string) => a !== b, hit } as unknown as KitHost
  const kit = Object.assign(Object.create(KitRunner.prototype) as KitRunner, { host })
  ;(foes as unknown as { meet(k: KitRunner): void }).meet(kit)
  foes.on = true
  foes.step(DT)
  const b = units[1] as Waits
  assert.ok(b.cooldown > 0 && b.moveCd > 0, 'the opening grace holds both waits')
  assert.ok(units[0].cooldown === 0 && units[0].maxHp === 200, 'the player is left alone')
  let gone = false
  run(12, () => {
    for (const u of units as Waits[]) {
      u.cooldown = Math.max(0, u.cooldown - DT)
      u.moveCd = Math.max(0, u.moveCd - DT)
    }
    if (!gone && b.moveCd === 0) gone = told.includes('tell 2')
    foes.step(DT)
  })
  assert.ok(gone, 'a move is shown, then let go')
  // the same great move twice: weaker, its kind stays shut, the other opens; its hits go through the game's own door
  const began = (move: string): void => (foes as unknown as { began(id: number, family: string, move: string): void }).began(2, 'tech', move)
  b.techCd = b.kitCd = 6
  began('quake')
  began('quake')
  assert.equal(b.kitCd, 1)
  b.techCd = 0
  foes.step(DT)
  assert.ok(b.techCd > 0)
  host.hit(units[0] as never, b as never, 20, {} as never)
  assert.ok(Math.abs(dealt[0] - 20 * REPEAT.damage[1] * TEAM_POWER.earth) < 1e-9)
  foes.clear()
  assert.equal(b.damage, 10)
  host.hit(units[0] as never, b as never, 20, {} as never)
  assert.equal(dealt[dealt.length - 1], 20, 'out of a fight nothing is weighed')
  foes.dispose()
  assert.ok((host as unknown as { hit: unknown }).hit === hit)
  assert.deepEqual(own.map((f, i) => f === [KitRunner.prototype.update, TechniqueRunner.prototype.start, CombatRunner.prototype.event, GameFeel.prototype.onHit][i]), [true, true, true, true])
}

// the Duel's table: weighed only in a fight, still written by others, and a plain table again afterwards
{
  const was = { ...DUEL_ELEMENT.air }
  const ctx = { mode: 'menu', phase: 'menu', element: 'air', player: () => null, hook: () => { throw new Error('no game') } } as unknown as FeatureContext
  const a = new ArenaBalance(ctx)
  assert.equal(DUEL_ELEMENT.air.power, was.power)
  const back = applyBalance()
  assert.equal(DUEL_ELEMENT.air.power, 1.35)
  back()
  a.dispose()
  assert.deepEqual({ ...DUEL_ELEMENT.air }, was)
  assert.ok(Object.getOwnPropertyDescriptor(DUEL_ELEMENT.air, 'power')?.writable)
}

// a fight begins though the game's hooks have nothing to say (tests/one-player-loop mounts every feature like that)
{
  const ctx = { mode: 'duel', phase: 'play', element: 'air', player: () => null, hook: () => null } as unknown as FeatureContext
  const a = new ArenaBalance(ctx)
  a.update()
  assert.ok(a.foes.on && a.foes.skill === 'samurai')
  assert.equal(DUEL_ELEMENT.air.power > 0, true)
  a.dispose()
}

// words that must not be in this folder (put together here, so that they are not), and nothing of the orders' drawer
{
  const never = new RegExp(['ava' + 'tar', 'be' + 'nd'].join('|'), 'i')
  const dir = new URL('.', import.meta.url)
  for (const f of readdirSync(dir)) if (/\.(ts|md)$/.test(f)) assert.ok(!never.test(readFileSync(new URL(f, dir), 'utf8')), f)
}

console.log('arena-combat-balance: ok')
