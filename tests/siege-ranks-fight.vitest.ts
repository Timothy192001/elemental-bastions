import { runInNewContext } from 'node:vm'
import { setFlagsFromString } from 'node:v8'
import { Matrix4, Quaternion, Euler, Vector3 } from 'three'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Army, type Shape } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { Outwatch, extend } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { FieldArmy } from '../src/features/siege-field-army/siege.ts'
import plugin, { drawIn, sight } from '../src/features/siege-ranks-fight/register.ts'
import { LINE } from '../src/features/siege-ranks-fight/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

const advance = Army.prototype['advance']
const place = Army.prototype['place']
let stop: (() => void) | null = null
const on = (): void => { stop = plugin.mount!({} as FeatureContext) as () => void }
beforeEach(on)
afterEach(() => {
  stop?.()
  stop = null
  expect(Army.prototype['advance']).toBe(advance)
  expect(Army.prototype['place']).toBe(place)
})

function siege(tier: 'low' | 'medium' | 'high' = 'low', shape: Shape = 'line') {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  m.hero = { up: true, x: 0, z: m.ground.field.camp.maxZ, yaw: 0 }
  extend(m)
  const army = new Army(m, tier)
  army.shape = shape
  const watch = new Outwatch(m)
  const field = new FieldArmy(m)
  m.begin()
  const tick = (): void => {
    m.step(1 / 20)
    army.step(1 / 20)
    watch.step(1 / 20)
    field.step(1 / 20)
    m.events.length = 0
  }
  const lead = (): number => Math.max(...[...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length).map((b) => b.proxy.z))
  /** Of the ranks, how many stand behind foes that the squads have still before them. */
  const past = (): number => {
    const foes = m.figures().filter((f) => f.alive && f.side === 'defender' && f.lift < 1 && f.z < FACE - 4 && f.z > lead() - LINE.past)
    return army.figures.filter((f) => f.alive && foes.some((e) => e.z < f.z - 2 && Math.abs(e.x - f.x) < 9)).length
  }
  return { m, army, tick, lead, past, fronts: army['fronts'] as Float64Array }
}

it.each([['charge', 'line'], ['left', 'wedge'], ['gate', 'phalanx']] as const)('ranks told to %s in a %s fight their way up with the squads', (order, shape) => {
  const { m, army, tick, lead, past, fronts } = siege('medium', shape)
  expect(army.give(order)).toBeNull()
  let worst = 0
  let sum = 0
  let n = 0
  for (let i = 0; i < 40 * 20 && m.stage === 'outer'; i++) {
    tick()
    if (i % 10) continue
    n++
    const share = past() / army.size
    sum += share
    worst = Math.max(worst, share)
    // (from the start line on nobody runs ahead of the battle)
    for (const z of fronts) if (z > army['start'] + 1) expect(z).toBeLessThan(Math.max(lead(), m.hero!.z) + LINE.level + 4)
  }
  expect(sum / n).toBeLessThan(0.05)
  expect(worst).toBeLessThan(0.35)
  // and they do come along
  expect(Math.max(...fronts)).toBeGreaterThan(army['start'] + 15)
})

it('is what holds them: without it they run through the garrison to the wall', () => {
  stop!()
  stop = null
  const { m, army, tick, lead, past, fronts } = siege()
  expect(army.give('charge')).toBeNull()
  for (let i = 0; i < 20 * 20; i++) tick()
  expect(fronts[0]).toBeGreaterThan(FACE - 4)
  expect(lead()).toBeLessThan(FACE - 30)
  expect(past()).toBeGreaterThan(army.size / 3)
  expect(m.stage).toBe('outer')
})

it('leaves the siege itself alone, step for step', () => {
  const play = (): number[] => {
    const { m, army, tick } = siege()
    army.give('charge')
    const out: number[] = []
    for (let i = 0; i < 70 * 20 && !m.result; i++) {
      tick()
      if (i % 40 === 0) for (const b of m.bands.values()) out.push(b.q.members.length, b.proxy.x, b.proxy.z, b.proxy.hp)
    }
    return out
  }
  const mine = play()
  stop!()
  stop = null
  expect(mine).toEqual(play())
})

