// Run into a cast and on out of it (src/features/claude-run-cast-blend): the fighters' own skeletons and clips through the
// game's own `MotionDrive`, with every feature that shapes the player's stride or arms mounted beside it, as the game does.
// Each scene is played with the feature and without it. `VERBOSE=1` prints what was measured. `npm run test:features`
import { readdirSync, readFileSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { BaseWalker, noInput } from '../src/bases/walker/index.ts'
import heroMotion from '../src/features/astra-hero-motion-v7/register.ts'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import runStart from '../src/features/astra-ref-run-start-turn-brake/register.ts'
import airborne from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import { HandOver } from '../src/features/claude-run-cast-blend/blend.ts'
import plugin, { createRunCastBlend, type RunCastBlend } from '../src/features/claude-run-cast-blend/register.ts'
import { BLEND, freeOfAim, intoTime, kindOf, left, limit, swing } from '../src/features/claude-run-cast-blend/rules.ts'
import breathing from '../src/features/hero-breathing-micro-motion/register.ts'
import telegraph from '../src/features/hero-combat-telegraph-poses/register.ts'
import weight from '../src/features/hero-impact-weight/register.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import responsive from '../src/features/ref-sprint-responsiveness/register.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import type { CaptainState } from '../src/game/captain.ts'
import type { ElementId } from '../src/game/elements.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'
import { FINGER_START } from '../src/game/motion-rig.ts'

const FOLDER = new URL('../src/features/claude-run-cast-blend/', import.meta.url)
const DEG = 180 / Math.PI
const say = (...a: unknown[]): void => {
  if (process.env.VERBOSE) console.log(...a)
}

/** What lays its hand on the player's body in the game, in the order it is mounted. */
const OTHERS: FeaturePlugin[] = [heroMotion, inertia, runStart, airborne, stride, breathing, telegraph, weight, polish, responsive]
type Body = 'stone' | 'earth' | 'water' | 'fire' | 'air'
const BODIES: Body[] = ['stone', 'earth', 'water', 'fire', 'air']
const elementOf = (b: Body): ElementId => (b === 'stone' ? 'earth' : b)
const libs = new Map<Body, ReturnType<typeof fighter>>()
const lib = (b: Body) => {
  let l = libs.get(b)
  if (!l) libs.set(b, (l = fighter(b)))
  return l
}

const offs: (() => void)[] = []
const clean = (): void => {
  for (const off of offs.splice(0).reverse()) off()
}
afterEach(() => {
  clean()
  vi.restoreAllMocks()
})

interface Rig {
  h: TestHero
  mine: RunCastBlend | null
  ctx: FeatureContext
}
function rig(body: Body, home: boolean, mine: RunCastBlend | null, others = OTHERS): Rig {
  const h = new TestHero(lib(body), home)
  h.drive.element = elementOf(body)
  const scene = new THREE.Scene()
  if (home) {
    h.holder.name = 'base-hero-flame'
    scene.add(Object.assign(new THREE.Group(), { name: 'outpost' }))
  }
  scene.add(h.holder)
  const ctx = {
    mode: home ? 'city' : 'duel', phase: 'play', paused: false, scene, camera: new THREE.PerspectiveCamera(), element: elementOf(body),
    player: () => (home ? null : h.holder.position), hook: () => [],
  } as unknown as FeatureContext
  const all = mine ? [...others, mine] : others
  for (const p of all) {
    const off = p.mount?.(ctx)
    if (off) offs.push(off)
  }
  for (const p of all) p.onModeChange?.(ctx, ctx.mode)
  for (const p of all) p.update?.(ctx, 1 / 60)
  return { h, mine, ctx }
}

interface Frame {
  t: number
  state: string
  /** every bone's turn, as it was written */
  turns: Float64Array
  /** hands, balls of the feet in the world, and which of them the legs hold */
  hands: THREE.Vector3[]
  balls: THREE.Vector3[]
  held: boolean[]
  /** how high the hips are (m) */
  high: number
  /** seconds of the clip still to go to its strike (Infinity: no cast) */
  toStrike: number
  /** knees and shoulders: which side is in front, and the hips */
  knees: number
  shoulders: number
  head: THREE.Quaternion
}
const NAMES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r',
  'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r']
