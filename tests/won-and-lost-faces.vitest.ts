// The faces of a decided fight, on the game's own body, figures, breath and face clock (src/features/won-and-lost-faces).
import { afterEach, describe, expect, it } from 'vitest'
import type { Object3D } from 'three'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock, NO_CUE, type BodyState, type Cue } from '../src/features/hero-facial-expressions/mood.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import { Act } from '../src/features/hero-victory-emotes/act.ts'
import { FIGURES } from '../src/features/hero-victory-emotes/figures.ts'
import { Performance as Figure } from '../src/features/hero-victory-emotes/pose.ts'
import victory from '../src/features/hero-victory-emotes/register.ts'
import knockout from '../src/features/knockout-eyelids/register.ts'
import { Scene } from 'three'
import type { FeatureContext } from '../src/features/types.ts'
import plugin from '../src/features/won-and-lost-faces/register.ts'
import { FACES, mouthAt, shutAt, smilesAt, strainAt } from '../src/features/won-and-lost-faces/rules.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'

const FACTION = { fire: 'flame', water: 'tide', earth: 'stone', air: 'gale' } as const
type Body = keyof typeof FACTION
const libs = new Map<string, FullLibrary>()
const lib = (name: string): FullLibrary => libs.get(name) ?? libs.set(name, fighter(name)).get(name)!
const cleanup: (() => void)[] = []
const seams = (): unknown[] => [Act.prototype.lay, HeroFace.prototype.update, Performance.prototype.step]
const plain = seams()
afterEach(() => {
  while (cleanup.length) cleanup.pop()!()
  expect(seams()).toEqual(plain)
})

/** A fighter at the end of a fight, with a face that is worked out but drawn on nothing. */
function rig(name: Body, win: boolean, { on = true, quiet = false, fine = true, hz = 60 } = {}) {
  const dt = 1 / hz
  const ctx = { scene: new Scene(), mode: 'duel', phase: 'play', paused: false, hook: () => ({}) } as unknown as FeatureContext
  cleanup.push(victory.mount!(ctx) as () => void, knockout.mount!(ctx) as () => void)
  if (on) cleanup.push(plugin.mount!(ctx) as () => void)
  const hero = new TestHero(lib(name), false)
  const { body } = hero.drive
  for (let i = 0; i < 30; i++) hero.frame(0, 0, false, dt)
  const clock = new FaceClock(7)
  const motion = new Performance()
  // (as astra-dynamic-facial-expressions puts it on the clock of each face)
  const moods: string[] = []
  clock.step = (d, s, cue) => {
    const w = FaceClock.prototype.step.call(clock, d, s, cue)
    moods.push(clock.mood)
    motion.step(d, s, clock.mood, w, false, body.graph as never, quiet, fine)
    return motion.weights
  }
  const face = Object.assign(Object.create(HeroFace.prototype) as HeroFace, { clock, root: body.root, worn: [] })
  const act = new Act(win, FACTION[name], body, hero.holder, { emissiveIntensity: 0 } as never, () => 0)
  const acts = victory.now!['acts']
  const cue: Cue = { ...NO_CUE, blows: 3 }
  const { state } = hero
  if (!win) Object.assign(state, { alive: false, downT: 0.9, hits: 1, stunned: true })
  /** the figure begins: `wait` s after the last blow the body is free */
  const begin = (): void => {
    acts.set(body, act)
    act.kind = win ? 'victory' : 'rise'
    act.show = new Figure(FIGURES[act.kind][FACTION[name]], body.rest, body.graph.pose)
    act['fist'] = body.graph.pose
  }
  const run = (seconds: number, each?: () => void): void => {
    for (let i = 0; i < Math.round(seconds * hz); i++) {
      if (act.show) act.lay(dt, state)
      face.update(dt, state, cue)
      each?.()
    }
  }
  run(0.95)
  return { hero, act, acts, body, face, clock, motion, state, cue, begin, run, moods, w: motion.weights }
}

describe('the numbers', () => {
  it('open the eyes once, let the strain go before the last key, and smile at the end of the salute', () => {
    expect(shutAt(0)).toBe(1)
    expect(shutAt(1)).toBe(0)
    for (const end of [2.95, 3.3]) {
      expect(strainAt(0, end)).toBe(0)
      expect(strainAt(1.5, end)).toBe(1)
      expect(strainAt(end, end)).toBe(0)
    }
    expect(smilesAt(1, 3.2)).toBe(false)
    expect(smilesAt(3.2, 3.2)).toBe(true)
    // out at the bottom of the breath, nearly shut at the top of it
    expect(mouthAt(1, -Math.PI / 2)).toBeCloseTo(FACES.mouth[1])
    expect(mouthAt(1, Math.PI / 2)).toBeCloseTo(FACES.mouth[0])
    expect(mouthAt(0, 0)).toBe(0)
  })
})

