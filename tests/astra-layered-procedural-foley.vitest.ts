// Layered procedural Foley: steps on the real falls of a heel and a ball (any speed, any slope, never at the top of a
// jump), cloth that rustles with the limbs, a whoosh per move, a boom under heavy blows; every take made on the device,
// through the game's one AudioContext (never one of ours), quiet under mute, few voices, and a frame that leaves almost
// nothing behind on Node 22.
import { readFileSync, readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RATE } from '../src/audio/dsp.ts'
import { AudioBus } from '../src/game/audio.ts'
import { GameFeel } from '../src/game/feel.ts'
import { Ear, type Body, type Heard } from '../src/features/astra-layered-procedural-foley/ear.ts'
import { FoleyEngine, type Bus } from '../src/features/astra-layered-procedural-foley/engine.ts'
import { LOOP_SECONDS, RECIPES, bakeRustle, bakeSound, peakOf } from '../src/features/astra-layered-procedural-foley/recipes.ts'
import plugin, { LayeredFoley } from '../src/features/astra-layered-procedural-foley/register.ts'
import {
  ARMOUR, BootContact, CAST_OF, CastGate, FALL, FOLEY, Flap, LANDED, Rustle, SOUND_IDS, STEP_LAYERS, TAKEN, groundOf, heelShare, stepLoud,
} from '../src/features/astra-layered-procedural-foley/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

const FOLDER = 'src/features/astra-layered-procedural-foley'
/** (spelt out of parts, so this file does not hold them either) */
const BANNED = new RegExp(['ava' + 'tar', 'be' + 'nd'].join('|'), 'i')
const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// ---- a stand-in for Web Audio that counts what is made ----

class Param {
  value = 0
  sets = 0
  setValueAtTime(v: number): void { this.value = v; this.sets++ }
  setTargetAtTime(v: number): void { this.value = v; this.sets++ }
}
class FakeNode {
  gain = new Param()
  pan = new Param()
  frequency = new Param()
  Q = new Param()
  playbackRate = new Param()
  type = ''
  loop = false
  loopEnd = 0
  buffer: { duration: number } | null = null
  at = -1
  stopped = false
  outs = 0
  ins = 0
  connect<T>(o: T): T { this.outs++; (o as unknown as FakeNode).ins++; return o }
  disconnect(): void { this.outs = 0 }
  start(t: number): void { this.at = t }
  stop(): void { this.stopped = true }
}
class FakeContext {
  state = 'running'
  currentTime = 1
  sources: FakeNode[] = []
  gains = 0
  panners = 0
  filters = 0
  buffers = 0
  createBuffer(_c: number, n: number, rate: number) { this.buffers++; const d = new Float32Array(n); return { duration: n / rate, getChannelData: () => d } }
  createBufferSource() { const s = new FakeNode(); this.sources.push(s); return s }
  createGain() { this.gains++; return new FakeNode() }
  createStereoPanner() { this.panners++; return new FakeNode() }
  createBiquadFilter() { this.filters++; return new FakeNode() }
}
function fakeBus(open = true) {
  const ctx = new FakeContext()
  const out = new FakeNode()
  const bus = { muted: false, ctx: open ? ctx : null, getContext() { return this.ctx as unknown as AudioContext | null }, output: () => out as unknown as AudioNode }
  return { ctx, out, bus: bus as typeof bus & Bus }
}
/** All takes made, as the game's frames would make them. */
function bake(engine: FoleyEngine): void {
  for (let i = 0; i < 200 && !engine.ready; i++) engine.prepare()
}

// ---- somebody who walks: heels and balls lifted, swung forward and set down, as often as a person's at that speed ----

/** seconds a stride (one foot to the same foot) at `v` m/s, as people do it: longer strides, not faster legs, past a walk */
const cycleAt = (v: number): number => (Math.max(0.6, v) + 1.35) / (1.85 * Math.max(0.6, v))

