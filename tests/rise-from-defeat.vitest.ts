import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { Performance as Face } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import { restWeights } from '../src/features/hero-facial-expressions/face-shape.ts'
import { Act } from '../src/features/hero-victory-emotes/act.ts'
import { FIGURES } from '../src/features/hero-victory-emotes/figures.ts'
import { Performance as Figure } from '../src/features/hero-victory-emotes/pose.ts'
import { SHOT } from '../src/features/hero-victory-emotes/shot.ts'
import { at } from '../src/features/hero-victory-emotes/track.ts'
import knockout from '../src/features/knockout-eyelids/register.ts'
import plugin from '../src/features/rise-from-defeat/register.ts'
import { LOOK, blinkAt, haste, lookUp } from '../src/features/rise-from-defeat/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { makeCaptainState } from '../src/game/captain.ts'

const DT = 1 / 60
const ctx = {} as FeatureContext
const { step } = Face.prototype
const real = Act.prototype.lay

/** A figure with nothing of a body but its clocks: `t` and its breath, as the real one has them. */
function figure(kind: 'rise' | 'sink' | 'victory' = 'rise', faction: (typeof FACTION_IDS)[number] = 'flame'): Figure {
  return Object.assign(Object.create(Figure.prototype) as Figure, { figure: FIGURES[kind][faction], t: 0, breath: 0 })
}

/** One fighter: the figure they get up in, and their face, told of the fight as the game tells it. */
function fighter(kind: 'rise' | 'sink' | 'victory' = 'rise', quiet = false) {
  const graph = {}
  const act = Object.assign(Object.create(Act.prototype) as Act, { win: kind === 'victory', kind: null, show: null, body: { graph } })
  const s = Object.assign(makeCaptainState(), { foeDist: 3 })
  const clock = new FaceClock(5)
  const face = new Face()
  const tick = (dt = DT, figured = true): void => {
    if (figured) act.lay(dt, s)
    face.step(dt, s, clock.mood, clock.step(dt, s), false, graph as { breathT?: number }, quiet, true)
  }
  const run = (seconds: number, figured = true): void => { for (let i = 0; i < Math.round(seconds / DT); i++) tick(DT, figured) }
  /** they are beaten: a second on the ground, and then the figure begins */
  const fall = (): void => {
    act.show = null
    s.alive = false
    run(1, false)
    Object.assign(act, { kind, show: figure(kind) })
  }
  run(1, false)
  return { act, s, face, clock, tick, run, fall }
}

let off: (() => void)[] = []
beforeEach(() => {
  // (posing a real body is `hero-victory-emotes`' own test; here only its clock runs)
  Act.prototype.lay = function (this: Act, dt) {
    this.show?.step(dt)
    return true
  }
  off = [knockout, plugin].map((p) => p.mount!(ctx) as () => void)
})
afterEach(() => {
  for (const f of off.reverse()) f()
  Act.prototype.lay = real
  expect(Face.prototype.step).toBe(step)
})

describe('the figure', () => {
  it('is hurried only where it stands still, and a little in the lift, for every faction', () => {
    for (const f of FACTION_IDS) {
      const { seconds: up, trunk, hips } = FIGURES.rise[f]
      const [a, b] = [up - LOOK.haste.from, up - LOOK.haste.to]
      for (let i = 1; i <= 5; i++) expect(at(trunk, a, i), `${f}: bowed and still`).toBeCloseTo(at(trunk, b, i), 9)
      for (let i = 1; i <= 3; i++) expect(at(hips, a, i)).toBeCloseTo(at(hips, b, i), 9)
      expect(haste(a - 0.01, up)).toBe(0)
      expect(haste(a + 0.01, up)).toBe(1)
      expect(haste(b + 0.01, up)).toBe(0.25)
      expect(haste(up, up)).toBe(0)
    }
  })

  it('has the head up half a second sooner, and breathes no faster', () => {
    const { act, tick, fall } = fighter()
    fall()
    const { show } = act
    const breath = (): number => show!['breath']
    let n = 0
    let most = 0
    while (show!.t < show!.figure.seconds) {
      const was = breath()
      tick()
      most = Math.max(most, breath() - was)
      n++
    }
    expect(n * DT).toBeGreaterThan(2.55)
    expect(n * DT).toBeLessThan(2.85)
    expect(most).toBeLessThanOrEqual(DT * 0.72 * Math.PI * 2 + 1e-9)
  })

  it.each(['sink', 'victory'] as const)('leaves the clock of %s alone', (kind) => {
    const { act, run, fall } = fighter(kind)
    fall()
    run(2.5)
    expect(act.show!.t).toBeCloseTo(2.5, 6)
  })
})

