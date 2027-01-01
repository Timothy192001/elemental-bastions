import { Group } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { KIT, jabRadius } from '../src/game/kit.ts'
import { KitRunner } from '../src/game/kit-run.ts'
import * as settings from '../src/game/settings.ts'
import { sweptHit } from '../src/game/techniques.ts'
import arena from '../src/features/arena-team-modes/register.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import plugin from '../src/features/team-shot-brace/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

let off: () => void
const step = FaceClock.prototype.step
afterEach(() => {
  off()
  expect(FaceClock.prototype.step).toBe(step)
  vi.restoreAllMocks()
})

function match(quiet = false) {
  const ctx = { mode: 'duel', phase: 'play', paused: false }
  const fight = vi.spyOn(arena, 'fight', 'get').mockReturnValue({ result: null } as NonNullable<typeof arena.fight>)
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: quiet })
  vi.spyOn(KitRunner.prototype, 'clear').mockImplementation(() => {})
  vi.spyOn(HeroFace, 'find').mockImplementation(root => ({ root, clock: new FaceClock(41) }) as HeroFace)
  off = plugin.mount!(ctx as FeatureContext) as () => void
  function fighter(faction: string, x: number, z: number) {
    const root = new Group()
    return { faction, x, z, alive: true, radius: 0.4, drawYaw: 0, hipYaw: 0, mv: { y: 0, vx: 0, vz: 0 },
      figure: { anim: { root } }, clock: HeroFace.find(root)!.clock }
  }
  const me = fighter('fire', 0, 0), ally = fighter('earth', 4, 1.5)
  const foe = fighter('water', 0, 12), other = fighter('air', 0, 2)
  const roster = [me, ally, foe, other]
  const side = (f: string) => f === 'fire' || f === 'earth'
  const host = { units: () => roster, foe: (a: string, b: string) => side(a) !== side(b) }
  const shot = { el: 'water' as keyof typeof KIT.jab, c: foe, power: 0, x: 0, z: 3, dx: 0, dz: -1, went: 2, lift: 1.3 }
  const jabs = [shot]
  KitRunner.prototype.clear.call({ host, jabs } as unknown as KitRunner)
  const s = makeCaptainState()
  const tick = (who = me, dt = 1 / 60) => who.clock.step(dt, s)
  return { me, ally, other, roster, shot, jabs, s, tick, ctx, fight }
}

it.each([24, 30, 60, 120])('holds a due blink until the charged shot clears at %i Hz', hz => {
  const { me, shot, tick, jabs } = match()
  shot.power = 1
  const speed = KIT.jab.water.speed * 0.75
  shot.z = jabRadius('water', 1) + me.radius + speed * 0.15
  me.clock['nextBlink'] = 0
  for (let i = 0; i / hz < 0.15; i++) {
    tick(me, 1 / hz)
    shot.z -= speed / hz
  }
  expect(me.clock.blinks).toBe(0)
  expect(me.clock.weights.press).toBeGreaterThan(0.65)
  expect(me.clock.weights.lid).toBeGreaterThan(0.2)
  expect(me.clock.weights.inner).toBeLessThan(0)
  jabs.length = 0
  tick()
  expect(me.clock.blinks).toBe(1)
  for (let i = 0; i < hz; i++) tick(me, 1 / hz)
  expect(me.clock.weights.press).toBe(0)
})

it('only braces the first receiver, including when a teammate steps into the path', () => {
  const { me, ally, shot, tick, roster } = match()
  shot.z = 4.5
  ally.x = 1.1
  ally.mv.vx = -7
  expect(tick().press).toBe(0)
  expect(tick(ally).press).toBeGreaterThan(0)
  ally.mv.vx = 0
  ally.x = 0
  ally.mv.y = 3
  expect(tick().press).toBeGreaterThan(0)
  roster[0] = { ...me, x: 4 }
  expect(tick().press).toBe(0)
})

it('matches the swept path over 160 ms for moving and stationary targets', () => {
  const { me, shot, tick } = match()
  for (const el of ['air', 'water', 'fire', 'earth'] as const) {
    shot.el = el
    for (const power of [0, 0.5, 1]) {
      shot.power = power
      const travel = KIT.jab[el].speed * (1 - 0.25 * power) * 0.16
      for (const x of [-1.7, -0.75, 0, 0.85, 1.6]) for (const vx of [-7, 0, 7]) {
        shot.x = x
        me.mv.vx = vx
        const hit = sweptHit(x, shot.z, x - vx * 0.16, shot.z - travel, 0, 0, me.radius + jabRadius(el, power))
        me.clock['nextBlink'] = 0
        const before = me.clock.blinks
        tick()
        expect(me.clock.blinks === before, [el, power, x, vx].join(' ')).toBe(hit)
        me.clock['blinkT'] = -1
      }
    }
  }
})

it('ignores allies, high, spent and unseen shots, then follows the gaze', () => {
  const { shot, ally, other, tick, s } = match()
  shot.c = ally
  expect(tick().press).toBe(0)
  shot.c = other
  shot.lift = 4
  expect(tick().press).toBe(0)
  shot.lift = 1.3
  shot.went = KIT.jab.water.range - 1
  expect(tick().press).toBe(0)
  shot.went = 1
  shot.dz = 1
  expect(tick().press).toBe(0)
  shot.dz = -1
  s.twist = -1
  s.lookYaw = -0.8
  expect(tick().press).toBe(0)
  s.lookYaw = 0.8
  expect(tick().press).toBeGreaterThan(0)
})

it('keeps simultaneous shots bounded, preserves hit-stop and yields to a real hit', () => {
  const { me, tick, s, jabs, shot } = match()
  shot.z = 1.4
  jabs.push({ ...shot }, { ...shot })
  for (let i = 0; i < 12; i++) tick()
  expect(tick().press).toBeCloseTo(0.8, 3)
  expect(tick(me, 0).press).toBeCloseTo(0.8, 3)
  s.hits++
  expect(tick().press).toBe(0)
  expect(me.clock.mood).toBe('flinch')
  expect(me.clock.blinks).toBe(1)
})

it.each([true, false])('leaves reduced motion, paused play and solo duels alone (quiet %s)', quiet => {
  const { ctx, tick, fight } = match(quiet)
  if (quiet) expect(tick().press).toBe(0)
  ctx.paused = true
  expect(tick().press).toBe(0)
  ctx.paused = false
  fight.mockReturnValue(null)
  expect(tick().press).toBe(0)
})