class Walker {
  readonly body: Body
  readonly root = new THREE.Object3D()
  x = 0
  y = 0
  phase = 0
  /** ground rise per metre (a slope) */
  slope = 0
  /** feet lifted though the body stands (a stance turn) */
  shuffle = false
  private readonly bones = { foot_l: new THREE.Object3D(), ball_l: new THREE.Object3D(), foot_r: new THREE.Object3D(), ball_r: new THREE.Object3D(), hand_l: new THREE.Object3D(), hand_r: new THREE.Object3D(), pelvis: new THREE.Object3D() }
  private readonly planted = [0, 0]
  constructor() {
    const b = this.bones
    for (const [n, o] of Object.entries(b)) o.name = n
    const touched = { boots: [{ foot: b.foot_l, ball: b.ball_l }, { foot: b.foot_r, ball: b.ball_r }], parts: [b.pelvis, b.hand_l, b.hand_r].map((bone) => ({ bone })) }
    this.body = { root: this.root, animator: { touching: () => touched } }
  }
  /** (forward is +Z and the body's left +X, as in the game's rig: `along` is the way walked, `side` to the left) */
  private set(o: THREE.Object3D, along: number, y: number, side: number): void {
    o.matrixWorld.elements[12] = side
    o.matrixWorld.elements[13] = y
    o.matrixWorld.elements[14] = along
  }
  /** One frame at `v` m/s. `jump`: the whole body this high off the ground. */
  walk(v: number, dt: number, jump = 0): void {
    const moving = v > 0.05 || this.shuffle
    const cyc = cycleAt(Math.max(v, 1))
    this.x += v * dt
    this.phase += moving ? dt / cyc : 0
    const g = this.x * this.slope
    this.root.matrixWorld.makeTranslation(0, g + jump, this.x)
    const stride = v * cyc
    for (let i = 0; i < 2; i++) {
      const p = (this.phase + i * 0.5) % 1
      // 0..0.6 on the ground (heel first, flat from 0.06), 0.6..1 swinging forward
      let fx: number
      let lift = 0
      let toe = 0
      if (p < 0.6 || !moving) {
        if (p < 0.6 && this.planted[i] === 0) this.planted[i] = this.x + stride * 0.3
        fx = this.planted[i] || this.x
        toe = p < 0.06 ? 0.06 * (1 - p / 0.06) : 0
      } else {
        this.planted[i] = 0
        const u = (p - 0.6) / 0.4
        fx = this.x - stride * 0.3 + stride * 0.6 * u + (v > 0.05 ? 0 : 0)
        lift = 0.12 * Math.sin(Math.PI * u) + (u > 0.85 ? 0.03 * (1 - u) / 0.15 : 0)
        toe = 0.04 * Math.sin(Math.PI * u)
      }
      const side = i === 0 ? 0.12 : -0.12
      const gy = fx * this.slope + jump
      this.set(i === 0 ? this.bones.foot_l : this.bones.foot_r, fx, gy + 0.08 + lift, side)
      this.set(i === 0 ? this.bones.ball_l : this.bones.ball_r, fx + 0.14, gy + 0.02 + lift + toe, side)
      // hands swing against the legs
      const swing = Math.sin(2 * Math.PI * (this.phase + i * 0.5)) * (0.12 + 0.05 * v)
      this.set(i === 0 ? this.bones.hand_l : this.bones.hand_r, this.x + swing, g + jump + 0.9, side * 2)
    }
    this.set(this.bones.pelvis, this.x, g + jump + 1, 0)
  }
}

const heard = () => {
  const log = { first: 0, second: 0, heel: 0, flat: 0, flaps: 0, pans: [] as number[] }
  const to: Heard = {
    foot(_b, kind, heel, flat, _f, _s, pan) {
      if (kind === FALL.first) {
        log.first++
        if (heel) log.heel++
        if (flat) log.flat++
        log.pans.push(pan)
      } else log.second++
    },
    flap() { log.flaps++ },
  }
  return { log, to }
}

