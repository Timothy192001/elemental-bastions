// The sprint that answers at once (src/features/ref-sprint-responsiveness): its rules, and the plugin on the real skeletons,
// clips, walker and dust pool, beside the same hero without it. `npm run test:features`
import { createRequire } from 'node:module'
import * as THREE from 'three'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { BaseWalker, WALKER, noInput, type WalkerInput } from '../src/bases/walker/index.ts'
import { CityStand } from '../src/bases/integration/city-defense/index.ts'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import biomechanics from '../src/features/astra-sprint-biomechanics/register.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { BEATS, PULSE, StepPulse, bakeBeat, type Bus } from '../src/features/ref-sprint-responsiveness/pulse.ts'
import plugin from '../src/features/ref-sprint-responsiveness/register.ts'
import { Boot, Cut, SPRINT, beatOf, hurryUp, loudness, type Run } from '../src/features/ref-sprint-responsiveness/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { AudioBus } from '../src/game/audio.ts'
import { runFacing } from '../src/game/body-physics.ts'
import { FootKicks } from '../src/game/foot-kick-visuals.ts'
import type { KickKind } from '../src/game/foot-kick.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { makeMoveState, stepMove } from '../src/game/move.ts'

interface Gauge { cadence: number; ground: number; reach: number; lift: number; slip: number; lean: number }
const { JOINTS, gauge } = createRequire(import.meta.url)('../tools/shots/loco-stride.cjs') as {
  JOINTS: readonly string[]
  gauge(frames: readonly Record<string, number[]>[], v: number, ball: number, dt?: number): Gauge
}

const DT = 1 / 60
const DEG = 180 / Math.PI
const TOP = WALKER.speed * WALKER.sprint
const FULL = 6.9
type Place = 'Base' | 'Match'

let lib: ReturnType<typeof fighter>
beforeAll(() => {
  lib = fighter('fire')
}, 60_000)

const offs: (() => void)[] = []
afterEach(() => {
  for (const off of offs.splice(0).reverse()) off()
})

/** The player's hero on foot in either place, steered by a stick, with the features that move a runner and maybe this one. */
class Runner {
  readonly hero: TestHero
  readonly scene = new THREE.Scene()
  readonly ctx: FeatureContext
  readonly input: WalkerInput = noInput()
  readonly walker = new BaseWalker({ colliders: [], points: [], onInteract() {} })
  readonly mv = makeMoveState()
  readonly place: Place
  speed = 0
  private readonly intent = { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }

  constructor(place: Place, on: boolean, hook: (name: string) => unknown = () => []) {
    this.place = place
    const home = place === 'Base'
    const h = (this.hero = new TestHero(lib, home))
    if (home) {
      h.holder.name = 'base-hero-flame'
      const yard = new THREE.Group()
      yard.name = 'outpost'
      this.scene.add(yard, h.holder)
    } else {
      const figure = new THREE.Group()
      const ring = new THREE.Group()
      ring.name = 'ring'
      figure.add(h.holder, ring)
      this.scene.add(figure)
    }
    this.ctx = {
      mode: home ? 'city' : 'duel', phase: 'play', scene: this.scene, camera: new THREE.PerspectiveCamera(), element: 'fire',
      player: () => (home ? null : h.holder.position), hook,
    } as unknown as FeatureContext
    for (const f of on ? [inertia, biomechanics, polish, plugin] : [inertia, biomechanics, polish]) {
      const off = f.mount?.(this.ctx)
      if (off) offs.push(off)
    }
  }

  /** The stick to the right and ahead of a camera that looks along +Z; its left is +X. */
  frame(right: number, ahead: number, sprint: boolean, dt = DT): void {
    const { hero, walker, mv, intent } = this
    const { holder, state } = hero
    if (this.place === 'Base') {
      this.input.moveX = right
      this.input.moveY = ahead
      this.input.sprint = sprint
      walker.update(dt, this.input)
      holder.position.set(walker.state.x, 0, walker.state.z)
      holder.rotation.y = walker.state.yaw
      walker.locomotion(state)
      this.speed = walker.state.speed
    } else {
      // as the game steers a fighter (src/game/game.ts)
      const top = sprint ? FULL : 5.2
      intent.wantX = -right * top
      intent.wantZ = ahead * top
      stepMove(mv, intent, dt)
      holder.position.x += mv.vx * dt
      holder.position.z += mv.vz * dt
      const to = runFacing(mv.vx, mv.vz, intent.wantX, intent.wantZ)
      if (to !== null) {
        const d = Math.atan2(Math.sin(to - holder.rotation.y), Math.cos(to - holder.rotation.y)) * (1 - Math.exp(-11 * dt))
        holder.rotation.y += Math.max(-11 * dt, Math.min(11 * dt, d))
      }
      this.speed = state.speed = Math.sqrt(mv.vx * mv.vx + mv.vz * mv.vz)
      hero.drive.wish(-right, ahead, sprint)
    }
    holder.updateMatrixWorld(true)
    hero.drive.follow(holder.matrixWorld.elements, dt)
    hero.drive.update(dt, state)
    holder.updateMatrixWorld(true)
  }

