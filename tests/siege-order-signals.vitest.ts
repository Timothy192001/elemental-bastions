// The hero's arm signals (src/features/siege-order-signals): which orders are heard, what the real skeletons of the four fighters
// do for each, and that a sprint, a blow and the legs stay as they are. In the built game: its lab/check.cjs.
import { afterEach, describe, expect, it } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { armDepth } from '../src/features/hero-locomotion-polish/clearance.ts'
import { HeroHands } from '../src/features/hero-hand-detail/hands.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import { giveExtra } from '../src/features/clean-hud-orders/rules.ts'
import { OrdersDrawer } from '../src/features/orders-drawer/drawer.ts'
import { TILES, giveDefend, type TileId } from '../src/features/orders-drawer/rules.ts'
import { Orders } from '../src/features/siege-bf-lane-orders/orders.ts'
import { Ears } from '../src/features/siege-order-signals/orders.ts'
import { createOrderSignals } from '../src/features/siege-order-signals/register.ts'
import { SIGNAL, Signal, armFor, armFree, lengthOf, signOf, type SignId } from '../src/features/siege-order-signals/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { COMMAND_IDS } from '../src/bases/siege/commands/index.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'

const dt = 1 / 60
const SIGNS: readonly SignId[] = ['forward', 'point', 'hold', 'rally', 'volley']
const libs = new Map<string, FullLibrary>()
const lib = (name: string): FullLibrary => libs.get(name) ?? libs.set(name, fighter(name)).get(name)!
const cleanup: (() => void)[] = []
afterEach(() => {
  while (cleanup.length) cleanup.pop()!()
})

/** A hero in a siege; `on` false: the same without the feature. */
function rig(name = 'fire', on = true, mode = 'siege') {
  const plugin = createOrderSignals()
  const hero = new TestHero(lib(name), false)
  const ctx = {
    mode, phase: 'play', hook: () => null,
    player: () => ({ x: hero.walk.x, y: 0, z: hero.walk.z, yaw: 0, hp: 100, maxHp: 100 }),
  } as unknown as FeatureContext
  if (on) cleanup.push(plugin.mount!(ctx) as () => void)
  const run = (seconds: number, ahead = 0, sprint = false, each?: () => void, step = dt): void => {
    for (let i = 0; i < Math.round(seconds / step); i++) {
      if (on) plugin.update!(ctx, step)
      hero.frame(ahead, 0, sprint, step)
      each?.()
    }
  }
  /** the order leads `x` to the left and `z` ahead of the hero */
  const ask = (sign: SignId, x = 0, z = 24): void => {
    if (on) plugin.ask({ sign, x: hero.walk.x + x, z: hero.walk.z + z, aimed: sign !== 'hold' && sign !== 'rally' })
  }
  return { hero, plugin, run, ask }
}

describe('which signal', () => {
  it('there is one for every order a squad can be given', () => {
    for (const command of COMMAND_IDS) expect(signOf({ command }), command).not.toBeNull()
    expect(signOf({ command: 'dance' })).toBeNull()
  })
  it('points with the arm on that side, and gives way to all a body can be doing but standing and walking', () => {
    expect(armFor(1)).toBe(0)
    expect(armFor(-1)).toBe(1)
    expect(armFor(0)).toBe(1)
    for (const s of ['idle', 'loco', 'start', 'stop', 'pivot']) expect(armFree(s)).toBe(true)
    for (const s of ['move:fire.jab.l', 'guard', 'guard:loco', 'hit', 'air', 'land', 'evade:dodge.roll', 'knock']) expect(armFree(s)).toBe(false)
  })
  it('waits for the end of a blow, but not for long', () => {
    const s = new Signal()
    s.begin('hold')
    for (let t = 0; t < SIGNAL.patience - 0.1; t += dt) s.step(dt, false, 0)
    expect(s.shown).toBe(0)
    for (let t = 0; t < 0.4; t += dt) s.step(dt, true, 0)
    expect(s.shown).toBeGreaterThan(0.95)
    s.begin('hold')
    for (let t = 0; t < SIGNAL.patience + 0.1; t += dt) s.step(dt, false, 0)
    expect(s.id).toBeNull()
  })
})