describe('a foot coming down', () => {
  it('is heard once a fall of each foot at a walk, a jog and a sprint, as often as the feet fall', () => {
    for (const [v, hz] of [[1.5, 60], [4, 60], [8, 60], [4, 30], [4, 120]] as const) {
      const w = new Walker()
      const ear = new Ear()
      ear.wear(w.body)
      const { log, to } = heard()
      const seconds = 6
      for (let i = 0; i < seconds * hz; i++) {
        w.walk(v, 1 / hz)
        ear.step(1 / hz, to)
      }
      const falls = (2 * seconds) / cycleAt(v)
      expect(log.first, `${v} m/s at ${hz} Hz`).toBeGreaterThanOrEqual(Math.floor(falls) - 2)
      expect(log.first, `${v} m/s at ${hz} Hz`).toBeLessThanOrEqual(Math.ceil(falls) + 1)
      // a heel strikes first at these speeds in this walker; the ball follows it
      expect(log.heel).toBeGreaterThan(log.first * 0.8)
      expect(log.second).toBeGreaterThan(log.first * 0.6)
      // left foot to the left, right to the right
      expect(Math.min(...log.pans)).toBeLessThan(-0.05)
      expect(Math.max(...log.pans)).toBeGreaterThan(0.05)
    }
  })

  it('hears as many on a slope as on the flat (it needs no ground height)', () => {
    const count = (slope: number): number => {
      const w = new Walker()
      w.slope = slope
      const ear = new Ear()
      ear.wear(w.body)
      const { log, to } = heard()
      for (let i = 0; i < 360; i++) {
        w.walk(3, 1 / 60)
        ear.step(1 / 60, to)
      }
      return log.first
    }
    const flat = count(0)
    expect(flat).toBeGreaterThan(5)
    expect(Math.abs(count(0.27) - flat)).toBeLessThanOrEqual(1)
    expect(Math.abs(count(-0.27) - flat)).toBeLessThanOrEqual(1)
  })

  it('stays silent standing still, in the air and at the top of a jump, and in the quiet after a landing', () => {
    const w = new Walker()
    const ear = new Ear()
    ear.wear(w.body)
    const { log, to } = heard()
    for (let i = 0; i < 240; i++) {
      w.walk(0, 1 / 60)
      ear.step(1 / 60, to)
    }
    expect(log.first).toBe(0)
    // a jump straight up: the feet stop rising at the top, they do not come down there
    // (until just before it is down again: the landing is the game's to tell, and it does)
    for (let i = 0; i < 54; i++) {
      const t = i / 60
      w.walk(0, 1 / 60, Math.max(0, 4.5 * t - 4.9 * t * t))
      ear.step(1 / 60, to)
    }
    expect(log.first).toBe(0)
    // running in the air (a jump the game told of) is not heard
    ear.aloft = 1
    for (let i = 0; i < 50; i++) {
      w.walk(5, 1 / 60, 0.6)
      ear.step(1 / 60, to)
    }
    expect(log.first).toBe(0)
    expect(ear.made.held).toBeGreaterThan(0)
  })

  it('a stance shuffle is a step too, a soft one', () => {
    const w = new Walker()
    w.shuffle = true
    const ear = new Ear()
    ear.wear(w.body)
    const { log, to } = heard()
    for (let i = 0; i < 240; i++) {
      w.walk(0, 1 / 60)
      ear.step(1 / 60, to)
    }
    expect(log.first).toBeGreaterThan(2)
    expect(ear.made.shuffles).toBe(log.first)
  })

  it('a twitch or a pose put on in one go is no step', () => {
    const b = new BootContact()
    let n = 0
    for (let i = 0; i < 120; i++) {
      // one frame's jump of 3 cm down, then still: no swing before it
      const y = i === 60 ? 0.05 : 0.08
      if (b.step(1 / 60, 0, y, 0, 0.14, y - 0.06, 0) !== FALL.none) n++
    }
    expect(n).toBe(0)
  })
})

