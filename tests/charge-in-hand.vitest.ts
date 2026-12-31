// The glare round the fists of whoever charges or casts (src/features/charge-in-hand): what is taken away, and what stays.
import * as THREE from 'three'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Effects } from '../src/features/astra-cast-vfx-light-spill/effects.ts'
import { Batch as SpillBatch } from '../src/features/astra-cast-vfx-light-spill/batch.ts'
import { CastEffects } from '../src/features/astra-ref-ability-cast-vfx/effects.ts'
import { Batch as CastBatch } from '../src/features/astra-ref-ability-cast-vfx/batch.ts'
import { Pulse } from '../src/features/astra-ref-vibrant-lighting/lights.ts'
import { TechniqueLooks } from '../src/features/charged-techniques/looks.ts'
import plugin from '../src/features/charge-in-hand/register.ts'
import { CAST, FIRE, HELD, Holding, SHOULDER } from '../src/features/charge-in-hand/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { chargeNow, showCharge } from '../src/game/hold-charge.ts'

type Bodies = Parameters<Effects['sync']>[1]
type Shot = Parameters<Effects['sync']>[0][number]
type Cue = Parameters<Effects['event']>[0]
const dt = 1 / 60
const bodies: Bodies = {
  part(_id, part, out) {
    out.set(part.startsWith('elbow') ? 0.2 : 0.3, 1.4, part.endsWith('R') ? 0.5 : -0.2)
    return true
  },
}
const launch = { type: 'launch', el: 'fire', by: 3, yaw: 0 } as Cue
const hit = { type: 'hit', el: 'fire', x: 4, y: 1, z: 0, size: 1 } as Cue
const bolt = { id: 9, phase: 'live', kind: 'bolt', el: 'fire', pt: 0.2, r: 0.5, x: 2, y: 1.25, z: 0, vx: 18, vz: 0 } as Shot

/** The hero's figure: two hands are all that is asked of it. */
function figure(): THREE.Object3D {
  const root = new THREE.Group()
  for (const [name, z] of [['hand_l', -0.2], ['hand_r', 0.5]] as const) {
    const h = new THREE.Group()
    h.name = name
    h.position.set(0.3, 1.4, z)
    root.add(h)
  }
  return root
}

/** What light spill lays down in one tick: [kind, radius, power] each. */
function spilt(fx: Effects): number[][] {
  const { sourceSize, axisKind, radiance } = fx.batch.mesh.geometry.attributes
  return Array.from({ length: fx.batch.mesh.geometry.instanceCount }, (_, i) => [axisKind.getW(i), sourceSize.getW(i), radiance.getW(i)])
}
/** The same of the cast effects. */
function casts(fx: CastEffects): number[][] {
  const g = fx.batch.mesh.geometry as THREE.InstancedBufferGeometry
  const { startSize, finishKind, colour } = g.attributes
  return Array.from({ length: g.instanceCount }, (_, i) => [finishKind.getW(i), startSize.getW(i), colour.getW(i)])
}
const balls = (l: number[][]): number[][] => l.filter(([kind]) => kind === 0)

const saved = { match: { ...chargeNow.match }, wall: { ...chargeNow.wall } }
let undo: (() => void) | void
const on = (): void => { undo = plugin.mount!({} as FeatureContext) }
const off = (): void => { undo?.(); undo = undefined }
beforeEach(() => showCharge(chargeNow.match, false))
afterEach(() => {
  off()
  Object.assign(chargeNow.match, saved.match)
  Object.assign(chargeNow.wall, saved.wall)
})

