import { Object3D } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import plugin from '../src/features/charge-evasion/register.ts'
import { MoveRunner } from '../src/features/charged-techniques/seam.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { CHARGE } from '../src/game/element-charge.ts'
import { ChargeRunner } from '../src/game/element-charge-run.ts'
import type { ElementId } from '../src/game/elements.ts'
import { MOVE, launchUp, makeMoveState } from '../src/game/move.ts'

const original = ChargeRunner.prototype['strike']
let off: () => void
beforeEach(() => {
  vi.spyOn(MoveRunner.prototype, 'beginOpen').mockImplementation(() => {})
  vi.spyOn(MoveRunner.prototype, 'untouched', 'get')
  off = plugin.mount!({} as FeatureContext) as () => void
})
afterEach(() => {
  off()
  vi.restoreAllMocks()
  expect(ChargeRunner.prototype['strike']).toBe(original)
})

function fighter(id: number) {
  return { id, faction: 'fire' as ElementId, x: 0, z: 0, yaw: 0, radius: 0.4, alive: true,
    guard: 0, downT: -1, hp: 100, maxHp: 100, stunT: 0, mv: makeMoveState() }
}

function field(el: ElementId = 'earth') {
  const player = fighter(1), bot = fighter(2), charger = fighter(3)
  const state = { id: 'dodge', frame: 3, safe: 0, plan: { marks: [['immune', 3], ['vulnerable', 23]] } }
  const moves = Object.assign(Object.create(MoveRunner.prototype), { open: {}, sides: [{ f: { state } }] })
  moves.beginOpen({ player }, {})
  const push = vi.fn(), disarm = vi.fn()
  // The host rejects damage during a protected move, then applies stun
  // and launch separately. The charge itself owns shove and disarm.
  const hit = vi.fn((u: typeof player, _by: typeof charger, damage: number, opts: { stun: number; launch: number }) => {
    if (u !== player || !moves.untouched) u.hp -= damage
    u.stunT = opts.stun
    if (opts.launch) launchUp(u.mv, opts.launch)
  })
  const runner = Object.assign(Object.create(ChargeRunner.prototype), {
    host: { units: () => [player, bot], foe: () => true, far: () => true, hit, push },
    disarm, runs: [], clock: 0, made: { charges: 0, hits: 0, bots: 0 },
    used: [], shells: [], dummy: new Object3D(), boulders: { setMatrixAt() {}, instanceMatrix: {} },
  }) as ChargeRunner
  const step = () => runner.update(1 / 60, () => true)
  const cross = () => {
    runner.clear()
    charger.z = -2
    runner.start(charger, el, 0, 1, true)
    charger.z = 0.1
    step()
  }
  return { player, bot, moves, state, runner, step, cross, hit, push, disarm }
}

it.each(['earth', 'fire', 'water', 'air'] as const)('slips the %s charge once without shielding the next fighter', el => {
  const { player, bot, state, runner, step, cross, hit, push, disarm } = field(el)
  player.mv.vy = -1
  player.stunT = 0.04
  const before = { ...player.mv }
  cross()
  expect(player.hp).toBe(100)
  expect(player.stunT).toBe(0.04)
  expect(player.mv).toEqual(before)
  expect(bot.hp).toBe(100 - CHARGE.hit[el].damage)
  expect(bot.stunT).toBe(CHARGE.hit[el].stun)
  expect(disarm).toHaveBeenCalledWith(bot)
  expect(push.mock.calls[0][0]).toBe(bot)
  state.frame = 23
  step()
  expect(runner.made.hits).toBe(1)
  for (const action of [hit, push, disarm]) expect(action).toHaveBeenCalledOnce()
  // The timed counter listens to the live getter at contact.
  expect(Object.getOwnPropertyDescriptor(MoveRunner.prototype, 'untouched')!.get).toHaveBeenCalledOnce()
  cross()
  expect(player.hp).toBe(100 - CHARGE.hit[el].damage)
  expect(player.stunT).toBe(CHARGE.hit[el].stun)
  expect(disarm).toHaveBeenCalledWith(player)
})

it.each([2.99, 3, 22.99, 23])('uses the move markers at frame %s', frame => {
  const { player, state, cross, disarm } = field()
  state.frame = frame
  cross()
  expect(disarm.mock.calls.some(([unit]) => unit === player)).toBe(frame < 3 || frame >= 23)
})

it('respects brief protection after escape and the regular roll window independently', () => {
  const { player, bot, state, cross, runner } = field()
  state.frame = 24
  state.safe = 0.1
  bot.mv.dodgeT = MOVE.dodgeITo
  cross()
  expect(runner.made.hits).toBe(0)
  state.safe = 0
  player.guard = 0.2
  bot.mv.dodgeT = -1
  cross()
  expect(runner.made.hits).toBe(1)
  expect(player.hp).toBe(100)
})

it('leaves the timed counter alone for a normal roll and stops using a closed move set', () => {
  const { player, moves, cross, disarm } = field()
  player.mv.dodgeT = MOVE.dodgeITo
  cross()
  expect(disarm).not.toHaveBeenCalledWith(player)
  expect(Object.getOwnPropertyDescriptor(MoveRunner.prototype, 'untouched')!.get).not.toHaveBeenCalled()
  moves.open = null
  moves.sides = []
  player.mv.dodgeT = -1
  cross()
  expect(disarm).toHaveBeenCalledWith(player)
})

it('uses the current player object on rematch and releases protection on teardown', () => {
  const { player, moves, cross, disarm } = field()
  moves.beginOpen({ player: fighter(player.id) }, {})
  cross()
  expect(disarm).toHaveBeenCalledWith(player)
  moves.beginOpen({ player }, {})
  disarm.mockClear()
  cross()
  expect(disarm).not.toHaveBeenCalledWith(player)
  off()
  cross()
  expect(disarm).toHaveBeenCalledWith(player)
})