describe('the face', () => {
  it.each(['rise', 'sink'] as const)('%s: shut on the ground, a slit on the knee, open with the head up', (kind) => {
    const { act, face, tick, run, fall } = fighter(kind)
    fall()
    expect(face.weights.lid).toBeGreaterThan(0.99)
    const up = act.show!.figure.seconds
    let last = face.weights.lid
    while (act.show!.t < up) {
      tick()
      expect(face.weights.lid, 'no jump and no way back').toBeLessThanOrEqual(last + 1e-3)
      expect(last - face.weights.lid).toBeLessThan(0.06)
      last = face.weights.lid
      if (Math.abs(act.show!.t - (up - 1.05)) < 0.03) expect(last).toBeCloseTo(LOOK.lid[0], 1)
    }
    expect(last).toBeLessThan(0.2)
    run(0.5)
    expect(face.weights.lid).toBeLessThan(0.2)
  })

  it('opens the mouth only while the chest falls, and shuts it when they have got their breath back', () => {
    const { act, face, tick, run, fall } = fighter()
    fall()
    run(1.2)
    let widest = 0
    while (act.show!.t < act.show!.figure.seconds) {
      tick()
      if (Math.cos(act.show!['breath']) >= 0) expect(face.open).toBe(0)
      widest = Math.max(widest, face.open)
    }
    expect(widest).toBeGreaterThan(0.25)
    expect(widest).toBeLessThanOrEqual(LOOK.mouth)
    run(LOOK.rests + 0.1)
    for (let i = 0; i < 180; i++) {
      tick()
      expect(face.open).toBe(0)
    }
  })

  it('breathes smaller with Reduce Motion', () => {
    const w = (quiet: boolean): number => lookUp({ ...restWeights(), lid: 1 }, 2, 3.3, Math.PI, quiet)
    expect(w(true)).toBeCloseTo(w(false) * LOOK.quiet, 9)
  })

  it('blinks now and then for as long as they kneel there, never two at once', () => {
    let blinks = 0
    let shut = false
    let was = 0
    for (let t = -4; t < 60; t += 1 / 120) {
      const b = blinkAt(t)
      expect(b).toBeGreaterThanOrEqual(0)
      expect(b).toBeLessThanOrEqual(1)
      expect(Math.abs(b - was)).toBeLessThan(0.25)
      if (b > 0.5 && !shut) blinks++
      shut = b > 0.5
      was = b
    }
    expect(blinks).toBeGreaterThan(12)
    expect(blinks).toBeLessThan(22)
    expect(blinkAt(LOOK.blinks[0] - 1)).toBe(0)
  })

  it('keeps every channel in its range', () => {
    for (let t = 0; t < 20; t += 0.01) {
      const w = { ...restWeights(), lid: 1 }
      const open = lookUp(w, t, 3.3, t * 4, false)
      for (const [k, v] of Object.entries(w)) expect(v, `${k} at ${t}`).toBeGreaterThanOrEqual(0)
      for (const v of [...Object.values(w), open]) expect(v).toBeLessThanOrEqual(1)
      expect(w.lower).toBeLessThanOrEqual(1 - w.lid + 1e-9)
    }
  })

  it('shuts the eyes again at the next fall, and is itself on a living face', () => {
    const { s, face, run, fall } = fighter()
    fall()
    run(3.3)
    expect(face.weights.lid).toBeLessThan(0.2)
    s.alive = true
    run(1, false)
    // the same fight without the feature
    off.pop()!()
    const plain = fighter()
    plain.fall()
    plain.run(3.3)
    plain.s.alive = true
    plain.run(1, false)
    expect(face.weights).toEqual(plain.face.weights)
    off.push(plugin.mount!(ctx) as () => void)
    s.alive = false
    run(1, false)
    expect(face.weights.lid, 'the last figure is forgotten').toBeGreaterThan(0.99)
  })
})

it('leaves the end camera time to be there first', () => {
  // (the glide, against the fall and the way up to the lift)
  expect(SHOT.glide).toBeLessThan(0.95 + 1.5)
})