function look(h: TestHero, t: number): Frame {
  const graph = h.drive.body.graph as FullGraph
  const turns = new Float64Array(NAMES.length * 4)
  NAMES.forEach((n, i) => h.holder.getObjectByName(n)!.quaternion.toArray(turns as never, i * 4))
  const across = (a: string, b: string): number => {
    const d = h.at(a, true).sub(h.at(b, true))
    return Math.atan2(-d.z, d.x) * DEG
  }
  const { clip } = graph.shown
  return {
    t, state: graph.state, turns,
    hands: [h.at('hand_l'), h.at('hand_r')],
    balls: [h.at('ball_l'), h.at('ball_r')],
    high: h.at('pelvis').y,
    held: [graph.legs.stands(0), graph.legs.stands(1)],
    toStrike: kindOf(graph.state) === 2 && clip && clip.strike > 0 ? clip.strike - graph.shown.t : Infinity,
    knees: h.at('calf_r', true).z - h.at('calf_l', true).z,
    shoulders: across('upperarm_l', 'upperarm_r'),
    head: h.holder.getObjectByName('Head')!.getWorldQuaternion(new THREE.Quaternion()),
  }
}

type Tell = (t: number, s: CaptainState, dt: number) => number
/** One body, `seconds` long: `tell` says how fast it goes and what the game asks of it. */
function play(r: Rig, fps: number, seconds: number, tell: Tell): Frame[] {
  const { h } = r
  const dt = 1 / fps
  const out: Frame[] = []
  const once = { cast: null as CaptainState['cast'], dodging: false }
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    const t = i * dt
    Object.assign(h.state, once)
    const v = tell(t, h.state, dt)
    h.holder.position.z += v * dt
    h.state.speed = v
    h.drive.wish(0, v > 0.2 ? 1 : 0, v > 5)
    tick(h, dt)
    out.push(look(h, t))
  }
  return out
}
function tick(h: TestHero, dt: number): void {
  h.holder.updateMatrixWorld(true)
  h.drive.follow(h.holder.matrixWorld.elements, dt)
  h.drive.update(dt, h.state)
  h.holder.updateMatrixWorld(true)
}

const SPRINT = 6.9
/** A cast out of a sprint and the sprint again: under a light one the legs walk on, a heavy one plants them. */
const cast = (kind: 'light' | 'heavy', at = 1.5): Tell => {
  let v = 0
  return (t, s, dt) => {
    const casting = t >= at && t < at + 0.7
    const goal = casting ? (kind === 'light' ? 3 : 0) : SPRINT
    v += (goal - v) * (1 - Math.exp(-dt / (casting ? 0.12 : 0.09)))
    if (t >= at - 1e-6 && t < at + dt - 1e-6) {
      s.cast = kind === 'light' ? 'Kata_Palm' : 'Kata_GroundWave'
      s.castLead = 0.3
    }
    return v
  }
}
/** At home: a walk, the sprint, and the walk again, by the real walker. */
const home = (r: Rig, from = 1.2, until = 2.8): Tell => {
  const walker = new BaseWalker({ colliders: [], points: [], onInteract() {} })
  const input = { ...noInput(), moveY: 1 }
  return (t, s, dt) => {
    input.sprint = t >= from && t < until
    walker.update(dt, input)
    // (`play` moves the body: put it so that it ends where the walker is)
    r.h.holder.position.set(walker.state.x, 0, walker.state.z - walker.state.speed * dt)
    walker.locomotion(s)
    return walker.state.speed
  }
}