describe.each(['fire', 'water', 'earth', 'air'])('on the real body of %s', (name) => {
  it('raises a hand over the head to hold, to rally and before a volley', () => {
    for (const sign of ['hold', 'rally', 'volley'] as const) {
      const r = rig(name)
      r.run(2)
      const low = r.hero.at('hand_r').y
      r.ask(sign)
      r.run(0.45)
      expect(r.hero.at('hand_r').y, sign).toBeGreaterThan(r.hero.at('Head').y + 0.05)
      r.run(2)
      expect(r.plugin.signal.id).toBeNull()
      expect(r.hero.at('hand_r').y, 'back on guard').toBeLessThan(low + 0.12)
    }
  })
  it.each([['left', 24, 'l'], ['ahead', 0, 'r'], ['right', -24, 'r']] as const)('points to the %s', (_, x, arm) => {
    for (const sign of ['point', 'forward'] as const) {
      const r = rig(name)
      r.run(2)
      r.ask(sign, x, 14)
      r.run(0.7)
      const shoulder = r.hero.at(`upperarm_${arm}`)
      const way = r.hero.at(`hand_${arm}`).sub(shoulder)
      const off = Math.atan2(way.x, way.z) - Math.atan2(x, 14)
      expect(Math.abs(off), `${sign}: radians beside it`).toBeLessThan(0.4)
      expect(Math.hypot(way.x, way.z), 'the arm is out').toBeGreaterThan(0.3)
      expect(way.y).toBeGreaterThan(-0.05)
    }
  })
  it('moves no leg, keeps both arms out of the body and never jumps', () => {
    let fastest = 0
    for (const ahead of [0, 0.5]) for (const sign of SIGNS) {
      const [plain, r] = [rig(name, false), rig(name)]
      plain.run(2, ahead)
      r.run(2, ahead)
      r.ask(sign, 12)
      const { graph, rest } = r.hero.drive.body
      const bones = ['hand_l', 'hand_r', 'lowerarm_l', 'lowerarm_r', 'Head']
      let last = bones.map((b) => r.hero.at(b, true))
      for (let i = 0; i < 110; i++) {
        plain.run(dt, ahead)
        r.run(dt, ahead)
        for (const b of ['pelvis', 'foot_l', 'foot_r', 'ball_l', 'ball_r']) expect(r.hero.at(b).distanceTo(plain.hero.at(b)), b).toBeLessThan(1e-4)
        for (const arm of [0, 1] as const) {
          const deeper = armDepth(graph.pose, rest, arm) - Math.max(0, armDepth(plain.hero.drive.body.graph.pose, rest, arm))
          expect(deeper, `${sign}: arm ${arm} in the body, frame ${i}`).toBeLessThan(0.03)
        }
        const now = bones.map((b) => r.hero.at(b, true))
        for (let k = 0; k < now.length; k++) fastest = Math.max(fastest, now[k].distanceTo(last[k]))
        now.forEach((p, k) => expect(p.distanceTo(last[k]), `${sign}: ${bones[k]} in one frame`).toBeLessThan(0.16))
        last = now
      }
    }
    console.log(`siege-order-signals: ${name}, at most ${(fastest * 100).toFixed(1)} cm in a frame`)
  })
  it('leaves a sprint as it is to the last bone', () => {
    const [plain, r] = [rig(name, false), rig(name)]
    plain.run(2, 1, true)
    r.run(2, 1, true)
    for (const sign of SIGNS) {
      r.ask(sign, 12)
      for (let i = 0; i < 40; i++) {
        plain.run(dt, 1, true)
        r.run(dt, 1, true)
        expect(r.hero.turns()).toEqual(plain.hero.turns())
      }
    }
  })
})

it('gives the arm back within a tenth of a second to somebody who blocks or breaks into a sprint', () => {
  const r = rig()
  r.run(2)
  r.ask('hold')
  r.run(0.5)
  expect(r.plugin.signal.shown).toBeGreaterThan(0.95)
  r.hero.state.blocking = true
  r.run(0.1)
  expect(r.plugin.signal.shown).toBeLessThan(0.1)
  r.run(0.2)
  r.hero.state.blocking = false
  r.run(0.3)
  expect(r.plugin.signal.shown, 'it does not come back for the rest').toBe(0)
})

