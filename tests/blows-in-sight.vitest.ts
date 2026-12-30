// The light laid over a contact (src/features/blows-in-sight): what is taken away, what stays, and that all of it comes back.
import { readFileSync, readdirSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { Batch as SpillBatch } from '../src/features/astra-cast-vfx-light-spill/batch.ts'
import { Effects } from '../src/features/astra-cast-vfx-light-spill/effects.ts'
import { Batch as CastBatch } from '../src/features/astra-ref-ability-cast-vfx/batch.ts'
import { CastEffects } from '../src/features/astra-ref-ability-cast-vfx/effects.ts'
import plugin from '../src/features/blows-in-sight/register.ts'
import { FLIES, LANDS, LIGHT } from '../src/features/blows-in-sight/rules.ts'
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
const cue = (type: string, el = 'earth'): Cue => ({ type, el, by: 3, yaw: 0, x: 4, y: 1, z: 0, size: 1 }) as Cue
const bolt = { id: 9, phase: 'live', kind: 'bolt', el: 'fire', pt: 0.2, r: 0.5, x: -6, y: 1.25, z: 0, vx: 18, vz: 0 } as Shot

/** One thing laid down: what it is, how wide, how strong, and (light spill's ground) where its hoop is. */
interface Laid { kind: number; wide: number; power: number; hoop: number }
function spilt(fx: Effects): Laid[] {
  const { sourceSize, axisKind, radiance } = fx.batch.mesh.geometry.attributes
  return Array.from({ length: fx.batch.mesh.geometry.instanceCount }, (_, i) => ({ kind: axisKind.getW(i), wide: sourceSize.getW(i), power: radiance.getW(i), hoop: axisKind.getZ(i) }))
}
function casts(fx: CastEffects): Laid[] {
  const g = fx.batch.mesh.geometry as THREE.InstancedBufferGeometry
  const { startSize, finishKind, colour } = g.attributes
  return Array.from({ length: g.instanceCount }, (_, i) => ({ kind: finishKind.getW(i), wide: startSize.getW(i), power: colour.getW(i), hoop: 0 }))
}
const of = (l: Laid[], kind: number): Laid | undefined => l.find((o) => o.kind === kind)

const saved = { ...chargeNow.match }
let undo: (() => void) | void
const on = (): void => { undo = plugin.mount!({} as FeatureContext) }
const off = (): void => { undo?.(); undo = undefined }
beforeEach(() => showCharge(chargeNow.match, false))
afterEach(() => {
  off()
  Object.assign(chargeNow.match, saved)
})

/** What both lay down in each tick after `cues`, and the light in the air. */
function play(cues: Cue[], shots: Shot[] = [], ticks = 1): { spill: Laid[]; cast: Laid[]; light: number }[] {
  const spill = new Effects()
  const cast = new CastEffects(new THREE.Scene())
  for (const c of cues) {
    spill.event(c)
    cast.event(c)
  }
  return Array.from({ length: ticks }, () => {
    spill.sync(shots, bodies, dt)
    cast.sync(shots, bodies, dt)
    return { spill: spilt(spill), cast: casts(cast), light: cast.flight.light.intensity }
  })
}

it('has a name and nothing to do in a frame, no word that is not ours, no page, no light', () => {
  expect(plugin.id).toBe('blows-in-sight')
  expect(plugin.label).toBeTruthy()
  expect(plugin.update).toBeUndefined()
  const folder = 'src/features/blows-in-sight'
  for (const f of readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ts|md|cjs)$/.test(f))) {
    const text = readFileSync(`${folder}/${f}`, 'utf8')
    expect(`${f} ${BANNED.exec(text)?.[0] ?? ''}`).toBe(`${f} `)
    if (f.endsWith('.ts')) expect(text).not.toMatch(/createElement|new THREE|Math\.random/)
  }
})

for (const el of ['earth', 'water', 'fire', 'air'])
  for (const type of ['hit', 'slam', 'block'])
    it(`${el}, ${type}: one small spark and one hoop where there were two of each`, () => {
      const [was] = play([cue(type, el)])
      on()
      const [now] = play([cue(type, el)])
      expect([of(was.spill, 0), of(was.spill, 2), of(was.cast, 0), of(was.cast, 2)].every(Boolean)).toBe(true)
      // light spill: the ball is gone, the ground still brightens, without a hoop
      expect(of(now.spill, 0)).toBeUndefined()
      expect(of(was.spill, 2)!.hoop).toBeGreaterThan(0)
      expect(of(now.spill, 2)!.hoop).toBe(0)
      expect(of(now.spill, 2)!.power).toBeCloseTo(of(was.spill, 2)!.power * LANDS.spill.ground)
      // the cast effects: both stay, less of them
      expect(of(now.cast, 0)!.power).toBeCloseTo(of(was.cast, 0)!.power * LANDS.cast.ball)
      expect(of(now.cast, 0)!.wide).toBeCloseTo(of(was.cast, 0)!.wide * LANDS.cast.wide)
      expect(of(now.cast, 2)!.power).toBeCloseTo(of(was.cast, 2)!.power * LANDS.cast.ring)
      expect(of(now.cast, 2)!.wide).toBe(of(was.cast, 2)!.wide)
      expect(now.light).toBeCloseTo(was.light * LIGHT)
      expect(now.light).toBeGreaterThan(0.5)
    })