  run(seconds: number, right: number, ahead: number, sprint: boolean, each?: () => void): this {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      this.frame(right, ahead, sprint)
      each?.()
    }
    return this
  }

  /** The trunk's lean to the figure's left (degrees). */
  get bank(): number {
    const t = this.hero.at('neck_01', true).sub(this.hero.at('pelvis', true))
    return Math.atan2(t.x, t.y) * DEG
  }

  get state(): string {
    return this.hero.drive.body.graph.state
  }
}

const without = <T>(what: () => T): T => {
  const out = what()
  for (const off of offs.splice(0).reverse()) off()
  return out
}

describe('the gear', () => {
  it('grows gently out of the walk and breaks into the sprint, never past it, at any frame rate', () => {
    const reach = (hz: number): number => {
      let pace: number = WALKER.speed
      let t = 0
      while (pace < TOP && t < 3) {
        pace = hurryUp(pace, TOP, 1 / hz)
        t += 1 / hz
      }
      expect(pace).toBe(TOP)
      return t
    }
    expect(Math.abs(reach(30) - reach(120))).toBeLessThan(0.05)
    expect(hurryUp(4.5, TOP, DT) - 4.5).toBeGreaterThan(3 * (hurryUp(1.6, TOP, DT) - 1.6))
    expect(hurryUp(TOP + 1, TOP, DT)).toBe(TOP + 1)
  })

  it('in the Base: a relaxed walk as ever, a sprint in under half a second instead of three quarters', () => {
    const time = (on: boolean): { full: number; most: number } => without(() => {
      const r = new Runner('Base', on)
      r.run(1.5, 0, 1, false)
      expect(r.speed).toBeCloseTo(WALKER.speed, 3)
      let full = 0
      let most = 0
      let last = r.speed
      for (let t = 0; t < 1.5; t += DT) {
        r.frame(0, 1, true)
        if (r.speed < TOP * 0.98) full = t + DT
        most = Math.max(most, (r.speed - last) / DT)
        last = r.speed
      }
      expect(r.speed).toBeCloseTo(TOP, 3)
      r.run(1.5, 0, 1, false)
      expect(r.speed).toBeCloseTo(WALKER.speed, 3)
      return { full, most }
    })
    const [was, now] = [time(false), time(true)]
    expect(was.full).toBeGreaterThan(0.7)
    expect(now.full).toBeLessThan(0.5)
    expect(now.full).toBeGreaterThan(0.3)
    expect(now.most).toBeGreaterThan(was.most * 2)
  })

  it('a stick at rest sprints nowhere', () => {
    const r = new Runner('Base', true)
    r.run(0.5, 0, 0, true)
    expect(r.walker.state.pace).toBeLessThanOrEqual(TOP)
    expect(r.speed).toBe(0)
  })
})