it('shuts the hero\'s own hand to hold, and nobody else\'s', () => {
  const told: boolean[] = []
  const own = HeroHands.prototype.update
  HeroHands.prototype.update = (_dt, s) => void told.push(s.blocking)
  cleanup.push(() => { HeroHands.prototype.update = own })
  const r = rig()
  const { root } = r.hero.drive.body
  const hand = (of: unknown): boolean => {
    HeroHands.prototype.update.call({ root: of } as never, dt, r.hero.state)
    return told.pop()!
  }
  r.run(1)
  expect(hand(root)).toBe(false)
  r.ask('hold')
  r.run(0.5)
  expect(hand(root)).toBe(true)
  expect(hand({})).toBe(false)
  expect(r.hero.state.blocking, 'the block itself is not touched').toBe(false)
  r.run(2)
  r.ask('rally')
  r.run(0.5)
  expect(hand(root)).toBe(false)
})

it.each([24, 30, 60, 120])('takes as long at %i frames a second', (fps) => {
  const r = rig()
  r.run(1)
  for (const sign of SIGNS) {
    r.ask(sign)
    let t = 0
    do {
      r.run(1 / fps, 0, false, undefined, 1 / fps)
      t += 1 / fps
    } while (r.plugin.signal.id && t < 3)
    expect(Math.abs(t - lengthOf(sign)), sign).toBeLessThan(0.06)
  }
})

it('is for sieges only, and gives everything back', () => {
  const was = [MotionDrive.prototype.update, HeroHands.prototype.update, SiegeMatch.prototype.command, OrdersDrawer.prototype.give]
  const [plain, r] = [rig('fire', false), rig('fire', true, 'duel')]
  plain.run(1)
  r.run(1)
  r.ask('hold')
  plain.run(0.5)
  r.run(0.5)
  expect(r.hero.turns()).toEqual(plain.hero.turns())
  cleanup.pop()!()
  expect([MotionDrive.prototype.update, HeroHands.prototype.update, SiegeMatch.prototype.command, OrdersDrawer.prototype.give]).toEqual(was)
})

// ---- the orders ----

