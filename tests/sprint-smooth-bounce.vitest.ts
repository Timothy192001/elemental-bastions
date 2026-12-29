// The drawn hips over a sprint, frame by frame, with every layer the player wears: no jolt at a landing or a push-off, the
// same rise as before, and boots that stand exactly where they stood.
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { WALKER } from '../src/bases/walker/index.ts'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import transfer from '../src/features/astra-ref-run-biomechanics-polish/register.ts'
import starts from '../src/features/astra-ref-run-start-turn-brake/register.ts'
import airborne from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import knees from '../src/features/astra-sprint-flight-knee/register.ts'
import realism from '../src/features/astra-sprint-realism-v2/register.ts'
import launch from '../src/features/astra-sprint-start-launch/register.ts'
import footwork from '../src/features/astra-wave5-base-walk-foot-lock/register.ts'
import posture from '../src/features/astra-wave5-sprint-ref-strip-verify/register.ts'
import blend from '../src/features/claude-run-cast-blend/register.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import response from '../src/features/ref-sprint-responsiveness/register.ts'
import { rise } from '../src/features/sprint-smooth-bounce/bounce.ts'
import plugin from '../src/features/sprint-smooth-bounce/register.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { CaptainAnimator, makeCaptainState } from '../src/game/captain.ts'
import { measureBody, MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { makeGraph, type FullGraph } from '../src/game/motion-graph.ts'

const ELS = ['fire', 'water', 'earth', 'air'] as const
type El = (typeof ELS)[number]
const models = {} as Record<El, THREE.Group>
const libs = {} as Record<El, ReturnType<typeof fighter>>

beforeAll(async () => {
  // the real skeleton and skin weights, without the pictures
  const loader = new GLTFLoader().register((parser) => {
    parser.json.materials = parser.json.materials.map(({ name }: { name: string }) => ({ name }))
    return { name: 'geometry-only' }
  })
  for (const el of ELS) {
    const f = readFileSync(`public/models/forge/fighters/${el}.glb`)
    models[el] = (await loader.parseAsync(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer, '')).scene
    libs[el] = fighter(el)
  }
}, 60_000)

type Point = { bone: THREE.Object3D; local: THREE.Vector3; weight: number }[]
const v = new THREE.Vector3()
const lowest = (points: Point[]): number =>
  Math.min(...points.map((point) => point.reduce((y, p) => y + v.copy(p.local).applyMatrix4(p.bone.matrixWorld).y * p.weight, 0)))

interface Case { el?: El; home?: boolean; hz?: number; speed: number | ((t: number) => number); mine?: boolean; turn?: number; on: boolean; seconds?: number; cast?: number; floor?: number }

/** The player's body (or another's) in motion, and what the picture would show of it at every tick. */
function runner({ el = 'fire', home = false, hz = 60, speed, mine = true, turn = 0, on, floor = 0, cast = Infinity }: Case) {
  const dt = 1 / hz
  const scene = new THREE.Scene()
  const holder = new THREE.Group()
  const root = clone(models[el])
  holder.name = home ? 'base-hero-flame' : 'figure'
  holder.position.y = floor
  holder.add(root)
  scene.add(holder, Object.assign(new THREE.Group(), { name: 'outpost' }))
  const ctx = {
    scene, mode: home ? 'city' : 'duel', phase: 'play', paused: false, element: el, camera: new THREE.PerspectiveCamera(),
    hook: () => [], player: () => mine && !home ? holder.position : null,
  } as unknown as FeatureContext
  const animator = new CaptainAnimator(root, [], el)
  const { soles } = animator as unknown as { soles: Point[][] }
  const body = new MotionBody(root, measureBody(root)!.rest, libs[el], makeGraph(libs[el], { seed: 7 }))
  const drive = animator.motion = new MotionDrive(body, el)
  const graph = body.graph as FullGraph & { readonly phase: number; readonly duty: number }
  const s = Object.assign(makeCaptainState(), { alive: true, grounded: true, calm: home, baseY: floor, groundAt: () => floor })
  // in the registry's order: by name, this one after all of the sprint's
  const layers: FeaturePlugin[] = [inertia, transfer, starts, airborne, stride, knees, realism, launch, footwork, posture, blend, polish, response]
  if (on) layers.push(plugin)
  const off = layers.map((l) => l.mount?.(ctx))
  for (const l of layers) l.onModeChange?.(ctx, ctx.mode)
  blend.update?.(ctx, dt)
  const bone = (n: string) => root.getObjectByName(n)!
  const pelvis = bone('pelvis')
  const head = bone('Head')
  const feet = [bone('foot_l'), bone('foot_r')]
  const balls = [bone('ball_l'), bone('ball_r')]
  let yaw = 0
  let time = 0
  return {
    drive, s, holder, graph,
    tick() {
      time += dt
      const pace = typeof speed === 'number' ? speed : speed(time)
      yaw += turn * dt
      holder.position.x += Math.sin(yaw) * pace * dt
      holder.position.z += Math.cos(yaw) * pace * dt
      holder.rotation.y = yaw
      s.speed = pace
      Object.assign(s, { cast: time >= cast && time < cast + dt ? 'Kata_Palm' : null })
      drive.wish(Math.sin(yaw), Math.cos(yaw), pace > 5)
      holder.updateMatrixWorld(true)
      animator.update(dt, s)
      animator.groundBoots(dt, s)
    },
    look() {
      return {
        hips: pelvis.getWorldPosition(new THREE.Vector3()).y - floor,
        head: head.getWorldPosition(new THREE.Vector3()).y - floor,
        phase: graph.phase, state: graph.state as string,
        stands: [graph.legs.stands(0), graph.legs.stands(1)],
        balls: balls.map((b) => b.getWorldPosition(new THREE.Vector3())),
        turns: feet.map((b) => b.getWorldQuaternion(new THREE.Quaternion())),
        soles: soles.map((p) => lowest(p) - floor),
      }
    },
    end() { for (const undo of off.reverse()) undo?.() },
  }
}

function film(c: Case) {
  const r = runner(c)
  const hz = c.hz ?? 60
  const frames: ReturnType<typeof r.look>[] = []
  try {
    const n = (c.seconds ?? 5) * hz
    for (let i = 0; i < n; i++) {
      r.tick()
      if (c.seconds || i >= 2 * hz) frames.push(r.look())
    }
  } finally { r.end() }
  return frames
}

/** What the eye sees of it: the most the hips move in one frame, the hardest change of that, their whole rise (cm). */
function measure(frames: ReturnType<typeof film>) {
  const h = frames.map((f) => f.hips * 100)
  const d = h.slice(1).map((y, i) => y - h[i])
  const jolt = d.slice(1).map((y, i) => Math.abs(y - d[i]))
  const head = frames.map((f) => f.head * 100)
  // up and down again within one stand: the shiver after a landing
  let shiver = 0
  for (let i = 1; i < d.length; i++) if (d[i - 1] < -0.2 && d[i] > 0.2 && frames[i + 2] && d[i + 1] < -0.2) shiver++
  return {
    step: Math.max(...d.map(Math.abs)), jolt: Math.max(...jolt), rise: Math.max(...h) - Math.min(...h), top: Math.max(...h),
    head: Math.max(...head.slice(1).map((y, i) => Math.abs(y - head[i]))), shiver,
    clear: Math.max(...frames.map((f) => Math.min(...f.soles) * 100)), sunk: Math.min(...frames.map((f) => Math.min(...f.soles) * 100)),
  }
}
const said = (o: object) => Object.entries(o).map(([k, n]) => `${k} ${(n as number).toFixed(1)}`).join('  ')

const CASES: [string, Omit<Case, 'on'>][] = [
  ['Base sprint', { home: true, speed: WALKER.speed * WALKER.sprint }],
  ['Match sprint', { speed: 9.74 }],
  ['Match sprint, 30 Hz', { speed: 9.74, hz: 30 }],
  ['Match sprint, 120 Hz', { speed: 9.74, hz: 120 }],
  ['Match, slower', { speed: 6.96 }],
  ['Open road', { speed: 12.88 }],
  ['In a bend', { speed: 9.74, turn: 1.5 }],
  ['On a hill top', { speed: 9.74, floor: 7.3 }],
  ...ELS.slice(1).map((el): [string, Omit<Case, 'on'>] => [`${el}, match sprint`, { el, speed: 9.74 }]),
]

describe('a steady sprint', () => {
  it.each(CASES)('%s: the hips rise and fall without a jolt, over the same boots', (name, c) => {
    const old = film({ ...c, on: false })
    const now = film({ ...c, on: true })
    const [a, b] = [measure(old), measure(now)]
    console.info(`${name}\n   was ${said(a)}\n   now ${said(b)}`)
    // The rise is the same; it is the corners that go. (At 30 frames a second one frame is a seventh of the whole step.)
    const slow = c.hz === 30
    expect(b.step).toBeLessThan(slow ? 6.2 : 4)
    expect(b.step).toBeLessThan(a.step * 0.75)
    expect(b.jolt).toBeLessThan(slow ? 5 : 2.2)
    expect(b.jolt).toBeLessThan(a.jolt * 0.7)
    expect(b.head).toBeLessThan(a.head * 0.75)
    expect(b.shiver).toBe(0)
    expect(b.top).toBeCloseTo(a.top, 0)
    expect(Math.abs(b.rise - a.rise)).toBeLessThan(1.2)
    expect(b.clear).toBeGreaterThan(a.clear - 0.5)
    expect(b.sunk).toBeGreaterThan(-0.1)
    let stood = 0
    now.forEach((f, i) => {
      const o = old[i]
      // the stride, and which boot is down when, are the game's own
      expect(f.phase).toBe(o.phase)
      expect(f.stands).toEqual(o.stands)
      for (const k of [0, 1] as const) {
        expect(f.turns[k].angleTo(o.turns[k])).toBeLessThan(0.002)
        if (!f.stands[k]) continue
        stood++
        expect(Math.hypot(f.balls[k].x - o.balls[k].x, f.balls[k].z - o.balls[k].z)).toBeLessThan(0.0005)
        // (as it leaves the ground it may be a little earlier off it)
        expect(f.balls[k].y - o.balls[k].y).toBeGreaterThan(-0.0005)
        expect(f.balls[k].y - o.balls[k].y).toBeLessThan(0.05)
      }
    })
    expect(stood).toBeGreaterThan(now.length * 0.2)
  })
})

describe('in and out of it', () => {
  it.each([
    ['from a stand up to the sprint and to a stop', { speed: (t: number) => (t < 1 ? 0 : t < 3.5 ? Math.min(9.74, (t - 1) * 18) : Math.max(0, 9.74 - (t - 3.5) * 27)), seconds: 5 }],
    ['at home, a walk into the sprint and back', { home: true, speed: (t: number) => (t < 1 ? 1.6 : t < 3 ? Math.min(7.21, 1.6 + (t - 1) * 12) : Math.max(1.6, 7.21 - (t - 3) * 14)), seconds: 5 }],
    ['a cast out of the sprint', { speed: 9.74, cast: 2.5, seconds: 5 }],
  ] as [string, Omit<Case, 'on'>][])('%s: nothing is harder than it was', (name, c) => {
    const [a, b] = [measure(film({ ...c, on: false })), measure(film({ ...c, on: true }))]
    console.info(`${name}\n   was ${said(a)}\n   now ${said(b)}`)
    expect(b.step).toBeLessThanOrEqual(a.step + 0.05)
    expect(b.jolt).toBeLessThanOrEqual(a.jolt + 0.05)
    expect(b.sunk).toBeGreaterThan(Math.min(a.sunk, 0) - 0.3)
  })

  it.each([
    ['the walk at home', { home: true, speed: 1.6 }],
    ['the walk in a match', { speed: 1.6 }],
    ['a jog', { speed: 3.9 }],
    ['somebody else in a sprint', { speed: 9.74, mine: false }],
  ] as [string, Omit<Case, 'on'>][])('%s is as it was, to the last digit', (_, c) => {
    expect(film({ ...c, on: true, seconds: 2 })).toEqual(film({ ...c, on: false, seconds: 2 }))
  })

  it('puts the game back as it was', () => {
    const { groundBoots } = CaptainAnimator.prototype
    const off = plugin.mount!({} as FeatureContext) as () => void
    expect(CaptainAnimator.prototype.groundBoots).not.toBe(groundBoots)
    off()
    expect(CaptainAnimator.prototype.groundBoots).toBe(groundBoots)
  })
})

it('is one curve without a corner, whatever the stride', () => {
  for (let duty = 0.15; duty < 0.39; duty += 0.01) {
    const N = 2000
    const y = Array.from({ length: N + 2 }, (_, i) => rise(((i % N) / N) * 0.5, duty))
    expect(Math.min(...y)).toBeLessThan(0.001)
    expect(Math.max(...y)).toBeGreaterThan(0.999)
    // no step, and no sudden turn: neither the value nor the slope jumps from one point to the next
    for (let i = 1; i <= N; i++) {
      expect(Math.abs(y[i] - y[i - 1])).toBeLessThan(0.006)
      expect(Math.abs(y[i + 1] - 2 * y[i] + y[i - 1])).toBeLessThan(0.0002)
    }
    // up once and down once
    let turns = 0
    for (let i = 1; i <= N; i++) if ((y[i + 1] - y[i]) * (y[i] - y[i - 1]) < 0) turns++
    expect(turns).toBeLessThanOrEqual(2)
  }
})

it('leaves next to nothing behind a tick', () => {
  // The whole drawn body is stepped, with and without it; windows in which the collector ran are left out.
  const cost = (on: boolean): number => {
    const r = runner({ speed: 9.74, on })
    try {
      for (let i = 0; i < 4000; i++) r.tick()
      const got: number[] = []
      for (let k = 0; k < 60; k++) {
        const from = process.memoryUsage().heapUsed
        for (let i = 0; i < 100; i++) r.tick()
        const b = process.memoryUsage().heapUsed - from
        if (b > 0) got.push(b / 100)
      }
      expect(got.length).toBeGreaterThan(20)
      return got.sort((a, b) => a - b)[got.length >> 1]
    } finally { r.end() }
  }
  const [was, now] = [cost(false), cost(true)]
  console.info(`bytes a tick, body and harness: was ${was.toFixed(0)}, now ${now.toFixed(0)}`)
  expect(now - was).toBeLessThan(600)
}, 60_000)
