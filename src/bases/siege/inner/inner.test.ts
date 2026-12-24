// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/siege/inner/inner.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { distanceToPolygon, isWalkable, starterBaseLayout } from '../../layout/index.ts'
import {
  INNER, INNER_ZONE_IDS, callReserve, canCallReserve, cellAt, createInner, isOpen, objectiveLine, orderUnit, retreat, stepInner,
  strike, takeEvents, timeLeft, troopsInside, zoneState,
  type InnerEvent, type InnerHero, type InnerSetup, type InnerState,
} from './index.ts'

const layout = starterBaseLayout('stone', 3)
const army = (...n: number[]): InnerSetup['survivors'] => n.map((soldiers, i) => ({ id: `s${i + 1}`, soldiers }))
const NO_GUARDS = { 'gate-court': 0, plaza: 0, barracks: 0, forge: 0, citadel: 0 }
const make = (o: Partial<InnerSetup> = {}): InnerState => createInner({ layout, attacker: 'stone', survivors: army(6, 6), ...o })
/** Nobody home and turrets that do not fire. */
const empty = (o: Partial<InnerSetup> = {}): InnerState => make({ garrison: NO_GUARDS, relief: 0, turretFire: false, ...o })

/** Runs until `done` or the end; returns what happened. */
function run(s: InnerState, done: (s: InnerState) => boolean = () => false, heroes: InnerHero[] = [], dt = 1 / 30): InnerEvent[] {
  const all: InnerEvent[] = []
  for (let i = 0; i < 300 / dt && !s.result && !done(s); i++) {
    stepInner(s, dt, heroes)
    takeEvents(s, (e) => all.push(e))
  }
  return all
}
const types = (events: InnerEvent[]): string[] => events.map((e) => e.type)

// ---- Stage 2 uses the troops that are left ----
{
  const s = make({ survivors: [
    { id: 'a', soldiers: 5, health: 430 }, { id: 'gone', soldiers: 0, health: 0 }, { id: 'dead', soldiers: 3, health: 0 },
    { id: 'b', soldiers: 4, power: 1.5, toughness: 2, faction: 'gale' },
  ] })
  const mine = s.units.filter((u) => u.side === 'attacker')
  assert.deepEqual(mine.map((u) => u.id), ['a', 'b'], 'squads that fell stay fallen')
  assert.deepEqual(mine.map((u) => u.hp), [430, 800], 'wounds come along')
  assert.equal(mine[1].damage, INNER.soldier.damage * 1.5)
  assert.equal(mine[1].faction, 'gale')
  assert.equal(s.carried, 9)
  assert.equal(troopsInside(s, 'attacker'), 9)
  assert.throws(() => make({ survivors: [{ id: 'a', soldiers: 1 }, { id: 'a', soldiers: 1 }] }))
  // the health decides how many still stand
  assert.equal(make({ survivors: [{ id: 'a', soldiers: 5, health: 210 }] }).carried, 3)
}
// Nobody left: lost before it begins.
assert.equal(make({ survivors: army(0) }).result?.reason, 'troops-lost')

// More survivors, a better chance; the soldiers alone need most of a full camp, a hero's blows make up for fewer.
{
  const few = make({ survivors: army(4) })
  run(few)
  assert.equal(few.result?.winner, 'defender')
  assert.equal(few.result?.reason, 'troops-lost')
  assert.equal(few.result?.survivors, 0)
  const many = make({ survivors: army(6, 6, 6) })
  run(many)
  assert.equal(many.result?.reason, 'citadel-captured')
  assert.ok(many.result!.survivors > 0 && many.result!.survivors < 18, 'at a price')
  assert.equal(many.result!.guardsFelled > 0, true)

  const helped = make({ survivors: army(5, 5) })
  const hero: InnerHero = { side: 'attacker', x: 0, z: 0, alive: true }
  for (let i = 0; i < 400 && !helped.result; i++) {
    const lead = helped.units.find((u) => u.side === 'attacker' && u.soldiers > 0)
    if (lead) Object.assign(hero, { x: lead.x, z: lead.z })
    const foe = helped.units.find((u) => u.side === 'defender' && u.soldiers > 0 && Math.hypot(u.x - hero.x, u.z - hero.z) < 6)
    if (foe) strike(helped, { kind: 'unit', id: foe.id }, 25, 'stone')
    stepInner(helped, 0.5, [hero])
  }
  assert.equal(helped.result?.winner, 'attacker', 'ten and a hero are enough')
}