describe('a cut', () => {
  const run = (o: Partial<Run>): Run => ({ vx: 0, vz: FULL, wishX: 0, wishZ: 1, yaw: 0, ...o })
  const held = (o: Partial<Run>, s = 0.25, hz = 60): Cut => {
    const c = new Cut()
    for (let i = 0; i < 0.5 * hz; i++) c.step(1 / hz, run({}), true)
    expect(c.still).toBe(true)
    for (let i = 0; i < s * hz; i++) c.step(1 / hz, run(o), true)
    return c
  }

  it('goes into the turn on either side alike, back over the foot on a reversal, not at a walk, and stays within bounds', () => {
    const left = held({ wishX: 1, wishZ: 0 })
    const right = held({ wishX: -1, wishZ: 0 })
    expect(left.x).toBeGreaterThan(0.06)
    expect(left.z).toBeLessThan(-0.06)
    expect(left.twist).toBeGreaterThan(0.1)
    expect(right.x).toBeCloseTo(-left.x, 9)
    expect(right.twist).toBeCloseTo(-left.twist, 9)
    const back = held({ wishZ: -1 })
    expect(back.z).toBeLessThan(-0.12)
    expect(Math.abs(back.twist)).toBeLessThan(1e-9)
    for (const c of [left, right, back]) expect(Math.sqrt(c.x * c.x + c.z * c.z)).toBeLessThanOrEqual(SPRINT.cut.lean)
    const slow = new Cut()
    for (let i = 0; i < 30; i++) slow.step(DT, run({ vz: 1.6, wishX: 1, wishZ: 0 }), true)
    expect(slow.still).toBe(true)
  })

  it('is there within three frames, the same at 30 and 120 a second, and gone on the straight and for any other move', () => {
    expect(held({ wishX: 1, wishZ: 0 }, 0.05).x).toBeGreaterThan(held({ wishX: 1, wishZ: 0 }, 1).x * 0.55)
    expect(Math.abs(held({ wishX: 1, wishZ: 0 }, 0.1, 30).x - held({ wishX: 1, wishZ: 0 }, 0.1, 120).x)).toBeLessThan(0.002)
    for (const on of [true, false]) {
      const c = held({ wishX: 1, wishZ: 0 })
      for (let i = 0; i < 90; i++) c.step(DT, on ? run({}) : run({ wishX: 1, wishZ: 0 }), on)
      expect(c.still).toBe(true)
    }
  })

  it('digs in once', () => {
    const c = held({}, 0.1)
    let digs = 0
    for (let i = 0; i < 20; i++) {
      c.step(DT, run({ wishZ: -1 }), true)
      if (c.dig > 0) digs++
    }
    expect(digs).toBe(1)
  })
})