describe('the layers', () => {
  it('has a strike, a second half and a texture for every ground, made from game surfaces and the city', () => {
    expect(groundOf('lavaRock')).toBe('gravel')
    expect(groundOf('stone')).toBe('stone')
    expect(groundOf('wood')).toBe('wood')
    expect(groundOf('anything')).toBe('dirt')
    for (const L of Object.values(STEP_LAYERS)) {
      expect(SOUND_IDS).toContain(L.heel)
      expect(SOUND_IDS).toContain(L.toe)
      if (L.texture) expect(SOUND_IDS).toContain(L.texture)
    }
    // a sprint is harder than a walk, a foot dropped harder than one set down; a fast runner is on the ball
    expect(stepLoud(8, 1)).toBeGreaterThan(stepLoud(4, 1))
    expect(stepLoud(4, 1)).toBeGreaterThan(stepLoud(1.4, 1))
    expect(stepLoud(3, 2)).toBeGreaterThan(stepLoud(3, 0.2))
    expect(heelShare(1.5)).toBe(1)
    expect(heelShare(9)).toBeLessThan(0.4)
  })

  it('rustles with the limbs and settles at rest; a sleeve snaps once a fast swing', () => {
    const r = new Rustle()
    for (let i = 0; i < 60; i++) r.step(1 / 60, 0.2, 0.2)
    expect(r.level).toBeLessThan(0.01)
    for (let i = 0; i < 60; i++) r.step(1 / 60, 1.2, 2.2)
    const walk = r.level
    for (let i = 0; i < 60; i++) r.step(1 / 60, 4, 6)
    expect(walk).toBeGreaterThan(0.05)
    expect(r.level).toBeGreaterThan(walk * 2)
    const bright = r.hz
    for (let i = 0; i < 90; i++) r.step(1 / 60, 0, 0)
    expect(r.level).toBeLessThan(0.01)
    expect(bright).toBeGreaterThan(1500)
    const f = new Flap()
    let snaps = 0
    for (let i = 0; i < 120; i++) snaps += f.step(1 / 60, i % 30 < 10 ? 8 : 1) > 0 ? 1 : 0
    expect(snaps).toBe(4)
  })

  it('knows a move by its sound, once a move', () => {
    const g = new CastGate()
    expect(g.ask('ignite', 1, 0, 'stone')).toBe('whoosh-flame')
    expect(g.ask('pull', 1, 0.05, 'stone')).toBeNull() // (the same move's second sound)
    expect(g.ask('pull', 1, 0.5, 'stone')).toBe('whoosh-tide')
    expect(g.ask('quake', 1, 1, 'gale')).toBe('whoosh-gale') // (whoever throws it)
    expect(g.ask('groan', 0.2, 2, 'stone')).toBeNull() // (a trickle, no move)
    expect(g.ask('splash', 1, 3, 'tide')).toBeNull() // (what lands is not thrown)
    expect(Object.keys(CAST_OF).length).toBeGreaterThan(15)
  })

  it('puts more boom under a heavier blow, and the plates shudder only when the player is struck', () => {
    expect(LANDED.light.boom).toBe(0)
    expect(LANDED.heavy.boom).toBeGreaterThan(LANDED.medium.boom)
    expect(LANDED.finisher.boom).toBeGreaterThan(LANDED.heavy.boom)
    expect(LANDED.heavy.shudder).toBe(0)
    expect(TAKEN.heavy.shudder).toBeGreaterThan(TAKEN.light.shudder)
    expect(ARMOUR.samurai).toBeGreaterThan(ARMOUR.robes)
  })
})