// ---- capturing the Citadel wins ----
{
  const s = empty()
  assert.equal(zoneState(s, 'citadel').open, false)
  assert.match(objectiveLine(s), /Spawn Plaza/)
  const events = run(s)
  assert.equal(s.result?.winner, 'attacker')
  assert.equal(s.result?.reason, 'citadel-captured')
  assert.equal(s.result?.captured, 1)
  assert.equal(s.result?.survivors, 12)
  assert.deepEqual(events.filter((e) => e.type === 'zone-taken').map((e) => e.type === 'zone-taken' && e.zone).slice(-2), ['plaza', 'citadel'])
  assert.ok(types(events).indexOf('citadel-open') < types(events).lastIndexOf('zone-taken'))
  assert.equal(types(events).at(-1), 'end')
  // Over is over.
  const time = s.time
  stepInner(s, 5)
  retreat(s)
  assert.equal(s.time, time)
  assert.equal(s.result?.reason, 'citadel-captured')
  assert.equal(strike(s, { kind: 'core' }, 10), 0)
  assert.equal(orderUnit(s, 's1', 'core'), false)
}
// The meter: it takes its time, fewer take longer, guards stop it, and it runs back when nobody stands there.
{
  const meter = (soldiers: number): number => {
    const s = empty({ survivors: army(soldiers) })
    run(s, (x) => zoneState(x, 'citadel').progress > 0)
    const from = s.time
    run(s)
    return s.time - from
  }
  assert.ok(Math.abs(meter(4) - INNER.capture.citadel) < 0.2)
  assert.ok(Math.abs(meter(2) - INNER.capture.citadel * 2) < 0.3)

  const s = empty({ survivors: army(4) })
  run(s, (x) => zoneState(x, 'citadel').progress > 0.4)
  const z = zoneState(s, 'citadel')
  const guard: InnerHero = { side: 'defender', x: z.x, z: z.z, alive: true }
  const held = z.progress
  stepInner(s, 2, [guard])
  assert.equal(z.progress, held, 'contested')
  assert.ok(z.contested)
  assert.match(objectiveLine(s), /Clear the Inner Citadel/)
  guard.alive = false
  orderUnit(s, 's1', 'plaza')
  stepInner(s, 8, [guard])
  assert.ok(z.progress < held + 0.3 && !z.contested)
  const left = z.progress
  stepInner(s, 2)
  assert.ok(z.progress < left, 'it drains when they walk off')
}
// Not before the Plaza is taken: the Citadel and its core are shut.
{
  const s = empty()
  // (or they would stop at the Plaza's turrets, and take it while they are at it)
  for (const t of s.turrets) strike(s, { kind: 'turret', id: t.id }, 1e6)
  orderUnit(s, 's1', 'citadel')
  orderUnit(s, 's2', 'core')
  stepInner(s, 60)
  assert.equal(zoneState(s, 'citadel').progress, 0)
  assert.equal(strike(s, { kind: 'core' }, 100), 0)
  assert.equal(s.core.hp, s.core.maxHp)
  // Once it is open, destroying the core wins too.
  orderUnit(s, 's1', 'plaza')
  run(s, (x) => zoneState(x, 'citadel').open)
  assert.equal(strike(s, { kind: 'core' }, 100, 'stone'), 100)
  assert.equal(strike(s, { kind: 'core' }, 1e9), s.core.maxHp - 100, 'only what was left')
  assert.equal(s.result?.reason, 'core-destroyed')
  assert.equal(s.result?.winner, 'attacker')
}
{
  // soldiers told to go for the core break it themselves
  const s = empty({ garrison: { ...NO_GUARDS } })
  run(s, (x) => zoneState(x, 'citadel').open)
  s.core.hp = 200
  orderUnit(s, 's1', 'core')
  orderUnit(s, 's2', 'core')
  run(s)
  assert.equal(s.result?.reason, 'core-destroyed')
}

// ---- the reserves ----
{
  const s = make({ reserve: 99, turretFire: false })
  assert.equal(s.reserve, INNER.reserve.max, 'limited')
  assert.equal(canCallReserve(s), false, 'not at once')
  stepInner(s, INNER.reserve.first)
  const before = troopsInside(s, 'attacker')
  assert.ok(callReserve(s))
  assert.equal(troopsInside(s, 'attacker'), before + INNER.reserve.wave)
  assert.equal(callReserve(s), false, 'one wave at a time')
  assert.equal(s.reserve, INNER.reserve.max - INNER.reserve.wave)
}
{
  // they come by themselves, the siege is not lost while some are left, and they run out
  const s = make({ survivors: army(1), reserve: 6 })
  strike(s, { kind: 'unit', id: 's1' }, 1e6)
  assert.equal(s.result, null)
  const events = run(s)
  assert.deepEqual(events.flatMap((e) => (e.type === 'reserve' ? [e.soldiers] : [])), [4, 2])
  assert.equal(s.result?.reason, 'troops-lost')
  assert.equal(s.result?.called, 6)
  assert.equal(s.result?.reserveLeft, 0)
}
{
  // the defenders' relief comes from the Training Ground until that is taken
  const waits = make({ garrison: NO_GUARDS, turretFire: false })
  orderUnit(waits, 's1', 'forge')
  orderUnit(waits, 's2', 'forge')
  assert.ok(types(run(waits, (x) => x.time > 60)).includes('relief'))
  const taken = make({ garrison: NO_GUARDS, turretFire: false, breach: { x: Math.sign(zoneState(waits, 'barracks').x) * 37, z: -10 } })
  orderUnit(taken, 's1', 'barracks')
  orderUnit(taken, 's2', 'barracks')
  assert.equal(types(run(taken, (x) => x.time > 60)).includes('relief'), false)
  assert.ok(zoneState(taken, 'barracks').taken)
}