it('is over as soon as it was, and nothing lights up again on the way', () => {
  const was = play([cue('slam')], [], 40)
  on()
  const now = play([cue('slam')], [], 40)
  const power = (t: { spill: Laid[]; cast: Laid[] }): number => [...t.spill, ...t.cast].reduce((n, o) => n + o.power, 0)
  now.forEach((t, i) => {
    expect(power(t), `tick ${i}`).toBeLessThanOrEqual(power(was[i]))
    expect(t.light, `tick ${i}`).toBeLessThanOrEqual(was[i].light + 1e-9)
    if (i) expect(power(t)).toBeLessThanOrEqual(power(now[i - 1]) + 1e-9)
  })
  expect(now[39].spill.length + now[39].cast.length).toBe(0)
})

it('leaves the hands that cast exactly as they are, also beside a shot and a contact', () => {
  const see = () => play([cue('launch'), cue('gather', 'water')], [], 12)
  const was = see()
  on()
  expect(see()).toEqual(was)
  // (hands are laid down first by either: two of each kind of theirs)
  const [with_] = play([cue('launch'), cue('hit')], [bolt])
  off()
  const [alone] = play([cue('launch')])
  expect(with_.cast.slice(0, alone.cast.length)).toEqual(alone.cast)
  expect(with_.spill.slice(0, alone.spill.length)).toEqual(alone.spill)
})

for (const kind of ['bolt', 'slab', 'jet'] as const)
  it(`a ${kind} in the air: one small core where there were two balls, its trail and its light as before`, () => {
    const t = { ...bolt, kind, len: 3, yaw: 0 } as Shot
    // (a trail needs a few ticks to be one)
    const see = () => {
      const spill = new Effects()
      const cast = new CastEffects(new THREE.Scene())
      for (let i = 0; i < 6; i++) {
        const now = { ...t, x: t.x + i * 0.3 } as Shot
        spill.sync([now], bodies, dt)
        cast.sync([now], bodies, dt)
      }
      return { spill: spilt(spill), cast: casts(cast), light: cast.flight.light.intensity }
    }
    const was = see()
    on()
    const now = see()
    expect(of(was.spill, 0)).toBeDefined()
    expect(of(now.spill, 0)).toBeUndefined()
    expect(of(now.spill, 1)!.power).toBeCloseTo(of(was.spill, 1)!.power * FLIES.spill.streak)
    expect(of(now.spill, 2)!.power).toBeCloseTo(of(was.spill, 2)!.power * FLIES.spill.ground)
    expect(of(now.cast, 0)!.power).toBeCloseTo(of(was.cast, 0)!.power * FLIES.cast.ball)
    expect(of(now.cast, 0)!.wide).toBeCloseTo(of(was.cast, 0)!.wide * FLIES.cast.wide)
    expect(now.cast.filter((o) => o.kind === 1)).toEqual(was.cast.filter((o) => o.kind === 1))
    expect(now.cast.some((o) => o.kind === 1)).toBe(true)
    expect(now.light).toBe(was.light)
  })

it('leaves the one light with a shot in the air that is brighter than the contact now is', () => {
  const where = (shots: Shot[], cues: Cue[]): number => {
    const fx = new CastEffects(new THREE.Scene())
    for (const c of cues) fx.event(c)
    fx.sync(shots, bodies, dt)
    return fx.flight.light.position.x
  }
  const big = { ...bolt, r: 1 } as Shot // 11.5 against 14
  expect(where([big], [cue('hit')])).toBe(4)
  on()
  expect(where([big], [cue('hit')])).toBe(-6)
  expect(where([], [cue('hit')])).toBe(4)
  // and it is as bright as without the contact
  const light = (cues: Cue[]): number => play(cues, [big])[0].light
  expect(light([cue('hit')])).toBeCloseTo(light([]))
})

it('puts everything back, also when somebody wrapped it after us', () => {
  const s = Effects.prototype
  const c = CastEffects.prototype
  const all = (): unknown[] => [s['fly'], s['finish'], SpillBatch.prototype.put, c.sync, c['drawHands'], c['impact'], CastBatch.prototype.core, CastBatch.prototype.ring]
  const first = all()
  on()
  expect(all().some((f, i) => f === first[i])).toBe(false)
  off()
  expect(all()).toEqual(first)

  const was = play([cue('hit')], [bolt])
  const own = c['impact']
  on()
  const ours = c['impact']
  const theirs = (c['impact'] = function (this: CastEffects, ...a) { ours.apply(this, a) })
  off()
  expect(c['impact']).toBe(theirs)
  expect(play([cue('hit')], [bolt])).toEqual(was)
  c['impact'] = own
})

it('makes next to no garbage in a fight of blow after blow', () => {
  const heap = (): number => process.memoryUsage().heapUsed
  const spill = new Effects()
  const cast = new CastEffects(new THREE.Scene())
  const blow = cue('hit')
  const air = [bolt]
  let n = 0
  const run = (ticks: number): void => {
    for (let i = 0; i < ticks; i++) {
      if (n++ % 30 === 0) {
        spill.event(blow)
        cast.event(blow)
      }
      spill.sync(air, bodies, dt)
      cast.sync(air, bodies, dt)
    }
  }
  const measure = (): number => {
    run(6000)
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const a = heap()
      run(300)
      const b = (heap() - a) / 300
      if (b >= 0) got.push(b)
    }
    return got.sort((x, y) => x - y)[got.length >> 1]
  }
  const was = measure()
  on()
  const now = measure()
  console.log(`blow after blow: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(2000)
  expect(now - was).toBeLessThan(300)
})