describe('the sounds themselves', () => {
  it('every take is sound, the same every time, each a little different, and never too loud', () => {
    for (const id of SOUND_IDS) {
      const a = bakeSound(id, 0)
      const b = bakeSound(id, 1)
      expect(a.length, id).toBe(Math.ceil(RECIPES[id].seconds * RATE))
      expect(a.every(Number.isFinite), id).toBe(true)
      expect(peakOf(a), id).toBeGreaterThan(0.5)
      expect(peakOf(a), id).toBeLessThanOrEqual(0.95)
      expect(bakeSound(id, 0)).toEqual(a)
      let diff = 0
      for (let i = 0; i < Math.min(a.length, b.length); i++) diff += Math.abs(a[i] - b[i])
      expect(diff, id).toBeGreaterThan(1)
      // (it fades out: no click at its end)
      expect(Math.abs(a[a.length - 1]), id).toBeLessThan(0.01)
    }
  })

  it('the deep boom is deep: most of it under 80 Hz', () => {
    const d = bakeSound('sub-boom', 0)
    // energy that a 80 Hz one-pole low-pass keeps
    let lo = 0
    let all = 0
    let y = 0
    const k = 1 - Math.exp((-2 * Math.PI * 80) / RATE)
    for (let i = 0; i < d.length; i++) {
      y += (d[i] - y) * k
      lo += y * y
      all += d[i] * d[i]
    }
    expect(lo / all).toBeGreaterThan(0.45)
  })

  it('the cloth loop goes round without a click', () => {
    const d = bakeRustle()
    expect(d.length).toBe(LOOP_SECONDS * RATE)
    let step = 0
    for (let i = 1; i < d.length; i++) step += Math.abs(d[i] - d[i - 1])
    step /= d.length - 1
    expect(Math.abs(d[0] - d[d.length - 1])).toBeLessThan(step * 6)
    expect(peakOf(d)).toBeCloseTo(0.8, 2)
  })
})

describe('the engine', () => {
  it('makes nothing before the game has its sound open, and never opens one of its own', () => {
    const made = vi.fn()
    const was = (globalThis as Record<string, unknown>).AudioContext
    ;(globalThis as Record<string, unknown>).AudioContext = made
    try {
      const { bus } = fakeBus(false)
      const e = new FoleyEngine(bus)
      for (let i = 0; i < 100; i++) e.prepare()
      expect(e.play('heel-stone', 1)).toBe(false)
      e.rustle(1, 1000, 0.05)
      expect(e.made.baked).toBe(0)
      expect(made).not.toHaveBeenCalled()
      for (const f of readdirSync(new URL(`../${FOLDER}`, import.meta.url))) {
        if (f.endsWith('.ts')) expect(read(`${FOLDER}/${f}`), f).not.toMatch(/new\s+(webkit)?AudioContext|OfflineAudioContext/)
      }
    } finally {
      ;(globalThis as Record<string, unknown>).AudioContext = was
    }
  })

  it('makes its takes one a frame, then plays into the Effects bus through voices made once', () => {
    const { ctx, out, bus } = fakeBus()
    const e = new FoleyEngine(bus)
    e.prepare()
    expect(ctx.buffers).toBe(1)
    bake(e)
    expect(e.ready).toBe(true)
    expect(ctx.buffers).toBe(SOUND_IDS.length * FOLEY.takes + 1)
    for (let i = 0; i < 400; i++) {
      ctx.currentTime += 0.05
      e.play(SOUND_IDS[i % SOUND_IDS.length], 1)
    }
    expect(e.made.played).toBeGreaterThan(300)
    // the voices: made once, whatever is played
    expect(ctx.gains).toBe(FOLEY.voices.full)
    expect(ctx.panners).toBe(FOLEY.voices.full)
    expect(out.ins).toBe(FOLEY.voices.full)
    // no more sounding at once than the voices, and a voice's old source let go when it is used again
    const live = ctx.sources.filter((s) => s.outs > 0 && !s.loop).length
    expect(live).toBeLessThanOrEqual(FOLEY.voices.full)
    // never louder than the cap
    const loud = vi.spyOn(Param.prototype, 'setValueAtTime')
    e.play('sub-boom', 50, 0.2)
    expect(Math.max(...loud.mock.calls.map((c) => c[0] as number))).toBeLessThanOrEqual(FOLEY.gain * FOLEY.most + 1e-9)
    loud.mockRestore()
  })

  it('is silent under mute, with a standing clock, and holds back a pile-up', () => {
    const { ctx, bus } = fakeBus()
    const e = new FoleyEngine(bus)
    bake(e)
    bus.muted = true
    expect(e.play('heel-dirt', 1)).toBe(false)
    expect(ctx.sources.length).toBe(0)
    bus.muted = false
    ctx.state = 'suspended'
    expect(e.play('heel-dirt', 1)).toBe(false)
    ctx.state = 'running'
    expect(e.play('heel-dirt', 1)).toBe(true)
    // the same sound again within the gap: one sound to the ear
    expect(e.play('heel-dirt', 1)).toBe(false)
    // twenty different ones in the same moment: no more than the voices
    e.setVoices(FOLEY.voices.light)
    let n = 0
    for (const id of SOUND_IDS) n += e.play(id, 1) ? 1 : 0
    expect(n).toBeLessThanOrEqual(FOLEY.voices.light)
    expect(e.made.dropped).toBeGreaterThan(0)
  })

  it('starts the cloth loop once, eases it, and stops it when nobody moves', () => {
    const { ctx, bus } = fakeBus()
    const e = new FoleyEngine(bus)
    bake(e)
    for (let i = 0; i < 40; i++) e.rustle(0.5 + 0.2 * Math.sin(i), 1200, 0.05)
    expect(e.made.loops).toBe(1)
    expect(e.looping).toBe(true)
    expect(ctx.sources.filter((s) => s.loop).length).toBe(1)
    bus.muted = true
    e.rustle(0.5, 1200, 0.05)
    expect(e.looping).toBe(true)
    for (let i = 0; i < 60; i++) e.rustle(0, 1200, 0.05)
    expect(e.looping).toBe(false)
    expect(ctx.sources.filter((s) => s.loop)[0].stopped).toBe(true)
  })
})

