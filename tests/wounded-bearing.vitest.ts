import { afterEach, describe, expect, it } from 'vitest'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import { armDepth } from '../src/features/hero-locomotion-polish/clearance.ts'
import { createWoundedBearing } from '../src/features/wounded-bearing/register.ts'
import { Bearing, atRest, woundOf } from '../src/features/wounded-bearing/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'

const dt = 1 / 60
const libs = new Map<string, FullLibrary>()
const lib = (name: string): FullLibrary => libs.get(name) ?? libs.set(name, fighter(name)).get(name)!
const cleanup: (() => void)[] = []
afterEach(() => {
  while (cleanup.length) cleanup.pop()!()
})

/** A fighter of `hp` out of 100 whose health the feature reads as in a match; `on` false: the same without the feature. */
function rig(name = 'fire', hp = 13, on = true, mode = 'duel') {
  const plugin = createWoundedBearing()
  const hero = new TestHero(lib(name), false)
  const me = { hp }
  const ctx = {
    mode, phase: 'play',
    player: () => ({ x: hero.walk.x, y: 0, z: hero.walk.z, yaw: 0, hp: me.hp, maxHp: 100 }),
    hook: () => ({ active: false }),
  } as unknown as FeatureContext
  if (on) cleanup.push(plugin.mount!(ctx) as () => void)
  const run = (seconds: number, ahead = 0, sprint = false, each?: () => void): void => {
    for (let i = 0; i < Math.round(seconds / dt); i++) {
      if (on) plugin.update!(ctx, dt)
      hero.frame(ahead, 0, sprint)
      each?.()
    }
  }
  return { hero, me, run, plugin, ctx }
}
const y = (h: TestHero, bone: string): number => h.at(bone).y

describe('how badly hurt', () => {
  it('shows from 45% of the health on, in full at 18%, and never on the well or the fallen', () => {
    expect(woundOf(100, 100)).toBe(0)
    expect(woundOf(46, 100)).toBe(0)
    expect(woundOf(18, 100)).toBe(1)
    expect(woundOf(31, 100)).toBeGreaterThan(0.3)
    expect(woundOf(31, 100)).toBeLessThan(0.7)
    expect(woundOf(0, 100)).toBe(0)
    expect(woundOf(5, 0)).toBe(0)
  })
  it('gives way to everything else a body does', () => {
    for (const s of ['idle', 'loco']) expect(atRest(s)).toBe(true)
    for (const s of ['move:fire.jab.l', 'guard', 'guard:loco', 'hit', 'air', 'land', 'evade:dodge.roll', 'start', 'stop', 'pivot', 'knock']) expect(atRest(s)).toBe(false)
    const b = new Bearing()
    for (let i = 0; i < 240; i++) b.step(dt, 1, true, 0)
    expect(b.shown).toBeGreaterThan(0.95)
    for (let i = 0; i < 12; i++) b.step(dt, 1, false, 0)
    expect(b.shown).toBeLessThan(0.05)
    // at a run there is nothing of it either
    for (let i = 0; i < 240; i++) b.step(dt, 1, true, 3.3)
    expect(b.shown).toBe(0)
  })
})

describe.each(['fire', 'water', 'earth', 'air'])('on the real body of %s', (name) => {
  it('sinks, folds and puts a hand on the ribs, with both boots where they stood', () => {
    const well = rig(name, 100, false)
    well.run(4)
    const hurt = rig(name)
    hurt.run(4)
    const low = y(well.hero, 'Head') - y(hurt.hero, 'Head')
    expect(low).toBeGreaterThan(0.05)
    expect(low).toBeLessThan(0.3)
    const rib = hurt.hero.at('spine_02')
    expect(Math.min(...['hand_l', 'hand_r'].map((h) => hurt.hero.at(h).distanceTo(rib)))).toBeLessThan(0.32)
    // on the cloth and not in it, and the other arm as clear as before
    const { graph, rest } = hurt.hero.drive.body
    for (const arm of [0, 1] as const) expect(armDepth(graph.pose, rest, arm)).toBeLessThan(0.015)
    for (const b of ['foot_l', 'foot_r', 'ball_l', 'ball_r']) expect(hurt.hero.at(b).distanceTo(well.hero.at(b)), b).toBeLessThan(0.012)
  })

  it('leaves the sprint exactly as it is', () => {
    const [a, b] = [rig(name, 100, false), rig(name)]
    a.run(1, 1, true)
    b.run(1, 1, true)
    for (let i = 0; i < 60; i++) {
      a.run(dt, 1, true)
      b.run(dt, 1, true)
      for (const bone of ['Head', 'hand_l', 'hand_r', 'calf_l', 'calf_r', 'ball_l', 'ball_r']) expect(b.hero.at(bone).distanceTo(a.hero.at(bone)), bone).toBeLessThan(1e-4)
    }
  })

  it('comes and goes without a jump', () => {
    const r = rig(name, 100)
    r.run(1)
    const bones = ['Head', 'hand_l', 'hand_r', 'pelvis']
    let last = bones.map((b) => r.hero.at(b, true).clone())
    let most = 0
    const each = (): void => {
      const now = bones.map((b) => r.hero.at(b, true).clone())
      now.forEach((p, i) => { most = Math.max(most, p.distanceTo(last[i])) })
      last = now
    }
    r.me.hp = 13
    r.run(3, 0, false, each)
    r.me.hp = 100
    r.run(3, 0, false, each)
    expect(most).toBeLessThan(0.03)
  })
})

it('stays out of the base, and gives everything back', () => {
  const was = MotionDrive.prototype.update
  const [a, b] = [rig('fire', 100, false), rig('fire', 13, true, 'city')]
  a.run(3)
  b.run(3)
  expect(b.hero.at('Head').distanceTo(a.hero.at('Head'))).toBeLessThan(1e-4)
  cleanup.pop()!()
  expect(MotionDrive.prototype.update).toBe(was)
})

it('follows a body that is handed to somebody else no further', () => {
  const r = rig()
  r.run(2)
  expect(r.plugin.patients[0].drive).toBe(r.hero.drive)
  const at = r.hero.walk
  ;(r.ctx as { player: FeatureContext['player'] }).player = () => ({ x: at.x + 20, y: 0, z: at.z, yaw: 0, hp: 13, maxHp: 100 })
  r.run(0.5)
  expect(r.plugin.patients[0].drive).toBe(null)
})

/** bytes a tick, the middle one of fifteen stretches of two seconds, once the code is warm */
function garbage(r: ReturnType<typeof rig>, ahead: number): number {
  const gc = (globalThis as { gc?: () => void }).gc
  r.run(70, ahead)
  const samples: number[] = []
  for (let n = 0; n < 15; n++) {
    gc?.()
    const from = process.memoryUsage().heapUsed
    r.run(2, ahead)
    const used = (process.memoryUsage().heapUsed - from) / 120
    if (used > 0) samples.push(used)
  }
  return samples.sort((p, q) => p - q)[samples.length >> 1]
}
it.each([['standing', 0], ['walking slowly', 0.3]] as const)('keeps a wounded fighter under 6,000 bytes a tick, %s', (what, ahead) => {
  const well = garbage(rig('fire', 100, false), ahead)
  const r = rig()
  const hurt = garbage(r, ahead)
  expect(r.plugin.patients[0].bearing.shown).toBeGreaterThan(0.5)
  console.log(`wounded-bearing: ${hurt.toFixed(0)} bytes a tick ${what}, ${well.toFixed(0)} without it`)
  expect(hurt).toBeLessThan(6000)
})
