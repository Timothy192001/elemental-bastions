// The winner's smile, on the game's own body, salutes and face clock (src/features/winner-smile).
import { Scene, type Object3D } from 'three'
import { afterEach, expect, it } from 'vitest'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock, NO_CUE, type Cue } from '../src/features/hero-facial-expressions/mood.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import { Act } from '../src/features/hero-victory-emotes/act.ts'
import { FIGURES } from '../src/features/hero-victory-emotes/figures.ts'
import { Performance as Figure } from '../src/features/hero-victory-emotes/pose.ts'
import victory from '../src/features/hero-victory-emotes/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import plugin from '../src/features/winner-smile/register.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'

const FACTION = { fire: 'flame', water: 'tide', earth: 'stone', air: 'gale' } as const
type Body = keyof typeof FACTION
const libs = new Map<string, FullLibrary>()
const lib = (name: string): FullLibrary => libs.get(name) ?? libs.set(name, fighter(name)).get(name)!
const cleanup: (() => void)[] = []
const seams = (): unknown[] => [Act.prototype.lay, HeroFace.prototype.update]
const plain = seams()
const off = (): void => { while (cleanup.length) cleanup.pop()!() }
afterEach(() => {
  off()
  expect(seams()).toEqual(plain)
})

/** A fighter at the end of a fight, with a face that is worked out but drawn on nothing. */
function rig(name: Body, win = true, on = true, hz = 60) {
  const dt = 1 / hz
  const ctx = { scene: new Scene(), mode: 'duel', phase: 'play', paused: false, hook: () => ({}) } as unknown as FeatureContext
  cleanup.push(victory.mount!(ctx) as () => void)
  if (on) cleanup.push(plugin.mount!(ctx) as () => void)
  const hero = new TestHero(lib(name), false)
  const { body } = hero.drive
  for (let i = 0; i < 30; i++) hero.frame(0, 0, false, dt)
  const clock = new FaceClock(7)
  const motion = new Performance()
  const moods: string[] = []
  // (as astra-dynamic-facial-expressions puts it on the clock of each face)
  clock.step = (d, s, cue) => {
    const w = FaceClock.prototype.step.call(clock, d, s, cue)
    moods.push(clock.mood)
    motion.step(d, s, clock.mood, w, false, body.graph as never, false, true)
    return motion.weights
  }
  const face = Object.assign(Object.create(HeroFace.prototype) as HeroFace, { clock, root: body.root, worn: [] })
  const act = new Act(win, FACTION[name], body, hero.holder, { emissiveIntensity: 0 } as never, () => 0)
  const acts = victory.now!['acts']
  const cue: Cue = { ...NO_CUE, blows: 3 }
  const { state } = hero
  if (!win) state.alive = false
  const run = (seconds: number): void => {
    for (let i = 0; i < Math.round(seconds * hz); i++) {
      if (act.show) act.lay(dt, state)
      face.update(dt, state, cue)
    }
  }
  run(0.5)
  acts.set(body, act)
  act.kind = win ? 'victory' : 'rise'
  act.show = new Figure(FIGURES[act.kind][FACTION[name]], body.rest, body.graph.pose)
  act['fist'] = body.graph.pose
  return { act, acts, face, clock, state, cue, run, moods, w: motion.weights }
}

it.each(['fire', 'water', 'earth', 'air'] as const)('%s smiles as the salute comes to rest, and not before', name => {
  const before = rig(name, true, false)
  before.run(5)
  expect(before.moods.includes('smirk')).toBe(false)
  off()

  const r = rig(name)
  r.run(2)
  expect(r.moods.includes('smirk')).toBe(false)
  r.run(3)
  expect(r.clock.mood).toBe('smirk')
  expect(Math.max(r.w.smileL, r.w.smileR)).toBeGreaterThan(0.8)
  // it is no blow, and the match's own cue is not written to
  expect(r.moods.includes('flinch')).toBe(false)
  expect(r.cue).toEqual({ won: false, fight: false, blows: 3 })
})

it('is nothing for whoever lost, nor for anybody else', () => {
  const r = rig('water', false)
  r.run(5)
  expect(new Set(r.moods.slice(-60))).toEqual(new Set(['out']))
  off()
  const w = rig('air')
  w.run(5)
  const other = Object.assign(Object.create(HeroFace.prototype) as HeroFace, { clock: new FaceClock(9), root: {} as Object3D, worn: [] })
  other.update(1 / 60, w.state)
  expect(other.clock.mood).toBe('focus')
})

it('ends when the next fight begins, and a blow is a blow', () => {
  const r = rig('fire')
  r.run(5)
  r.state.hits++
  r.run(0.05)
  expect(r.clock.mood).toBe('flinch')
  r.run(1)
  expect(r.clock.mood).toBe('smirk')
  r.acts.clear()
  r.run(1)
  expect(r.clock.mood).toBe('focus')
})

it.each([24, 30, 120])('begins at the same second at %i Hz', hz => {
  const r = rig('fire', true, true, hz)
  const end = r.act.show!.figure.seconds
  while (r.clock.mood !== 'smirk' && r.act.show!.t < 6) r.run(1 / hz)
  expect(Math.abs(r.act.show!.t - (end - 0.9))).toBeLessThan(1.5 / hz)
})

/** bytes a tick of the face alone (the salute under it is hero-victory-emotes' own), the middle one of fifteen stretches */
function garbage(on: boolean): number {
  const r = rig('fire', true, on)
  r.run(5)
  const gc = (globalThis as { gc?: () => void }).gc
  const samples: number[] = []
  const stretch = (): void => {
    for (let i = 0; i < 120; i++) r.face.update(1 / 60, r.state, r.cue)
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
  off()
  const bytes = garbage(true)
  console.log(`winner-smile: ${bytes.toFixed(0)} bytes a tick, ${without.toFixed(0)} without it`)
  expect(bytes).toBeLessThan(2000)
})