const angle = (a: Float64Array, b: Float64Array, bone: number): number => {
  let d = 0
  for (let k = 0; k < 4; k++) d += a[bone * 4 + k] * b[bone * 4 + k]
  return 2 * Math.acos(Math.min(1, Math.abs(d))) * DEG
}
/** The fastest any of `bones` turned in one frame, in the frames `when` picks (degrees a second). */
function fastest(f: Frame[], fps: number, bones: string[], when: (f: Frame[], i: number) => boolean): number {
  let most = 0
  for (let i = 1; i < f.length; i++) if (when(f, i)) for (const n of bones) most = Math.max(most, angle(f[i - 1].turns, f[i].turns, NAMES.indexOf(n)) * fps)
  return most
}
const changes = (f: Frame[], i: number): boolean => kindOf(f[i - 1].state) + kindOf(f[i].state) === 3
/** The time in which one is under way. */
const after = (seconds: number) => (f: Frame[], i: number): boolean => {
  for (let k = i; k > 0 && f[i].t - f[k].t < seconds; k--) if (changes(f, k)) return true
  return false
}
/** The most the hips rose or fell in the frame of a hand-over (cm). */
const bob = (f: Frame[]): number => Math.max(...f.map((x, i) => (i && changes(f, i) ? Math.abs(x.high - f[i - 1].high) * 100 : 0)))
/** How far the ball of a held foot goes over the ground in frame `i` (cm). */
const slid = (f: Frame[], i: number, k: number): number =>
  f[i].held[k] && f[i - 1].held[k] ? Math.sqrt((f[i].balls[k].x - f[i - 1].balls[k].x) ** 2 + (f[i].balls[k].z - f[i - 1].balls[k].z) ** 2) * 100 : 0
/** ... and in all, for as long as one step stands, at most: how much further with the feature than without it. */
function slidMore(a: Frame[], b: Frame[]): number {
  let most = 0
  for (const k of [0, 1]) for (let i = 1, run = 0; i < b.length; i++) {
    run = b[i].held[k] ? run + slid(b, i, k) - slid(a, i, k) : 0
    most = Math.max(most, run)
  }
  return most
}
const both = <T>(make: (mine: RunCastBlend | null) => T): [T, T] => {
  const without = make(null)
  clean()
  const withIt = make(createRunCastBlend())
  clean()
  return [without, withIt]
}

const ARMS = ['upperarm_l', 'lowerarm_l', 'upperarm_r', 'lowerarm_r', 'clavicle_l', 'clavicle_r']
const LEGS = ['thigh_l', 'calf_l', 'thigh_r', 'calf_r']