// ---- the whole thing in a match, the way the game drives it ----

function match(walker: Walker) {
  const { ctx, bus } = fakeBus()
  const state = { mode: 'duel', phase: 'play', paused: false }
  const ctxF = {
    get mode() { return state.mode },
    get phase() { return state.phase },
    get paused() { return state.paused },
    element: 'earth',
    hook: () => { throw new Error('no hooks here') },
    player: () => null,
  } as unknown as FeatureContext
  const foley = new LayeredFoley(ctxF, { bus, find: () => walker.body })
  foley.onModeChange('duel')
  return { ctx, bus, state, foley }
}

describe('in a match', () => {
  afterEach(() => vi.restoreAllMocks())

  it('plays steps on the falls, whooshes on moves, booms on blows, and stops in a menu', () => {
    const w = new Walker()
    const { ctx, foley, state } = match(w)
    for (let i = 0; i < 240; i++) {
      ctx.currentTime += 1 / 60
      w.walk(4, 1 / 60)
      foley.update(1 / 60)
    }
    const info = foley.info()
    expect(info.ready).toBe(true)
    expect(info.body).toBe(true)
    expect(info.made.steps).toBeGreaterThan(4)
    expect(info.made.toes).toBeGreaterThan(2)
    expect(info.looping).toBe(true)
    expect(info.ear.rustle).toBeGreaterThan(0.02)
    const played = info.sound!.played
    // the game's own step tells the ground (the game's bus has no sound open here: its half plays nothing)
    const game = new AudioBus()
    game.footstep({ surface: 'stone', pace: 'run', step: 1, armour: 0, cloth: 0, wet: false })
    expect(foley.info().ground).toBe('stone')
    game.footstep({ surface: 'grass', pace: 'run', step: 1, armour: 0, cloth: 0, wet: false }, { x: 9, z: 9 })
    expect(foley.info().ground).toBe('stone') // (somebody else's)
    game.element('groan', 1)
    expect(foley.made.casts).toBe(1)
    game.element('groan', 1, { x: 3, z: 3 })
    expect(foley.made.casts).toBe(1) // (somebody else's move)
    const struck = (foley as unknown as { struck: (t: string, x: unknown) => void }).struck.bind(foley)
    struck('heavy', LANDED)
    expect(foley.made.impacts).toBe(1)
    struck('heavy', TAKEN)
    expect(foley.made.impacts).toBe(1) // (the same moment)
    game.land(true)
    expect(foley.made.landings).toBe(1)
    expect(foley.info().sound!.played).toBeGreaterThan(played + 4)
    state.mode = state.phase = 'menu'
    foley.onModeChange('menu')
    const n = ctx.sources.length
    for (let i = 0; i < 120; i++) {
      ctx.currentTime += 1 / 60
      foley.update(1 / 60)
    }
    expect(ctx.sources.length).toBe(n)
    expect(foley.info().looping).toBe(false)
    foley.dispose()
  })

  it('puts the game back as it found it', () => {
    const was = { footstep: AudioBus.prototype.footstep, element: AudioBus.prototype.element, onHit: GameFeel.prototype.onHit }
    const w = new Walker()
    const { foley } = match(w)
    expect(AudioBus.prototype.footstep).not.toBe(was.footstep)
    foley.dispose()
    expect(AudioBus.prototype.footstep).toBe(was.footstep)
    expect(AudioBus.prototype.element).toBe(was.element)
    expect(GameFeel.prototype.onHit).toBe(was.onHit)
  })

  it('leaves far less than 2,000 bytes a tick while walking, rustling and stepping', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const w = new Walker()
    const { ctx, foley } = match(w)
    const run = (n: number): void => {
      for (let i = 0; i < n; i++) {
        ctx.currentTime += 1 / 60
        w.walk(5, 1 / 60)
        foley.update(1 / 60)
      }
      // (the stand-in keeps every source it ever made; a browser lets go of those that ended)
      ctx.sources.length = 0
    }
    run(3000)
    let least = Infinity
    for (let k = 0; k < 4; k++) {
      gc()
      const was = process.memoryUsage().heapUsed
      run(400)
      least = Math.min(least, (process.memoryUsage().heapUsed - was) / 400)
    }
    expect(foley.made.steps).toBeGreaterThan(100)
    foley.dispose()
    console.info(`astra-layered-procedural-foley: ${least.toFixed(0)} bytes a tick`)
    expect(least).toBeLessThan(2000)
  })
})