it('lays no white ball over the hands while a move charges in a match', () => {
  const see = (): { spill: number[][]; cast: number[][]; light: number } => {
    showCharge(chargeNow.match, true, 'flame', 1, 0)
    const spill = new Effects()
    spill.player = figure()
    spill.sync([], bodies, dt)
    const cast = new CastEffects(new THREE.Scene())
    cast.player = 3
    cast.sync([], bodies, dt)
    return { spill: spilt(spill), cast: casts(cast), light: cast.palm.light.intensity }
  }
  const before = see()
  on()
  const now = see()
  expect(balls(before.spill)).toHaveLength(2)
  expect(balls(before.cast)).toHaveLength(2)
  expect(balls(now.spill)).toHaveLength(0)
  expect(now.cast).toHaveLength(0)
  // the ground still brightens under them, and the real light still falls on arms and robe, both less
  const [ground] = now.spill
  expect(ground[0]).toBe(2)
  expect(ground[2]).toBeCloseTo(before.spill.find(([kind]) => kind === 2)![2] * HELD.ground)
  expect(now.light).toBeCloseTo(before.light * HELD.light)
  expect(now.light).toBeGreaterThan(0.2)
})

it('nor over a throw that charges on a city\'s wall; as it leaves the hands there is a spark', () => {
  on()
  const root = figure()
  new THREE.Scene().add(root)
  const hero = { root, captain: { root }, look: { faction: 'tide' }, state: {} } as unknown as Parameters<Effects['home']>[0]
  const fx = new Effects()
  showCharge(chargeNow.wall, true, 'tide', 1, 0)
  fx.home(hero, null, dt)
  expect(spilt(fx).map(([kind]) => kind)).toEqual([2])
  showCharge(chargeNow.wall, false)
  ;(hero.state as { cast?: unknown }).cast = 'throw'
  fx.home(hero, null, dt)
  expect(balls(spilt(fx))[0][2]).toBeCloseTo(CAST.ball)
})

it('leaves a small spark as a move goes off, whoever throws it', () => {
  const see = (): { spill: number[][]; cast: number[][] } => {
    const spill = new Effects()
    spill.event(launch)
    spill.sync([], bodies, dt)
    const cast = new CastEffects(new THREE.Scene())
    cast.player = 1
    cast.event(launch)
    cast.sync([], bodies, dt)
    return { spill: balls(spilt(spill)), cast: balls(casts(cast)) }
  }
  const before = see()
  on()
  // (somebody else's cast during a charge of one's own is still a cast)
  showCharge(chargeNow.match, true, 'flame', 1, 0)
  const now = see()
  for (const k of ['spill', 'cast'] as const) {
    expect(now[k].length).toBeGreaterThanOrEqual(1)
    expect(now[k][0][1]).toBeCloseTo(before[k][0][1] * CAST.wide)
    expect(now[k][0][2]).toBeCloseTo(before[k][0][2] * CAST.ball)
  }
})

it('leaves flying shots and impacts alone', () => {
  const see = (): number[][] => {
    const spill = new Effects()
    spill.event(hit)
    spill.sync([bolt], bodies, dt)
    const cast = new CastEffects(new THREE.Scene())
    cast.event(hit)
    cast.sync([bolt], bodies, dt)
    return [...spilt(spill), ...casts(cast)]
  }
  const before = see()
  on()
  expect(see()).toEqual(before)
})

it('dims the light behind the shoulder, not an impact\'s, and lets a lost charge fade from where it was', () => {
  on()
  const cast = new Pulse()
  cast.start('stone', 5, 0.08, 0.34)
  cast.step(0.0799)
  expect(cast.light.intensity).toBeCloseTo(5 * SHOULDER, 1)
  const bright = cast.light.intensity
  cast.start('stone', bright, 0, 0.22)
  expect(cast.light.intensity).toBeCloseTo(bright)
  const flash = new Pulse()
  flash.start('stone', 6, 0, 0.29)
  expect(flash.light.intensity).toBeCloseTo(6)
})