describe('on the hero', () => {
  /** A second and a half straight on, then the stick thrown over. */
  const throwOver = (place: Place, on: boolean, right: number, ahead: number) => without(() => {
    const r = new Runner(place, on)
    r.run(1.5, 0, 1, true)
    let bank = 0
    const states = new Set<string>()
    let jolt = 0
    let last = r.bank
    r.run(0.7, right, ahead, true, () => {
      const now = r.bank
      if (Math.abs(now) > Math.abs(bank)) bank = now
      jolt = Math.max(jolt, Math.abs(now - last))
      last = now
      states.add(r.state)
    })
    return { bank, states, jolt, digs: plugin.now?.made.digs ?? 0 }
  })

  it.each(['Base', 'Match'] as const)('%s: banks further into a cut, alike on both sides, in one flow', (place) => {
    // The faster stride changes which foot is down at the cut. Compare
    // both directions so the starting lean cancels out.
    const bareLeft = throwOver(place, false, -1, 0)
    const bareRight = throwOver(place, false, 1, 0)
    const left = throwOver(place, true, -1, 0)
    const right = throwOver(place, true, 1, 0)
    expect(left.bank).toBeGreaterThan(bareLeft.bank)
    expect(right.bank).toBeLessThan(bareRight.bank)
    expect((left.bank - right.bank) / 2).toBeGreaterThan((bareLeft.bank - bareRight.bank) / 2 + 2)
    expect(right.bank).toBeGreaterThan(-26)
    expect(left.bank).toBeLessThan(26)
    expect(right.bank).toBeLessThan(-15)
    // (degrees in a sixtieth of a second)
    expect(Math.max(left.jolt, right.jolt)).toBeLessThan(6)
    expect(left.digs).toBe(1)
  })

  it('Base: a reversal is a planted turn, no longer a stop into the idle stance', () => {
    expect(throwOver('Base', false, 0, -1).states).toContain('idle')
    const now = throwOver('Base', true, 0, -1).states
    expect(now).not.toContain('idle')
    expect(now).toContain('pivot')
  })

  it.each(['Base', 'Match'] as const)('%s: a walk and a jog are to the last joint what they were', (place) => {
    const steady = (on: boolean): number[] => without(() => {
      const r = new Runner(place, on)
      const out: number[] = []
      for (const stick of [0.35, 0.6, 1]) r.run(1.5, 0, stick, false, () => out.push(...r.hero.turns()))
      return out
    })
    const [was, now] = [steady(false), steady(true)]
    expect(now.length).toBe(was.length)
    expect(now.reduce((m, x, i) => Math.max(m, Math.abs(x - was[i])), 0)).toBeLessThan(1e-6)
  })

  // (what docs and playbook ask of every change to a runner: metres a stride, toe reach, toe lift, slip, before and after)
  it.each([
    ['Base', 1.6], ['Base', 3.9], ['Base', TOP], ['Match', 1.6], ['Match', 3.9], ['Match', FULL],
  ] as const)('%s at %f m/s: as much ground a stride, as far a reach, as high a lift, and no more slip', (place, v) => {
    const of = (on: boolean): Gauge => without(() => {
      const r = new Runner(place, on)
      const sprint = v > 1.6 && (place === 'Base' || v > 5.2)
      const stick = place === 'Base' ? (sprint ? v / TOP : 1) : v / (sprint ? FULL : 5.2)
      r.run(4, 0, stick, sprint)
      const frames: Record<string, number[]>[] = []
      r.run(4, 0, stick, sprint, () => frames.push(Object.fromEntries(JOINTS.map((n) => [n, r.hero.at(n).toArray()]))))
      expect(r.speed).toBeCloseTo(v, 1)
      return gauge(frames, r.speed, lib.rest.ball, DT)
    })
    const [was, now] = [of(false), of(true)]
    const say = (g: Gauge): string => `${g.ground.toFixed(3)} m, ${g.cadence.toFixed(2)} a second, reach ${(g.reach * 100).toFixed(1)}, lift ${(g.lift * 100).toFixed(1)} cm, slip ${(g.slip * 100).toFixed(1)}%, lean ${g.lean.toFixed(1)}`
    console.log(`${place} ${v.toFixed(2)} m/s: ${say(was)} -> ${say(now)}`)
    expect(now.cadence).toBeLessThan(was.cadence + 0.01)
    expect(now.ground).toBeGreaterThan(was.ground - 0.01)
    expect(Math.abs(now.reach - was.reach)).toBeLessThan(0.01)
    expect(Math.abs(now.lift - was.lift)).toBeLessThan(0.01)
    expect(now.slip).toBeLessThan(was.slip + 0.01)
    expect(Math.abs(now.lean - was.lean)).toBeLessThan(0.5)
  })

  it('leaves hips, legs and feet of a cut alone', () => {
    const [bare, mine] = [false, true].map((on) => without(() => {
      const r = new Runner('Match', on)
      const out: number[] = []
      r.run(1.2, 0, 1, true).run(0.5, 1, 0, true, () => {
        for (const n of ['ball_l', 'ball_r', 'foot_l', 'foot_r']) out.push(...r.hero.at(n).toArray())
      })
      return out
    }))
    // (the polish on top puts the hips a finger's breadth elsewhere under another lean, and solves the legs back)
    mine.forEach((x, i) => expect(Math.abs(x - bare[i])).toBeLessThan(0.012))
  })

  it('gives the pose back to a guard and to a fall', () => {
    const r = new Runner('Match', true)
    r.run(1.2, 0, 1, true).run(0.1, 1, 0, true)
    expect(plugin.now!.cut.still).toBe(false)
    r.hero.state.downT = 0
    r.frame(1, 0, true)
    expect(plugin.now!.cut.still).toBe(true)
  })
})