describe('the plugin', () => {
  it('is a feature of every mode, mounts and goes without a game behind it', () => {
    expect(plugin.id).toBe('astra-layered-procedural-foley')
    expect(plugin.modes).toBeUndefined()
    const ctx = { mode: 'menu', phase: 'menu', paused: false, element: 'fire', hook: () => { throw new Error('none') }, player: () => null } as unknown as FeatureContext
    const off = plugin.mount!(ctx) as () => void
    plugin.onModeChange!(ctx, 'menu')
    for (let i = 0; i < 10; i++) plugin.update!(ctx, 1 / 60)
    expect(plugin.now).not.toBeNull()
    expect(plugin.now!.info().broken).toBe(false)
    off()
    expect(plugin.now).toBeNull()
  })

  it('stays in its folder, adds nothing to the page and no banned word', () => {
    const files = readdirSync(new URL(`../${FOLDER}`, import.meta.url)).filter((f) => /\.(ts|md)$/.test(f))
    for (const f of [...files.map((f) => `${FOLDER}/${f}`), 'tests/astra-layered-procedural-foley.vitest.ts']) {
      const text = read(f)
      expect(text, f).not.toMatch(BANNED)
      if (f.startsWith(FOLDER)) expect(text, f).not.toMatch(/document\.createElement|appendChild|innerHTML|<button/)
    }
  })
})