describe('hand-overs', () => {
  it.each(BODIES)('%s: a run and a cast flow into each other, at 30, 60 and 120 frames a second', (body) => {
    for (const fps of [30, 60, 120]) for (const kind of ['light', 'heavy'] as const) {
      const [a, b] = both((mine) => play(rig(body, false, mine), fps, 4, cast(kind)))
      expect(b.filter((_, i) => i > 0 && changes(b, i)).length, 'into it and out of it').toBeGreaterThanOrEqual(2)
      const arms = [a, b].map((f) => fastest(f, fps, ARMS, changes))
      const legs = [a, b].map((f) => fastest(f, fps, LEGS, changes))
      const low = Math.min(...b.map((f, i) => Math.min(...f.balls.map((p, k) => Math.min(0, p.y - Math.min(0.01, a[i].balls[k].y))))))
      say(`${body} ${kind} ${fps}: arms ${arms.map(Math.round)}, legs ${legs.map(Math.round)} deg/s; hips ${[a, b].map((f) => bob(f).toFixed(1))} cm; a step slides ${slidMore(a, b).toFixed(2)} cm more; ${(low * 100).toFixed(2)} cm into the ground`)
      // (a sprint's own arms reach 840 deg/s, its shins 2,260)
      expect(arms[1], `${kind} at ${fps}: arms`).toBeLessThan(700)
      expect(arms[0]).toBeGreaterThan(1200)
      expect(legs[1], `${kind} at ${fps}: legs`).toBeLessThanOrEqual(limit(1, SPRINT) * DEG + 1)
      // ... and what was put off does not come all the quicker (an arm is thrown into a cast at up to 2,100 as it is)
      const later = [a, b].map((f) => fastest(f, fps, [...ARMS, ...LEGS], after(0.3)))
      expect(later[1]).toBeLessThan(Math.max(2400, later[0]))
      expect(bob(b), 'the hips do not jump').toBeLessThan(200 / fps)
      expect(slidMore(a, b), `${kind} at ${fps}: feet`).toBeLessThan(3)
      expect(low, 'no foot through the ground').toBeGreaterThan(-0.006)
    }
  }, 60_000)

  it('at home the walk opens into the sprint, and closes again, with nearly no leg that jumps, whenever it is asked for', () => {
    const jumps = [0, 0]
    const most = [0, 0]
    let runs = 0
    for (const body of BODIES) for (let k = 0; k < 8; k++) {
      const [a, b] = both((mine) => {
        const r = rig(body, true, mine)
        return play(r, 60, 3.2, home(r, 1.2 + k * 0.07, 2.4 + k * 0.07))
      })
      runs++
      ;[a, b].forEach((f, j) => {
        for (let i = 60; i < f.length; i++) {
          const v = Math.max(...LEGS.map((n) => angle(f[i - 1].turns, f[i].turns, NAMES.indexOf(n)))) * 60
          most[j] = Math.max(most[j], v)
          if (v > 2000) jumps[j]++
        }
      })
      expect(slidMore(a, b)).toBeLessThan(2)
    }
    say(`home: ${runs} sprints; frames with a leg past 2,000 deg/s ${jumps}; the most ${most.map(Math.round)}`)
    expect(jumps[0]).toBeGreaterThan(20)
    expect(jumps[1]).toBeLessThanOrEqual(jumps[0] * 0.12)
  }, 60_000)

  it('leaves every settled pace exactly as it is', () => {
    for (const body of ['fire', 'stone', 'air'] as const) for (const [at, v] of [[true, 1.6], [true, 5.15], [false, 0], [false, 3], [false, 3.9], [false, 6.9], [false, 9.1]] as const) for (const fps of [30, 60, 120]) {
      const [a, b] = both((mine) => play(rig(body, at, mine), fps, 3, (t) => v * Math.min(1, t)))
      for (let i = Math.round(1.6 * fps); i < a.length; i++) {
        expect(b[i].turns, `${body} ${v} m/s at ${fps}`).toEqual(a[i].turns)
        expect(b[i].high, `${body} ${v} m/s at ${fps}: hips`).toBe(a[i].high)
      }
    }
  }, 60_000)

  it('has the hands where the cast wants them as it strikes', () => {
    for (const body of BODIES) for (const kind of ['light', 'heavy'] as const) {
      const [a, b] = both((mine) => play(rig(body, false, mine), 60, 3, cast(kind)))
      const i = b.reduce((best, f, k) => (Math.abs(f.toStrike) < Math.abs(b[best].toStrike) ? k : best), 0)
      expect(Math.abs(b[i].toStrike)).toBeLessThan(0.04)
      const off = Math.max(...[0, 1].map((k) => b[i].hands[k].distanceTo(a[i].hands[k]))) * 100
      say(`${body} ${kind}: hands ${off.toFixed(2)} cm off at the strike`)
      expect(off).toBeLessThan(0.6)
    }
  }, 30_000)

  it('shows the same picture again when no time has gone by', () => {
    const r = rig('fire', false, createRunCastBlend())
    play(r, 60, 1.55, cast('light'))
    const was = look(r.h, 0)
    tick(r.h, 0)
    const is = look(r.h, 0)
    expect(is.high).toBeCloseTo(was.high, 5)
    for (let b = 0; b < NAMES.length; b++) expect(angle(is.turns, was.turns, b), NAMES[b]).toBeLessThan(0.1)
  })

  it('begins nothing while a dodge, a guard or a blow has the body, and forgets where a match put it down', () => {
    for (const what of ['dodging', 'blocking', 'stunned', 'staggered'] as const) {
      const mine = createRunCastBlend()
      play(rig('fire', false, mine), 60, 2, (t, s, dt) => {
        ;(s as unknown as Record<string, boolean>)[what] = t >= 1.4
        return cast('light')(t, s, dt) || SPRINT
      })
      expect(mine.hand.made.into, what).toBe(0)
      clean()
    }
    const mine = createRunCastBlend()
    const r = rig('fire', false, mine)
    play(r, 60, 1.55, cast('light'))
    expect(mine.hand.made.into).toBe(1)
    r.h.drive.reset()
    const other = play(r, 60, 0.05, () => 0)
    expect(other.length).toBe(3)
    expect(mine.hand.turn).toBe(0)
  })
})

