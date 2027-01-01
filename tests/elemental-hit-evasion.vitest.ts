import { Object3D, Scene } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { REACTION } from '../src/combat/hit-reactions/config.ts'
import { gettingUpSafely } from '../src/combat/hit-reactions/machine.ts'
import { KIT } from '../src/game/kit.ts'
import { KitRunner, type KitHitOpts } from '../src/game/kit-run.ts'
import { MOVE, isInvulnerable, launchUp, makeMoveState } from '../src/game/move.ts'
import { MoveRunner } from '../src/features/charged-techniques/seam.ts'
import plugin from '../src/features/elemental-hit-evasion/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const getter = () => Object.getOwnPropertyDescriptor(MoveRunner.prototype, 'untouched')!.get
const original = getter(), hit = KitRunner.prototype['hit']
let off: () => void
beforeEach(() => { off = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  off()
  expect(getter()).toBe(original)
  expect(KitRunner.prototype['hit']).toBe(hit)
})

function fighter(id: number, role = 'bot') {
  return { id, role, x: 0, z: 2, yaw: 0, radius: 0.4, faction: 'fire' as const, guard: 0, downT: -1,
    alive: true, hp: 100, maxHp: 100, stunT: 0, mv: makeMoveState() }
}

function field() {
  const caster = { ...fighter(1), faction: 'air' as const, z: 0 }
  const player = fighter(2, 'player'), bot = fighter(3)
  const state = { safe: 0 }
  const moves = Object.assign(Object.create(MoveRunner.prototype), { open: {}, sides: [{ f: { state } }] }) as MoveRunner
  const read = vi.fn(() => moves.untouched)
  const glance = vi.fn()
  // Mirror the host's order. Damage checks protection first, then the
  // host reads the extra effects independently on any surviving target.
  const contact = vi.fn((v: typeof player, _by: typeof caster, damage: number, opts: KitHitOpts) => {
    if (!v.guard && !isInvulnerable(v.mv) && !gettingUpSafely(v.downT) && !(v.role === 'player' && read())) v.hp -= damage
    if (opts.stun) v.stunT = Math.max(v.stunT, opts.stun)
    if (opts.launch) launchUp(v.mv, opts.launch)
  })
  const kit = Object.assign(Object.create(KitRunner.prototype), {
    host: { units: () => [player, bot], foe: () => true, far: () => true, hit: contact, glance },
    scene: new Scene(), hits: 0, made: {}, time: 1, jabs: [],
    f: { air: { spiral() {}, burst() {}, ripple() {}, wave() {} }, audio: { element() {}, elementCues() {} } },
  }) as KitRunner
  const gust = () => kit.control(caster, 'air', 0)
  return { kit, player, bot, caster, state, read, contact, glance, gust }
}

it.each(['roll', 'air dodge', 'charge', 'rise', 'spawn', 'open dodge'])('keeps a protected fighter moving through Updraft during %s', kind => {
  const { player, bot, state, gust, contact, read } = field()
  if (kind === 'roll') player.mv.dodgeT = MOVE.dodgeITo
  if (kind === 'air dodge') Object.assign(player.mv, { dodgeT: 0.05, dodgeAir: true, grounded: false })
  if (kind === 'charge') Object.assign(player.mv, { slideT: 0.08, charging: true })
  if (kind === 'rise') player.downT = REACTION.rise.from
  if (kind === 'spawn') player.guard = 0.5
  if (kind === 'open dodge') state.safe = 0.1
  player.stunT = 0.04
  player.mv.vy = -1
  const before = { ...player.mv }
  expect(gust()).toBe(true)
  expect(player.hp).toBe(100)
  expect(player.stunT).toBe(0.04)
  expect(player.mv).toEqual(before)
  expect(contact).toHaveBeenCalledTimes(2)
  expect(read).toHaveBeenCalledTimes(kind === 'open dodge' ? 1 : 0)
  expect(bot.hp).toBe(100 - KIT.updraft.damage)
  expect(bot.stunT).toBe(KIT.updraft.stun)
  expect(bot.mv.vy).toBe(KIT.updraft.launch)
})

it('preserves the first vulnerable frame and does not change the attack options', () => {
  const { kit, player, caster, state, read } = field()
  const opts = Object.freeze({ launch: 8, stun: 0.6, knock: 1, unblockable: true })
  state.safe = 0.1
  kit['hit'](player, caster, 12, opts)
  expect(player.stunT).toBe(0)
  state.safe = 0
  player.mv.dodgeT = MOVE.dodgeITo + 0.001
  kit['hit'](player, caster, 12, opts)
  expect(read).toHaveBeenCalledTimes(2)
  expect(player.hp).toBe(88)
  expect(player.stunT).toBe(opts.stun)
  expect(player.mv.vy).toBe(opts.launch)
})

it('consumes a dodged jab and still checks the guard once', () => {
  const { kit, player, caster, glance, contact } = field()
  kit['jabs'].push({ c: caster, el: 'fire', x: 0, z: 1.8, dx: 0, dz: 1, lift: 1, went: 1, y: 1, power: 0, obj: new Object3D() })
  player.mv.dodgeT = 0.1
  kit['stepJabs'](1 / 60)
  expect(kit['jabs']).toHaveLength(0)
  expect(glance).toHaveBeenCalledOnce()
  expect(player.stunT).toBe(0)
  player.mv.dodgeT = -1
  kit['stepJabs'](1 / 60)
  expect(contact).toHaveBeenCalledOnce()
})

it('counts a launched wall only once per target even after protection ends', () => {
  const { kit, player, bot, caster, contact } = field()
  const wall = { c: caster, el: 'earth', touched: new Map(), go: { x: 0, z: 2, dx: 0, dz: 1, went: 1 } } as KitRunner['walls'][number]
  bot.mv.dodgeT = 0.1
  kit['stepLaunched'](wall, 1 / 60)
  bot.mv.dodgeT = -1
  kit['stepLaunched'](wall, 1 / 60)
  expect(bot.mv.grounded).toBe(true)
  expect(player.mv.vy).toBe(KIT.launch.launch.earth)
  expect(contact).toHaveBeenCalledTimes(2)
  expect(wall.touched.size).toBe(2)
})

it('keeps the outer hit independent when another contact resolves inside it', () => {
  const { kit, player, caster, state, contact } = field()
  const resolve = contact.getMockImplementation()!
  contact.mockImplementationOnce((v, by, damage, opts) => {
    state.safe = 0.1
    kit['hit'](player, caster, 9, { stun: 1 })
    expect(player.stunT).toBe(0)
    state.safe = 0
    resolve(v, by, damage, opts)
  })
  kit['hit'](player, caster, 14, { stun: 0.5 })
  expect(player.hp).toBe(86)
  expect(player.stunT).toBe(0.5)
})
