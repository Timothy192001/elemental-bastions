import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { REACTION } from '../src/combat/hit-reactions/config.ts'
import { gettingUpSafely } from '../src/combat/hit-reactions/machine.ts'
import { MoveRunner } from '../src/features/charged-techniques/seam.ts'
import plugin from '../src/features/technique-evasion/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { MOVE, isInvulnerable, launchUp, makeMoveState } from '../src/game/move.ts'
import { TECH } from '../src/game/techniques.ts'
import { TechniqueRunner } from '../src/game/techniques-run.ts'
import { heightAt } from '../src/game/terrain.ts'

let off: () => void
beforeEach(() => {
  vi.spyOn(MoveRunner.prototype, 'beginOpen').mockImplementation(() => {})
  vi.spyOn(MoveRunner.prototype, 'untouched', 'get')
  off = plugin.mount!({} as FeatureContext) as () => void
})
afterEach(() => {
  off()
  vi.restoreAllMocks()
})

function fighter(id: number) {
  return { id, x: 0, z: 0, yaw: 0, radius: 0.4, faction: 'fire' as const,
    alive: true, hp: 100, guard: 0, downT: -1, mv: makeMoveState() }
}

function field() {
  const player = fighter(1), bot = fighter(2), caster = { ...fighter(3), faction: 'earth' as const }
  const state = { safe: 0 }
  const moves = Object.assign(Object.create(MoveRunner.prototype), {
    open: {}, sides: [{ actor: player, f: { state } }],
  })
  moves.beginOpen({ player }, {})
  // The damage path checks immunity. The launch callback receives no hit result.
  const hit = vi.fn((v: typeof player, _by: typeof caster, damage: number) => {
    if (v.guard > 0 || isInvulnerable(v.mv) || gettingUpSafely(v.downT)) return
    if (v === player && moves.untouched) return
    v.hp -= damage
  })
  const launch = vi.fn((v: typeof player, speed: number) => launchUp(v.mv, speed))
  const host = { units: () => [player, bot], foe: () => true, hit, launch,
    hitStructures: () => false, far: () => true, shake() {} }
  const runner = Object.assign(Object.create(TechniqueRunner.prototype), {
    host, hits: 0, time: 0, after: { clear() {}, update() {} },
    vis: { clear() {}, update() {}, setSlabs() {}, setDaggers() {}, give() {}, take: () => null },
    f: { audio: { elementCues() {} }, water: { wetAt() {}, splash() {} }, air: { ripple() {}, wave() {}, burst() {} } },
  }) as TechniqueRunner
  runner.clear()
  const wave = () => runner['quakes'].push({ c: caster, x: 0, z: -0.1, dx: 0, dz: 1, went: 0, laid: 0, hit: new Set() })
  return { runner, host, player, bot, caster, hit, launch, wave, state }
}

it.each(['roll', 'air dodge', 'slide', 'rise', 'spawn', 'move'])('consumes Earth Wave once during %s', kind => {
  const { runner, player, bot, hit, wave, state } = field()
  if (kind === 'roll') player.mv.dodgeT = MOVE.dodgeITo
  if (kind === 'air dodge') Object.assign(player.mv, { dodgeT: 0.05, dodgeAir: true, grounded: false })
  if (kind === 'slide') player.mv.slideT = 0.08
  if (kind === 'rise') player.downT = REACTION.rise.from
  if (kind === 'spawn') player.guard = 0.5
  if (kind === 'move') state.safe = 0.1
  player.mv.vy = -1
  const before = { ...player.mv }
  wave()
  runner.update(1 / 60)
  expect(player.mv).toEqual(before)
  expect(player.hp).toBe(100)
  expect(bot.hp).toBe(100 - TECH.quake.damage)
  expect(bot.mv.vy).toBe(TECH.quake.launch)
  state.safe = player.guard = 0
  player.downT = -1
  player.mv = makeMoveState()
  runner.update(1 / 60)
  expect(hit).toHaveBeenCalledTimes(2)
  expect(player.mv.grounded).toBe(true)
})

it('checks the standing Geyser again without triggering extra counter checks', () => {
  const { runner, player, bot, caster, state, hit } = field()
  state.safe = 0.3
  runner['geysers'].push({ obj: null, c: caster, x: 0, z: 0, t: TECH.geyser.warn, burst: false })
  runner.update(1 / 60)
  expect(bot.mv.vy).toBe(TECH.geyser.launch)
  expect(player.mv.grounded).toBe(true)
  runner.update(TECH.geyser.rise)
  expect(player.mv.grounded).toBe(true)
  state.safe = 0
  runner.update(1 / 60)
  expect(player.mv.vy).toBe(TECH.geyser.launch / 2)
  expect(player.hp).toBe(100)
  expect(hit).toHaveBeenCalledTimes(2)
  expect(Object.getOwnPropertyDescriptor(MoveRunner.prototype, 'untouched')!.get).toHaveBeenCalledOnce()
})

it('lets a fresh Air Cannon hit past the dodge window while a bot rolls through the same blast', () => {
  const { runner, player, bot, caster } = field()
  player.mv.dodgeT = MOVE.dodgeITo + 0.001
  bot.mv.dodgeT = MOVE.dodgeITo
  runner['cannons'].push({ obj: null, c: caster, x: 0, y: heightAt(0, 0) + 1, z: -0.2, dx: 0, dz: 1, went: 0 })
  runner.update(1 / 60)
  expect(runner.info().cannons).toBe(0)
  expect(player.mv.vy).toBe(TECH.cannon.launch)
  expect(player.hp).toBe(100 - TECH.cannon.damage)
  expect(bot.mv.grounded).toBe(true)
  expect(bot.hp).toBe(100)
})

it('wraps each host only once across rematches and restores its launch on removal', () => {
  const { runner, host, launch } = field()
  const wrapped = host.launch
  runner.clear()
  expect(host.launch).toBe(wrapped)
  off()
  expect(host.launch).toBe(launch)
})