describe('shoulders against the knees', () => {
  it('while a cast has the chest and the legs run on under it, and the head looks where it did', () => {
    for (const body of BODIES) {
      // (casts one after the other out of a held run)
      const [a, b] = both((mine) => play(rig(body, false, mine), 60, 6, (t, s) => {
        if (t > 1 && Math.round(t * 60) % 45 === 0) {
          s.cast = 'Kata_Palm'
          s.castLead = 0.3
        }
        return 3.4
      }))
      const more = b.map((f, i) => f.shoulders - a[i].shoulders)
      let [kk, mm, km, head] = [0, 0, 0, 0]
      b.forEach((f, i) => {
        if (f.t < 1.5 || Math.abs(more[i]) < 1) return
        km += f.knees * more[i]
        kk += f.knees ** 2
        mm += more[i] ** 2
        head = Math.max(head, a[i].head.angleTo(f.head) * DEG)
      })
      const span = Math.max(...more.slice(90)) - Math.min(...more.slice(90))
      say(`${body}: shoulders turn ${span.toFixed(1)} deg more, with the knees ${(km / Math.sqrt(kk * mm)).toFixed(2)}; head ${head.toFixed(2)} deg off`)
      expect(span).toBeGreaterThan(12)
      expect(span).toBeLessThan(26)
      expect(km / Math.sqrt(kk * mm), 'the shoulder over the leg that is back comes forward').toBeLessThan(-0.85)
      expect(head).toBeLessThan(2.5)
    }
  }, 30_000)

  it('not in a run, not in a cast that stands, and not with Reduce Motion', () => {
    const r = rig('fire', false, null, [])
    play(r, 60, 1.1, () => 3.5)
    const { body } = r.h.drive
    expect(Math.abs(look(r.h, 0).knees)).toBeGreaterThan(0.1)
    const hand = new HandOver()
    for (const [state, speed, legs, wanted, turns] of [['move:x', 3.5, 1, true, true], ['loco', 3.5, 0, true, false], ['move:x', 1.2, 1, true, false], ['move:x', 3.5, 0, true, false], ['move:x', 3.5, 1, false, false]] as const) {
      hand.reset()
      Object.assign(body.graph, { state })
      for (let i = 0; i < 20; i++) hand.update(1 / 60, body, speed, legs, true, wanted)
      expect(hand.turn !== 0, `${state} ${speed} ${legs} ${wanted}`).toBe(turns)
    }
  })
})

describe('the numbers', () => {
  it('runs out level at both ends, on time for the strike', () => {
    expect([left(0), left(1), left(2), swing(0), swing(1), swing(3)]).toEqual([1, 0, 0, 0, 0, 0])
    for (let u = 0; u < 1; u += 0.05) expect(left(u + 0.05)).toBeLessThan(left(u))
    expect((swing(1e-4) - swing(0)) / 1e-4).toBeCloseTo(1, 2)
    expect(intoTime(0)).toBe(BLEND.into)
    expect(intoTime(9)).toBe(BLEND.into)
    expect(intoTime(0.17)).toBeCloseTo(0.1)
    expect(intoTime(0.01)).toBe(BLEND.least)
  })
  it('leaves the aim alone round the strike', () => {
    for (let d = -BLEND.aim.gone; d <= BLEND.aim.till; d += 0.01) expect(freeOfAim(0.5 + d, 0.5)).toBe(0)
    expect(freeOfAim(0.2, 0.5)).toBe(1)
    expect(freeOfAim(0.9, 0.5)).toBe(1)
    expect(freeOfAim(0.3, 0)).toBe(1)
  })
  it('knows a run, a cast and the rest; and what no stride does', () => {
    expect(['loco', 'idle', 'start', 'stop', 'pivot'].map(kindOf)).toEqual([1, 1, 1, 1, 1])
    expect(['move:x', 'guard', 'air', 'evade:roll', 'land'].map(kindOf)).toEqual([2, 0, 0, 0, 0])
    expect(limit(0, 9.4) * DEG).toBeGreaterThan(1240)
    expect(limit(1, 5.15) * DEG).toBeGreaterThan(1680)
    expect(limit(1, 9.4) * DEG).toBeGreaterThan(2260)
  })
})