// ---- turrets ----
{
  const shots = (forge: boolean): number => {
    const s = empty({ turretFire: true, survivors: [{ id: 's1', soldiers: 6, toughness: 1000, power: 0 }] })
    zoneState(s, 'forge').taken = forge
    orderUnit(s, 's1', 'plaza')
    return types(run(s, (x) => x.time > 40)).filter((t) => t === 'turret-fired').length
  }
  const all = shots(false)
  assert.ok(all > 20)
  assert.ok(shots(true) < all * 0.6, 'the Workshop feeds them')

  const s = empty({ attacker: 'gale' })
  const t = s.turrets[0]
  assert.ok(strike(s, { kind: 'turret', id: t.id }, 100, 'gale') > 100, 'Gale wears down Stone')
  strike(s, { kind: 'turret', id: t.id }, 1e6)
  assert.equal(t.hp, 0)
  assert.equal(strike(s, { kind: 'turret', id: t.id }, 5), 0)
  takeEvents(s, (e) => assert.equal(e.type, 'turret-down'))
  assert.equal(s.events.length, 0)
  // Rules outside may take health directly.
  s.units[0].hp -= 250
  stepInner(s, INNER.tick)
  assert.equal(s.units[0].soldiers, 4)
}

// ---- the clock, a retreat, bad numbers ----
{
  const s = empty()
  orderUnit(s, 's1', 'gate-court')
  orderUnit(s, 's2', 'gate-court')
  run(s)
  assert.equal(s.result?.reason, 'time-up')
  assert.equal(s.result?.winner, 'defender')
  assert.equal(timeLeft(s), 0)
  const r = make()
  retreat(r)
  assert.equal(r.result?.reason, 'retreat')
  assert.equal(r.result?.survivors, 12)
  const n = make()
  stepInner(n, Number.NaN)
  stepInner(n, -1)
  strike(n, { kind: 'unit', id: 's1' }, Number.NaN)
  assert.equal(orderUnit(n, 'guard-plaza', 'core'), false, 'guards take no orders from the attacker')
  assert.equal(n.time, 0)
  assert.equal(troopsInside(n, 'attacker'), 12)
}

// ---- the same fight at any frame rate ----
{
  const end = (dt: number): string => {
    const s = make({ survivors: army(6, 6, 4), reserve: 4 })
    run(s, undefined, [], dt)
    return JSON.stringify([s.result, s.units])
  }
  assert.equal(end(1 / 60), end(1 / 144))
  assert.equal(end(1 / 60), end(0.25))
}

// ---- every base, every breach: all places can be reached, and nobody walks through anything ----
{
  const holes = [{ x: 0, z: 40 }, { x: 25, z: 41 }, { x: -25, z: 40 }, { x: 37, z: 5 }, { x: -38, z: -15 }, { x: 0, z: -40 }]
  for (const faction of FACTION_IDS) {
    for (let seed = 1; seed <= 4; seed++) {
      const base = starterBaseLayout(faction, seed)
      const s = empty({ layout: base })
      const entries = holes.map((breach) => empty({ layout: base, breach }).entry)
      for (const id of INNER_ZONE_IDS) {
        const z = zoneState(s, id)
        assert.ok(isWalkable(base, z.x, z.z), `${faction} ${seed} ${id}`)
        for (const e of entries) {
          assert.ok(Number.isFinite(s.fields[id][cellAt(s.nav, e.x, e.z)]), `${faction} ${seed} ${id} from ${e.x},${e.z}`)
        }
      }
      const hole = holes[(seed + FACTION_IDS.indexOf(faction)) % holes.length]
      const w = make({ layout: base, breach: hole, survivors: army(6, 6, 6), attacker: faction, reserve: 4 })
      run(w, (x) => {
        for (const u of x.units) {
          assert.ok(isOpen(x.nav, u.x, u.z), 'on open ground')
          assert.ok(base.solids.every((k) => distanceToPolygon(k.area, u.x, u.z) > 0), 'not in a building')
        }
        return false
      }, [], 0.25)
      assert.equal(w.result?.winner, 'attacker', `${faction} ${seed} from ${hole.x},${hole.z}: ${w.result?.reason}`)
    }
  }
}

console.log('inner siege: ok')