function siege(player: 'attacker' | 'defender') {
  const m = new SiegeMatch({
    player, seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  m.hero = { up: true, x: 0, z: player === 'attacker' ? m.ground.field.camp.maxZ + 6 : -40, yaw: 0 }
  m.begin()
  m.step(1 / 30)
  return m
}
type Listener = (e: unknown) => void
function listen(m: SiegeMatch) {
  const on = new Map<string, Listener>()
  const doc = { addEventListener: (n: string, f: Listener) => on.set(n, f), removeEventListener: (n: string) => on.delete(n) }
  const real = { command: SiegeMatch.prototype.command, send: SiegeMatch.prototype.send, setStance: SiegeMatch.prototype.setStance }
  const { give } = OrdersDrawer.prototype
  const ears = new Ears(doc as unknown as Document, () => m)
  cleanup.push(() => {
    ears.dispose()
    expect(on.size).toBe(0)
    expect(SiegeMatch.prototype).toMatchObject(real)
    expect(OrdersDrawer.prototype.give).toBe(give)
  })
  const tile = { dataset: {} as Record<string, string>, getAttribute: () => tile.off, off: 'false' }
  /** a finger on a tile of the siege's page, as a phone tells it */
  const tap = (data: Record<string, string> = {}, then = (): void => {}): void => {
    ears.step(1)
    ears.call = null
    tile.dataset = data
    const e = { type: 'pointerup', target: { closest: () => tile } }
    on.get('pointerup')!(e)
    then()
    on.get('click')!({ ...e, type: 'click' })
    ears.step(1 / 30)
  }
  return { ears, tap, tile }
}

describe('attacking', () => {
  it('signals an order that was taken, and shows the road it leads down', () => {
    const m = siege('attacker')
    const { ears, tap } = listen(m)
    const o = new Orders(m)
    const { lanes } = m.ground.field
    for (const [act, sign] of [['left', 'point'], ['right', 'point'], ['center', 'point'], ['gate', 'forward']] as const) {
      tap({ lane: act }, () => expect(o.give(act, 'a1')).toBeNull())
      expect(ears.call?.sign, act).toBe(sign)
      const x = ears.call!.x
      if (act === 'left') expect(x).toBeGreaterThan(20)
      else if (act === 'right') expect(x).toBeLessThan(-20)
      else expect(Math.abs(x)).toBeLessThan(10)
      expect(ears.call!.z).toBeGreaterThan(m.hero!.z)
      for (let i = 0; i < 400; i++) m.step(1 / 30)
      if (m.result || !m.bands.get('a1')?.q.members.length) break
    }
    expect(lanes.left.line[0].x).toBeGreaterThan(0)
  })
  it('hears neither an order nobody pressed for nor one that was refused', () => {
    const m = siege('attacker')
    const { ears, tap } = listen(m)
    expect(m.command({ command: 'regroup' }).ok).toBe(true)
    expect(ears.call).toBeNull()
    tap({}, () => expect(m.command({ command: 'regroup' }).ok, 'too soon again').toBe(false))
    expect(ears.call).toBeNull()
    tap({}, () => expect(m.command({ command: 'follow-hero' }).ok).toBe(true))
    expect(ears.call?.sign).toBe('rally')
  })
  it('calls back to retreat, and does not hold', () => {
    const m = siege('attacker')
    const { ears, tap } = listen(m)
    tap({ order: 'retreat' }, () => expect(typeof giveExtra(m, 'retreat', (command) => (m.command({ command }).ok ? null : 'no'))).toBe('object'))
    expect(ears.call?.sign).toBe('rally')
    const n = siege('attacker')
    const own = listen(n)
    own.tap({ maneuver: 'hold' }, () => expect(new Orders(n).give('hold')).toBeNull())
    expect(own.ears.call?.sign).toBe('hold')
  })
  it('signals a volley once the arrows are off', () => {
    const m = siege('attacker')
    const { ears, tap, tile } = listen(m)
    tap({ tactic: 'volley' })
    expect(ears.call, 'nobody shot').toBeNull()
    tap({ tactic: 'volley' }, () => { tile.off = 'true' })
    expect(ears.call?.sign).toBe('volley')
    tap({ tactic: 'volley' })
    expect(ears.call, 'pressed while it counts down').toBeNull()
  })
})

it.each([['rally', 'rally'], ['hold', 'hold'], ['flank', 'point'], ['guns', 'point'], ['charge', 'forward']] as const)(
  'holding the wall, %s has its signal, also when everybody is there already', (id, sign) => {
    const m = siege('defender')
    const { ears, tap } = listen(m)
    const drawer = Object.assign(Object.create(OrdersDrawer.prototype) as OrdersDrawer, {
      open: true, toggle(this: { open: boolean }, on: boolean) { this.open = on }, say() {},
      root: { classList: { contains: (c: string) => c === 'ebod-siege' } },
      port: { give: (t: TileId) => giveDefend(m, t), tiles: TILES.defend },
    })
    // (the gate itself is not ready to turn at once)
    for (let i = 0; i < 900; i++) m.step(1 / 30)
    tap({ id }, () => drawer.give(id))
    expect(drawer.isOpen, 'refused').toBe(false)
    expect(ears.call?.sign).toBe(sign)
    if (ears.call!.aimed) expect(ears.call!.z, 'out of the gate').toBeLessThan(m.hero!.z)
  })

/** bytes a tick, the middle one of nine stretches of two seconds, once the code is warm */
function garbage(r: ReturnType<typeof rig>, busy: boolean): number {
  const gc = (globalThis as { gc?: () => void }).gc
  const go = (s: number): void => r.run(s, 0, false, () => {
    if (busy && !r.plugin.signal.id) r.ask('rally', 12)
  })
  go(60)
  const samples: number[] = []
  for (let n = 0; n < 9; n++) {
    gc?.()
    const from = process.memoryUsage().heapUsed
    go(2)
    const used = (process.memoryUsage().heapUsed - from) / 120
    if (used > 0) samples.push(used)
  }
  return samples.sort((p, q) => p - q)[samples.length >> 1]
}
it('stays under 6,000 bytes a tick with one signal after another', () => {
  const plain = garbage(rig('fire', false), false)
  const busy = garbage(rig(), true)
  console.log(`siege-order-signals: ${busy.toFixed(0)} bytes a tick, ${plain.toFixed(0)} without it`)
  expect(busy).toBeLessThan(6000)
})