describe('the plugin', () => {
  it('is a plugin the registry takes, and leaves the drive as it found it', () => {
    expect(plugin.id).toBe('claude-run-cast-blend')
    const { update, reset } = MotionDrive.prototype
    rig('fire', false, createRunCastBlend(), [])
    expect(MotionDrive.prototype.update).not.toBe(update)
    clean()
    expect(MotionDrive.prototype.update).toBe(update)
    expect(MotionDrive.prototype.reset).toBe(reset)
  })

  it('touches the player only, and nobody where there is no player', () => {
    const mine = createRunCastBlend()
    const r = rig('fire', false, mine, [])
    const foe = new TestHero(lib('fire'), false)
    foe.holder.position.set(4, 0, 0)
    r.ctx.scene.add(foe.holder)
    const seen = vi.spyOn(mine.hand, 'update')
    for (let i = 0; i < 5; i++) tick(foe, 1 / 60)
    expect(seen).not.toHaveBeenCalled()
    for (let i = 0; i < 5; i++) tick(r.h, 1 / 60)
    expect(seen).toHaveBeenCalledTimes(5)
    // (the foe runs through the player's middle)
    foe.holder.position.copy(r.h.holder.position)
    tick(foe, 1 / 60)
    expect(seen).toHaveBeenCalledTimes(5)
    for (const mode of ['menu', 'visit', 'base']) {
      Object.assign(r.ctx, { mode })
      mine.onModeChange?.(r.ctx, mode)
      tick(r.h, 1 / 60)
    }
    expect(seen).toHaveBeenCalledTimes(5)
  })

  it('switches itself off when something in it goes wrong, and the game goes on', () => {
    const told = vi.spyOn(console, 'error').mockImplementation(() => {})
    const mine = createRunCastBlend()
    const r = rig('fire', false, mine, [])
    vi.spyOn(mine.hand, 'update').mockImplementation(() => {
      throw new Error('no')
    })
    for (let i = 0; i < 3; i++) tick(r.h, 1 / 60)
    expect(told).toHaveBeenCalledTimes(1)
  })

  it('keeps the motion graph and itself under 6,000 bytes a tick, with a cast every 2.5 s of a run', () => {
    const cost = [null, createRunCastBlend()].map((mine) => {
      const { h } = rig('fire', false, mine, [])
      // (the bones are three.js's, and so is what writing them costs)
      h.drive.body.write = () => {}
      let i = 0
      const run = (n: number): void => {
        for (; n > 0; n--, i++) {
          h.state.cast = i % 150 === 0 ? 'Kata_Palm' : null
          h.state.castLead = 0.3
          h.state.speed = 4.5
          h.holder.matrixWorld.elements[14] = h.holder.position.z += 4.5 / 60
          h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
          h.drive.update(1 / 60, h.state)
        }
      }
      h.drive.wish(0, 1, false)
      h.holder.updateMatrixWorld(true)
      h.holder.matrixWorldAutoUpdate = false
      run(9000)
      const left = Array.from({ length: 41 }, () => {
        const before = process.memoryUsage().heapUsed
        run(150)
        return (process.memoryUsage().heapUsed - before) / 150
      }).sort((x, y) => x - y)[20]
      if (mine) expect(mine.hand.made.into).toBeGreaterThan(80)
      clean()
      return left
    })
    say(`bytes a tick: ${cost.map(Math.round)}`)
    expect(cost[1]).toBeLessThan(6000)
    expect(cost[1] - cost[0]).toBeLessThan(500)
  }, 30_000)

  it('uses only names of our own', () => {
    for (const f of readdirSync(FOLDER, { recursive: true, encoding: 'utf8' }).filter((n) => n.includes('.'))) expect(readFileSync(new URL(f, FOLDER), 'utf8').match(BANNED), f).toBeNull()
  })
})