it('cools flame in the hands only: not what flies, nor another element', () => {
  const put = TechniqueLooks.prototype['put']
  const seen: number[][] = []
  TechniqueLooks.prototype['put'] = (i, kind, alpha, heat) => void seen.push([i, kind, alpha, heat])
  try {
    on()
    const looks = Object.create(TechniqueLooks.prototype) as TechniqueLooks
    for (const [i, kind] of [[0, 1], [1, 1], [2, 1], [0, 2]]) looks['put'](i, kind, 1, 1, 0, 1, 1, 1)
  } finally {
    off()
    TechniqueLooks.prototype['put'] = put
  }
  const cool = 1 - FIRE.cooler
  expect(seen).toEqual([[0, 1, FIRE.shows, cool], [1, 1, FIRE.shows, cool], [2, 1, 1, 1], [0, 2, 1, 1]])
})

it('does not flare up when a charge is lost, and does when it is thrown', () => {
  on()
  const fx = new CastEffects(new THREE.Scene())
  fx.player = 3
  const step = (): number => {
    fx.sync([], bodies, dt)
    return balls(casts(fx)).length
  }
  for (let i = 0; i < 30; i++) {
    showCharge(chargeNow.match, true, 'flame', i / 30, 0)
    expect(step()).toBe(0)
  }
  showCharge(chargeNow.match, false)
  for (let i = 0; i < 40; i++) expect(step()).toBe(0)

  showCharge(chargeNow.match, true, 'flame', 1, 0)
  expect(step()).toBe(0)
  showCharge(chargeNow.match, false)
  chargeNow.match.throws++
  chargeNow.match.thrownEl = 'flame'
  expect(step()).toBeGreaterThan(0)
})

it('tells the rest of a lost charge from a new cast at any frame rate', () => {
  for (const step of [1 / 144, 1 / 60, 1 / 30]) {
    const h = new Holding()
    expect(h.look(true, 0.38, step)).toBe(true)
    let left = 0.38
    for (let i = 0; i < 4; i++) expect(h.look(false, (left -= step), step)).toBe(true)
    expect(h.look(false, 0.21, step)).toBe(false)
    expect(h.look(false, 0.21 - step, step)).toBe(false)
  }
})

it('puts everything back, also when somebody wrapped it after us', () => {
  const s = Effects.prototype
  const c = CastEffects.prototype
  const all = (): unknown[] => [s['held'], s['hands'], SpillBatch.prototype.put, c['drawHands'], CastBatch.prototype.core, CastBatch.prototype.strip, TechniqueLooks.prototype['put'], Pulse.prototype.start]
  const first = all()
  on()
  expect(all().some((f, i) => f === first[i])).toBe(false)
  off()
  expect(all()).toEqual(first)

  const own = s['hands']
  on()
  const ours = s['hands']
  const theirs = (s['hands'] = function (this: Effects, ...a) { ours.apply(this, a) })
  off()
  expect(s['hands']).toBe(theirs)
  const fx = new Effects()
  fx.event(launch)
  fx.sync([], bodies, dt)
  expect(balls(spilt(fx))[0][2]).toBeCloseTo(1)
  s['hands'] = own
})

it('makes next to no garbage while a move charges', () => {
  const gc = (globalThis as { gc?: () => void }).gc
  const memory = (): number => (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process.memoryUsage().heapUsed
  const spill = new Effects()
  spill.player = figure()
  const cast = new CastEffects(new THREE.Scene())
  cast.player = 3
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) {
      showCharge(chargeNow.match, true, 'tide', (i % 60) / 60, 0)
      spill.sync([], bodies, dt)
      cast.sync([], bodies, dt)
    }
  }
  const measure = (): number => {
    run(4000)
    let least = Infinity
    for (let k = 0; k < 24; k++) {
      gc?.()
      const a = memory()
      run(300)
      const b = (memory() - a) / 300
      if (b >= 0) least = Math.min(least, b)
    }
    return least
  }
  const before = measure()
  on()
  const now = measure()
  console.log(`charge-in-hand: ${Math.round(before)} bytes a tick without, ${Math.round(now)} with`)
  expect(now - before).toBeLessThan(500)
})
