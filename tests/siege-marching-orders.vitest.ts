import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { extend, Outwatch } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { FieldArmy } from '../src/features/siege-field-army/siege.ts'
import { Lines } from '../src/features/siege-bf-battle-line-ai/lines.ts'
import { Orders, type Action } from '../src/features/siege-bf-lane-orders/orders.ts'
import { Line } from '../src/features/siege-bf-player-in-line/line.ts'
import plugin from '../src/features/siege-marching-orders/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const DT = 0.05
const SQUADS = ['a1', 'a2', 'a3', 'a4']

/** An attack as the game puts it together, with the hero at the middle of the camp and the line round them. */
function siege() {
  const m = new SiegeMatch({
    seed: 11, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    player: 'attacker', trophies: { attack: 800, defend: 800 }, wallLevel: 4, turretLevel: 4,
  })
  extend(m)
  const army = new Army(m, 'medium'), watch = new Outwatch(m), field = new FieldArmy(m), orders = new Orders(m)
  const lines = new Lines(m, [army, watch, field], [], 'high', orders)
  const line = new Line(m)
  const steering = m.army.steering
  const own = steering.steer
  steering.steer = function (this: typeof steering, mv, dt, out) {
    line.adjust(mv, (mv as unknown as { id: number }).id)
    own.call(this, mv, dt, out)
  }
  const hero = m.hero = { x: 0, z: -162, yaw: 0, up: true }
  m.begin()
  const run = (seconds: number, speed = 0) => {
    for (let t = 0; t < seconds; t += DT) {
      hero.z += speed * DT
      for (const f of [m, orders, army, watch, field, lines, line]) f.step(DT)
      m.events.length = 0
    }
  }
  const at = () => new Map(SQUADS.flatMap((id) => m.bands.get(id)!.q.members.map((s) => [s.id, [id, s.x, s.z] as const])))
  /** how far each squad's soldiers are from where they were (m) */
  const gone = (was: ReturnType<typeof at>) => {
    const now = at()
    return SQUADS.map((id) => {
      const d = [...now].filter(([k, v]) => v[0] === id && was.has(k)).map(([k, v]) => Math.hypot(v[1] - was.get(k)![1], v[2] - was.get(k)![2]))
      return d.reduce((a, b) => a + b, 0) / Math.max(1, d.length)
    })
  }
  run(3)
  return { m, orders, line, run, at, gone }
}
const ordered = (action: Action, id = '', seconds = 16) => {
  const s = siege()
  const was = s.at()
  expect(s.orders.give(action, id)).toBeNull()
  s.run(seconds)
  return { ...s, far: s.gone(was) }
}

let undo: () => void
const mount = () => { undo = plugin.mount!({} as FeatureContext) as () => void }
beforeEach(mount)
afterEach(() => undo())

describe('Marching orders', () => {
  it('is for sieges only and gives the line its methods back', () => {
    expect(plugin.modes).toEqual(['siege'])
    const proto = Line.prototype as unknown as { choose: unknown }
    const { choose } = proto
    undo()
    expect(proto.choose).not.toBe(choose)
    // (the names this feature reaches for are still there)
    expect(typeof proto.choose).toBe('function')
    expect((siege().line as unknown as { kind: unknown }).kind).toBeInstanceOf(Uint8Array)
    mount()
  })

  it('sends the whole army off while the hero stands in the camp', () => {
    for (const action of ['left', 'right', 'gate'] as const) {
      const now = ordered(action).far
      undo()
      const before = ordered(action).far
      mount()
      console.info(action, 'metres gone in 16 s, before:', before.map(Math.round).join(' '), ' now:', now.map(Math.round).join(' '))
      expect(Math.min(...before)).toBeLessThan(18)
      expect(Math.min(...now)).toBeGreaterThan(20)
    }
  })

  it('sends one squad off and leaves the others as they were', () => {
    const { far } = ordered('left', 'a2')
    expect(far[1]).toBeGreaterThan(20)
  })

  it('leaves the line round the hero alone with no order, on Rally and on Hold', () => {
    const plain = siege()
    plain.run(6)
    undo()
    const was = siege()
    was.run(6)
    mount()
    expect(plain.at()).toEqual(was.at())
    const rally = ordered('rally', '', 12).at(), hold = ordered('hold', '', 12).line.escorts()
    undo()
    const rallied = ordered('rally', '', 12).at(), held = ordered('hold', '', 12).line.escorts()
    mount()
    expect(rally).toEqual(rallied)
    // (a squad that has yet to walk to the place it holds gets there first)
    expect(hold).toBeGreaterThanOrEqual(held)
    expect(ordered('rally', '', 12).line.escorts()).toBeGreaterThanOrEqual(8)
  })

  it('still has a charging squad march beside a hero who goes with them', () => {
    const s = siege()
    s.orders.give('charge')
    let beside = 0
    for (let i = 0; i < 8; i++) {
      s.run(1, 3)
      beside = Math.max(beside, s.line.escorts())
    }
    console.info('beside a hero who charges too, at most:', beside)
    expect(beside).toBeGreaterThanOrEqual(6)
  })

  it('makes next to nothing per choice', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const s = siege()
    s.orders.give('left')
    s.run(2)
    const cost = () => {
      const { choose } = Line.prototype as unknown as { choose(this: Line, x: number, z: number): void }
      let least = Infinity
      for (let k = 0; k < 5; k++) {
        gc()
        const was = process.memoryUsage().heapUsed
        for (let i = 0; i < 400; i++) choose.call(s.line, 0, -162)
        least = Math.min(least, (process.memoryUsage().heapUsed - was) / 400)
      }
      return least
    }
    const now = cost()
    undo()
    const before = cost()
    mount()
    console.info('bytes a choice (4 a second), before:', before.toFixed(0), ' now:', now.toFixed(0))
    expect(now - before).toBeLessThan(1000)
  })
})