describe('the feet', () => {
  it('say each landing and each push-off once', () => {
    const b = new Boot()
    // (the sixth lets go while the sole rolls and takes hold on the same spot again)
    const told = ([[1, 0], [0, 0.4], [0, 1], [1, 2], [1, 2], [0, 2], [1, 2.02], [0, 2.1], [0, 3], [1, 4]] as const)
      .map(([down, z]) => b.step(0.08, down === 1, 0, z))
    expect(told).toEqual([0, -1, 0, 1, 0, -1, 0, 0, 0, 1])
  })

  it('beat softly at a walk, firmly at a run, and push off at a sprint', () => {
    expect([beatOf(1, 1.6), beatOf(-1, 1.6), beatOf(1, 3.9), beatOf(-1, 3.9), beatOf(1, 5.1), beatOf(-1, 5.1), beatOf(1, 0.2)])
      .toEqual(['walk', null, 'plant', null, 'plant', 'drive', null])
    expect(loudness('walk', 1.6)).toBeLessThan(0.4 * loudness('drive', FULL))
    for (const v of [0.7, 1.6, 2.6, 3.9, 5.15, FULL, 9.2]) for (const b of BEATS) expect(loudness(b, v)).toBeLessThanOrEqual(1)
  })

  it.each([['Base', 1, false], ['Base', 1, true], ['Match', 1, true]] as const)('%s: go with the drawn boots (stick %s, sprint %s)', (place, stick, sprint) => {
    const r = new Runner(place, true)
    r.run(1.5, 0, stick, sprint)
    const { made } = plugin.now!
    const start = made.down
    const graph = r.hero.drive.body.graph as unknown as { phase: number }
    let cycles = 0
    let last = graph.phase
    let high = 0
    let seen = made.down
    r.run(4, 0, stick, sprint, () => {
      if (graph.phase < last) cycles++
      last = graph.phase
      if (made.down === seen) return
      seen = made.down
      // (a heel first or the ball, whichever the pace has)
      const { ankle, ball } = lib.rest
      high = Math.max(high, Math.min(...['l', 'r'].flatMap((k) => [r.hero.at(`ball_${k}`).y - ball, r.hero.at(`foot_${k}`).y - ankle])))
    })
    // two a stride, whatever the speed: about four a second at a sprint, not one for every stretch of ground
    expect(Math.abs(made.down - start - 2 * cycles)).toBeLessThanOrEqual(2)
    expect(cycles).toBeGreaterThan(3)
    expect(high).toBeLessThan(0.04)
  })
})

describe('the dust', () => {
  const tint = new THREE.Color(0.4, 0.3, 0.2)
  const counted = (k: FootKicks): Partial<Record<KickKind, number>> => ({ ...k.made.kicks })

  it('comes as the boots of the player land and push off, out of the game\'s own pool, and nobody else\'s is touched', () => {
    const r = new Runner('Match', true)
    const pool = new FootKicks(r.scene, true)
    r.run(1, 0, 1, true)
    const meshes = r.scene.children.length
    let way = 0
    let asked = 0
    const at = r.hero.holder.position
    r.run(3, 0, 1, true, () => {
      // the game asks for it at every 0.8 m, at the lower boot
      if ((way += r.speed * DT) < 0.8) return
      way -= 0.8
      asked++
      const [l, q] = [r.hero.at('ball_l'), r.hero.at('ball_r')]
      const low = l.y < q.y ? l : q
      pool.kick('sprint', 'soil', 0.6, low.x, 0, low.z, 0, -1, tint)
    })
    const { made } = plugin.now!.dust
    const kicks = counted(pool)
    expect(asked).toBeGreaterThan(24)
    expect(made.held).toBeGreaterThan(asked - 3)
    expect(made.push).toBeGreaterThan(7)
    expect(Math.abs(made.push - made.plant)).toBeLessThanOrEqual(1)
    expect((kicks.run ?? 0) + (kicks.sprint ?? 0) + (kicks.start ?? 0)).toBeLessThan(asked + 3)
    expect(r.scene.children.length).toBe(meshes)
    // a foe two metres off, one who comes the other way over the same spot, a landing: as the game asked
    const before = counted(pool)
    pool.kick('sprint', 'soil', 0.6, at.x + 2, 0, at.z, 0, -1, tint)
    pool.kick('sprint', 'soil', 0.6, at.x, 0, at.z, 0, 1, tint)
    pool.kick('land', 'soil', 0.6, at.x, 0, at.z, 0, 0, tint)
    expect(counted(pool)).toEqual({ ...before, sprint: before.sprint! + 2, land: 1 })
  })

  it('is the game\'s again once no boot is seen', () => {
    const r = new Runner('Match', true)
    const pool = new FootKicks(r.scene, true)
    r.run(1, 0, 1, true)
    r.hero.state.dodging = true
    r.run(1, 0, 1, true)
    const at = r.hero.holder.position
    pool.kick('run', 'grass', 0.6, at.x, 0, at.z, 0, -1, tint)
    expect(pool.made.kicks.run).toBe(1)
  })

  it('in the Base: a walk is left as it is, a sprint lands lightly and pushes off hard', () => {
    const r = new Runner('Base', true)
    const pool = new FootKicks(r.scene, true)
    pool.mesh.name = 'hero-impact-dust'
    const { made } = plugin.now!
    let seen = 0
    const step = (kind: KickKind) => (): void => {
      if (made.down === seen) return
      seen = made.down
      const [l, q] = [r.hero.at('foot_l'), r.hero.at('foot_r')]
      const low = l.y < q.y ? l : q
      pool.kick(kind, 'soil', 0.5, low.x, 0, low.z, 0, -1, tint)
    }
    r.run(2, 0, 1, false, step('run'))
    expect(plugin.now!.dust.made).toEqual({ plant: 0, push: 0, dig: 0, held: 0 })
    r.run(2.5, 0, 1, true, step('start'))
    const { dust } = plugin.now!
    expect(dust.made.held).toBeGreaterThan(5)
    expect(dust.made.plant).toBe(dust.made.held)
    expect(dust.made.push).toBeGreaterThan(5)
    r.run(0.3, 0, -1, true)
    expect(dust.made.dig).toBe(1)
    expect(pool.made.kicks.pivot).toBe(1)
  })
})