describe.each(['fire', 'water', 'earth', 'air'] as const)('%s, beaten', name => {
  it('opens their eyes as they get up, where they stayed shut', () => {
    const before = rig(name, false, { on: false })
    before.begin()
    before.run(5)
    expect(before.w.lid).toBeGreaterThan(0.99)
    while (cleanup.length) cleanup.pop()!()

    const r = rig(name, false)
    expect(r.w.lid).toBeGreaterThan(0.99)
    r.begin()
    let last = r.w.lid
    let jolt = 0
    let shut = 0
    let lids = 0
    r.run(5, () => {
      const { lid, lower } = r.w
      if (r.clock.blinks === 0) jolt = Math.max(jolt, last - lid)
      if (r.act.show!.t > 3.5) {
        lids++
        if (lid > 0.6) shut++
      }
      last = lid
      expect(lid).toBeGreaterThanOrEqual(0)
      expect(lid).toBeLessThanOrEqual(1)
      expect(lower).toBeLessThanOrEqual(1 - lid + 1e-6)
    })
    expect(jolt).toBeLessThan(0.12)
    // (they blink like anybody)
    expect(shut / lids).toBeLessThan(0.15)
    expect(r.w.smileL + r.w.smileR).toBe(0)
  })
})

it('fights for breath while spent, then closes the mouth', () => {
  const r = rig('water', false)
  r.begin()
  let least = 1, most = 0
  r.run(2.2, () => {
    if (r.act.show!.t < 1) return
    least = Math.min(least, r.motion.open)
    most = Math.max(most, r.motion.open)
  })
  expect(most).toBeGreaterThan(0.33)
  expect(most - least).toBeGreaterThan(0.15)
  expect(r.w.inner).toBeGreaterThan(0.5)
  r.run(3)
  expect(r.motion.open).toBeLessThan(0.08)
})

it.each([['Reduce Motion', { quiet: true }], ['Low', { fine: false }]])('keeps the mouth still with %s, and still wakes them', (_, how) => {
  const r = rig('fire', false, how)
  r.begin()
  let most = 0
  r.run(3.4, () => { if (r.act.show!.t > 0.5) most = Math.max(most, r.motion.open) })
  expect(most).toBeLessThan(0.02)
  expect(r.w.lid).toBeLessThan(0.5)
})

it('lets the winner smile once the salute comes to rest, and takes it for no blow', () => {
  const r = rig('fire', true)
  r.begin()
  r.run(2)
  expect(r.moods.includes('smirk')).toBe(false)
  r.run(2.5)
  expect(r.clock.mood).toBe('smirk')
  expect(r.moods.includes('flinch')).toBe(false)
  expect(Math.max(r.w.smileL, r.w.smileR)).toBeGreaterThan(0.8)
  expect(r.cue).toEqual({ won: false, fight: false, blows: 3 })
})

it('touches neither the state it reads nor anybody else, and lets go when the next fight begins', () => {
  const r = rig('air', false)
  const was = JSON.stringify(r.state)
  const told: BodyState[] = []
  const step = r.clock.step
  r.clock.step = (dt, s, cue) => (told.push(s), step(dt, s, cue))
  r.begin()
  r.run(0.5)
  expect(JSON.stringify(r.state)).toBe(was)
  expect(told.at(-1)).not.toBe(r.state)
  expect(new Set(told.slice(1)).size).toBe(1)
  const other = Object.assign(Object.create(HeroFace.prototype) as HeroFace, { clock: new FaceClock(9), root: {} as Object3D, worn: [] })
  other.update(1 / 60, r.state)
  expect(other.clock.mood).toBe('out')
  r.acts.clear()
  r.run(0.5)
  expect(told.at(-1)).toBe(r.state)
  expect(r.clock.mood).toBe('out')
})

it.each([24, 30, 120])('is as far at %i Hz as at 60', hz => {
  const inner = [60, hz].map(rate => {
    const r = rig('earth', false, { hz: rate })
    r.begin()
    r.run(1.5)
    while (cleanup.length) cleanup.pop()!()
    return r.w.inner
  })
  expect(inner[1]).toBeGreaterThan(0.5)
  expect(Math.abs(inner[1] - inner[0])).toBeLessThan(0.03)
})

/** bytes a tick of the face alone (the figure under it is hero-victory-emotes' own), the middle one of fifteen stretches
 *  of two seconds, once the code is warm */
function garbage(on: boolean): number {
  const r = rig('fire', false, { on })
  r.begin()
  r.run(0.1)
  const gc = (globalThis as { gc?: () => void }).gc
  const show = r.act.show!
  const samples: number[] = []
  const stretch = (): void => {
    show.t = 0.5
    for (let i = 0; i < 120; i++) {
      show.step(1 / 60)
      r.face.update(1 / 60, r.state, r.cue)
    }
    r.moods.length = 0
  }
  for (let n = 0; n < 60; n++) stretch()
  for (let n = 0; n < 15; n++) {
    gc?.()
    const from = process.memoryUsage().heapUsed
    stretch()
    const used = (process.memoryUsage().heapUsed - from) / 120
    if (used > 0) samples.push(used)
  }
  return samples.sort((p, q) => p - q)[samples.length >> 1]
}
it('leaves less than 2,000 bytes a tick behind', () => {
  const without = garbage(false)
  while (cleanup.length) cleanup.pop()!()
  const bytes = garbage(true)
  console.log(`won-and-lost-faces: ${bytes.toFixed(0)} bytes a tick, ${without.toFixed(0)} without it`)
  expect(bytes).toBeLessThan(2000)
})