it('never sends anybody back, and lets Hold hold', () => {
  const { army, tick, fronts } = siege()
  army.give('charge')
  for (let i = 0; i < 15 * 20; i++) {
    const was = [...fronts]
    tick()
    fronts.forEach((z, k) => expect(z).toBeGreaterThanOrEqual(was[k]))
  }
  army.give('hold')
  tick()
  const at = [...fronts]
  for (let i = 0; i < 60; i++) tick()
  expect([...fronts]).toEqual(at)
})

it('men in their places stand still beside the squads', () => {
  const { army, tick, m } = siege()
  army.give('hold')
  for (let i = 0; i < 20 * 20; i++) tick()
  // a soldier of a squad is put into the first row, and stays
  const f = army.figures[0]
  const s = [...m.bands.values()].find((b) => b.q.side === 'attack')!.q.members[0]
  const stand = (): void => { s.x = f0.x + 0.3; s.z = f0.z }
  const f0 = { x: f.x, z: f.z }
  for (let i = 0; i < 40; i++) { stand(); army.step(1 / 20) }
  expect(Math.hypot(f.x - s.x, f.z - s.z)).toBeGreaterThan(0.6)
  const was = { x: f.x, z: f.z }
  for (let i = 0; i < 40; i++) {
    stand()
    army.step(1 / 20)
    expect(Math.hypot(f.x - was.x, f.z - was.z)).toBeLessThan(0.02)
    expect(f.pace).toBe(0)
  }
})

it('keeps the hero\'s own road clear behind them, and waits for nobody in the camp', () => {
  const { m, army, tick, lead, fronts } = siege()
  army.give('charge')
  // the hero goes with the foremost squad: the column of that road stays behind the camera once they are past it
  for (let i = 0; i < 35 * 20; i++) {
    m.hero!.z = Math.max(m.hero!.z, lead() - 3)
    const was = fronts[0]
    tick()
    if (fronts[0] > was) expect(fronts[0]).toBeLessThanOrEqual(m.hero!.z - LINE.view + 1)
  }
  expect(fronts[0]).toBeGreaterThan(army['start'] + 15)
  // and with the hero back in the camp it goes on with the squads
  m.hero!.z = m.ground.field.camp.maxZ - 10
  for (let i = 0; i < 6 * 20 && m.stage === 'outer'; i++) tick()
  expect(fronts[0]).toBeGreaterThan(m.hero!.z + LINE.away)
})

it('draws in what is carried before the camera, and only that', () => {
  const at = new Float32Array(3 * 16)
  const lay = (): void => [[0, -2.2], [3.5, 0], [0, 4]].forEach(([x, z], i) =>
    new Matrix4().compose(new Vector3(x, 1, z), new Quaternion().setFromEuler(new Euler(0.6, 0.4, 0)), new Vector3(1, 1, 1)).toArray(at, i * 16))
  const size = (i: number): number => Math.hypot(...at.slice(i * 16, i * 16 + 3))
  lay()
  // the camera 6.4 m behind the hero
  sight.look(0, 3.2, -6.4, 0, 1.3, 0)
  expect(drawIn(at, 3)).toBe(true)
  expect(size(0)).toBeLessThan(0.01)
  expect(size(1)).toBeCloseTo(1, 5)
  expect(size(2)).toBeCloseTo(1, 5)
  const once = [...at]
  drawIn(at, 3)
  at.forEach((v, i) => expect(v).toBeCloseTo(once[i], 5))
})

it('goes for the wall once the squads are there, and through it with them', () => {
  const { m, army, tick, lead, fronts } = siege()
  army.give('charge')
  for (let i = 0; i < 120 * 20 && m.stage === 'outer' && lead() < FACE - LINE.storm + 2; i++) tick()
  for (let i = 0; i < 8 * 20 && m.stage === 'outer'; i++) tick()
  expect(Math.max(...fronts)).toBeGreaterThan(FACE - 6)
})

it('steps without leaving garbage behind', () => {
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc') as () => void
  const cost = (): number => {
    const { army, tick } = siege('high')
    army.give('charge')
    for (let i = 0; i < 12 * 20; i++) tick()
    for (let i = 0; i < 2000; i++) army.step(1e-4)
    gc()
    const from = process.memoryUsage().heapUsed
    for (let i = 0; i < 2000; i++) army.step(1e-4)
    return (process.memoryUsage().heapUsed - from) / 2000
  }
  const mine = cost()
  stop!()
  stop = null
  const bare = cost()
  console.log(`bytes a step: ${mine.toFixed(0)}, without the feature ${bare.toFixed(0)}`)
  expect(mine - bare).toBeLessThan(600)
})