describe('the sound', () => {
  const sound = () => {
    const played: number[] = []
    const ctx = {
      state: 'running', currentTime: 0,
      createBuffer: (_c: number, n: number, rate: number) => ({ duration: n / rate, getChannelData: () => new Float32Array(n) }),
      createBufferSource: () => ({ buffer: null, onended: null, connect: (to: unknown) => to, start: () => undefined }),
      createGain: () => ({ gain: { set value(v: number) { played.push(v) } }, connect: (to: unknown) => to, disconnect() {} }),
    }
    const bus = { muted: false, getContext: () => ctx as unknown as AudioContext, output: () => ({}) as AudioNode, }
    return { played, ctx, bus }
  }

  it('is short, clean and low', () => {
    for (const b of BEATS) for (let take = 0; take < PULSE.takes; take++) {
      const d = bakeBeat(b, take)
      const top = d.reduce((m, x) => Math.max(m, Math.abs(x)), 0)
      expect(top).toBeGreaterThan(0.1)
      expect(top).toBeLessThanOrEqual(1)
      expect(Math.abs(d[d.length - 1])).toBeLessThan(0.01)
      expect(d.length).toBeLessThan(0.15 * 32000)
    }
  })

  it('keeps to its voices, to the mute, and waits for the game\'s sound to open', () => {
    const { played, ctx, bus } = sound()
    const p = new StepPulse(bus as Bus)
    expect(p.play('plant', 1)).toBe(false)
    for (let i = 0; i < 20; i++) p.prepare()
    for (let i = 0; i < 6; i++) p.play('plant', 1)
    expect(played.length).toBe(PULSE.voices)
    expect(Math.max(...played)).toBeLessThanOrEqual(PULSE.gain)
    ctx.currentTime = 1
    bus.muted = true
    expect(p.play('plant', 1)).toBe(false)
    bus.muted = false
    ctx.state = 'suspended'
    expect(p.play('plant', 1)).toBe(false)
  })

  it('plays on the game\'s own bus, found through its hook, and opens no context of its own', () => {
    const made = vi.fn()
    vi.stubGlobal('AudioContext', made)
    try {
      const { bus, ctx } = sound()
      const game = Object.assign(Object.create(AudioBus.prototype) as AudioBus, { muted: false })
      Object.defineProperty(game, 'getContext', { value: bus.getContext })
      Object.defineProperty(game, 'output', { value: bus.output })
      const { getMixer } = AudioBus.prototype
      const r = new Runner('Base', true, (name) => (name === 'audioDebug' ? void game.getMixer() : []))
      expect(AudioBus.prototype.getMixer).toBe(getMixer)
      for (let i = 0; i < 20; i++) plugin.update!(r.ctx, DT)
      const tick = (): void => void (ctx.currentTime += DT)
      r.run(3, 0, 1, false, tick)
      const walked = { ...plugin.now!.pulse!.made }
      expect(walked.walk).toBeGreaterThan(3)
      expect(walked.drive).toBe(0)
      r.run(3, 0, 1, true, tick)
      const { made: ran } = plugin.now!.pulse!
      expect(ran.drive).toBeGreaterThan(6)
      expect(ran.plant).toBeGreaterThan(6)
      expect(ran.dropped).toBe(0)
      expect(made).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('as a guest', () => {
  it('leaves next to nothing behind in a tick', () => {
    const median = (tick: (i: number) => void): number => {
      for (let i = 0; i < 12_000; i++) tick(i)
      return Array.from({ length: 9 }, () => {
        const from = process.memoryUsage().heapUsed
        for (let i = 0; i < 960; i++) tick(i)
        return (process.memoryUsage().heapUsed - from) / 960
      }).sort((x, y) => x - y)[4]
    }
    /** Along at a sprint, straight on or with a cut every half second. */
    const going = (r: Runner, cuts: boolean) => {
      const { drive, state, holder } = r.hero
      const e = holder.matrixWorld.elements
      return (i: number): void => {
        const right = cuts ? (i % 60 < 30 ? 1 : -1) : 0
        e[12] += right * 0.08
        e[14] += 0.08
        drive.wish(right * 0.7, 0.7, true)
        drive.follow(e, DT)
        drive.update(DT, state)
      }
    }
    // the whole body with the other running features on, and with this one as well
    const [bare, whole] = [false, true].map((on) => without(() => {
      const r = new Runner('Match', on)
      r.run(2, 0, 1, true)
      return median(going(r, false))
    }))
    // this feature alone: the library's tick and its write taken out from under it, the boots going up and down
    const { update } = MotionDrive.prototype
    const { write } = MotionBody.prototype
    let own = 0
    const seen = { down: 0, push: 0 }
    try {
      own = without(() => {
        let n = 0
        MotionBody.prototype.write = () => undefined
        MotionDrive.prototype.update = function (this: MotionDrive) {
          const { feet } = (this.body.graph as unknown as { legs: { feet: { held: boolean; x: number }[] } }).legs
          const at = n++ % 36
          feet[0].held = at < 14
          feet[1].held = at > 17 && at < 32
          if (at === 14) feet[0].x += 2
          if (at === 32) feet[1].x += 2
          this.body.write(this.body.graph.pose, 0)
        }
        const r = new Runner('Match', false)
        const off = plugin.mount!(r.ctx)
        if (off) offs.push(off)
        r.hero.drive.update(DT, r.hero.state)
        const pool = new FootKicks(r.scene, true)
        const tick = going(r, true)
        const tint = new THREE.Color(0.4, 0.3, 0.2)
        const e = r.hero.holder.matrixWorld.elements
        const cost = median((i) => {
          tick(i)
          if (i % 7 === 0) pool.kick('sprint', 'soil', 0.6, e[12], 0, e[14], 0, -1, tint)
        })
        seen.down = plugin.now!.made.down
        seen.push = plugin.now!.dust.made.push
        return cost
      })
    } finally {
      MotionDrive.prototype.update = update
      MotionBody.prototype.write = write
    }
    console.log(`ref-sprint-responsiveness: ${Math.round(own)} bytes a tick of its own; ${Math.round(whole)} the whole body with every running feature on, ${Math.round(bare)} without this one`)
    expect(seen.down).toBeGreaterThan(900)
    expect(seen.push).toBeGreaterThan(300)
    expect(own).toBeLessThan(600)
    // (the library and three.js's bones take nearly all of the 6,000 there are: this may not add to it)
    expect(whole - bare).toBeLessThan(600)
  }, 60_000)

  it('puts everything back', () => {
    const held = () => [
      BaseWalker.prototype.update, CityStand.prototype.step, MotionDrive.prototype.update, MotionDrive.prototype.reset, MotionBody.prototype.write,
      FootKicks.prototype.kick, AudioBus.prototype.getMixer,
    ]
    const was = held()
    without(() => new Runner('Match', true).run(0.2, 0, 1, true))
    expect(held()).toEqual(was)
    expect(plugin.now).toBeNull()
  })

  it('uses original words only, and puts nothing on the page', () => {
    const files = import.meta.glob<string>('../src/features/ref-sprint-responsiveness/**/*', { eager: true, query: '?raw', import: 'default' })
    expect(Object.keys(files).length).toBeGreaterThan(4)
    const out = new RegExp(['ava' + 'tar', 'be' + 'nd'].join('|'), 'i')
    for (const [name, text] of Object.entries(files)) {
      expect(text.match(out)?.[0], name).toBeUndefined()
      expect(text, name).not.toMatch(/createElement|innerHTML|new AudioContext/)
    }
  })
})
