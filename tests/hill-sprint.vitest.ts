// A sprint up and down a hill is the sprint of level ground: measured on the exported fighters' skin and skeletons, with every
// layer of the stride mounted, this feature on and off. On level ground, and at every other way of going, nothing changes.
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { beforeAll, describe, expect, it } from 'vitest'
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
import sidestep from '../src/features/duel-sidestep-footwork/register.ts'
import reversals from '../src/features/fighting-reversals/register.ts'
import foes from '../src/features/foe-sprint/register.ts'
import plugin from '../src/features/hill-sprint/register.ts'
import { HILL, Hill, share } from '../src/features/hill-sprint/rules.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import response from '../src/features/ref-sprint-responsiveness/register.ts'
import bounce from '../src/features/sprint-smooth-bounce/register.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { CaptainAnimator, makeCaptainState, type CaptainState } from '../src/game/captain.ts'
import { measureBody, MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { makeGraph, type FullGraph } from '../src/game/motion-graph.ts'
import { Flight } from '../src/features/astra-sprint-flight-knee/flight.ts'
import { SprintPose } from '../src/features/astra-sprint-realism-v2/pose.ts'
import { Legs } from '../src/game/motion-legs.ts'
import { useMap } from '../src/game/maps.ts'
import { footGround, heightAt } from '../src/game/terrain.ts'
import { BONES } from '../src/game/motion-rig.ts'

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

const V = new THREE.Vector3()
const DEG = 180 / Math.PI
interface Case { el?: El; hz?: number; mine?: boolean; home?: boolean; on: boolean; ground?: (x: number, z: number) => number; feet?: (x: number, z: number) => number; from?: readonly [number, number]; way?: number }

/** A fighter in a duel, the player's own body (`mine`) or their opponent's. */
function body({ el = 'fire', hz = 60, mine = false, home = false, on, ground = () => 0, feet = ground, from = [0, 0], way = 0 }: Case) {
  const dt = 1 / hz
  const scene = new THREE.Scene()
  const holder = new THREE.Group()
  const root = clone(models[el])
  holder.name = home ? 'base-hero-flame' : 'figure'
  holder.add(root)
  scene.add(holder, Object.assign(new THREE.Group(), { name: 'outpost' }))
  const far = { x: 60, y: 0, z: 60 }
  const ctx = {
    scene, mode: home ? 'city' : 'duel', phase: 'play', paused: false, element: el, camera: new THREE.PerspectiveCamera(),
    hook: () => [], player: () => (mine ? holder.position : far),
  } as unknown as FeatureContext
  const animator = new CaptainAnimator(root, [], el)
  const moved = new MotionBody(root, measureBody(root)!.rest, libs[el], makeGraph(libs[el], { seed: 7 }))
  const drive = (animator.motion = new MotionDrive(moved, el))
  const graph = moved.graph as FullGraph
  holder.position.set(from[0], ground(...from), from[1])
  holder.rotation.y = way / DEG
  const s = Object.assign(makeCaptainState(), { alive: true, grounded: true, calm: home, baseY: 0, foeDist: home ? Infinity : 4, groundAt: feet })
  // in the registry's order: by name
  const layers: FeaturePlugin[] = [inertia, transfer, starts, airborne, stride, knees, realism, launch, footwork, posture, blend, sidestep, reversals]
  layers.push(foes, polish)
  if (on) layers.push(plugin)
  layers.push(response, bounce)
  const off = layers.map((l) => l.mount?.(ctx))
  for (const l of layers) l.onModeChange?.(ctx, ctx.mode)
  for (const l of layers) l.update?.(ctx, dt)
  const bones = BONES.map((n) => root.getObjectByName(n)!)
  return {
    s, dt, root: holder, animator, drive, graph, rest: moved.rest, bones,
    /** one tick at `v` m/s, `deg` degrees off the way it faces; `wish` 0: the stick is let go */
    tick(v: number, deg = 0, wish = 1) {
      const a = (way + deg) / DEG
      holder.position.x += Math.sin(a) * v * dt
      holder.position.z += Math.cos(a) * v * dt
      holder.position.y = ground(holder.position.x, holder.position.z)
      s.baseY = holder.position.y
      s.speed = v
      drive.wish(Math.sin(a) * (v > 0 ? wish : 0), Math.cos(a) * (v > 0 ? wish : 0), mine && v > 5)
      holder.updateMatrixWorld(true)
      animator.update(dt, s)
      animator.groundBoots(dt, s)
      holder.updateMatrixWorld(true)
    },
    at: (n: string) => root.getObjectByName(n)!.getWorldPosition(new THREE.Vector3()),
    up: (n: string) => root.getObjectByName(n)!.getWorldPosition(V).y - holder.position.y,
    end() { for (const undo of off.reverse()) undo?.() },
  }
}

/** A steady run, after 1.5 seconds to get into it. Heights are over the ground right under each boot. */
function run(v: number, c: Case, seconds = 2) {
  const b = body(c)
  try {
    const { dt, rest, graph } = b
    const feet = c.feet ?? c.ground ?? (() => 0)
    const o = { knee: 0, back: 180, air: 0, sunk: 0, slip: 0, jolt: 0, jolts: 0, steps: 0 }
    const last = ['ball_l', 'ball_r'].map((n) => ({ n, p: b.at(n), held: false, top: 0 }))
    const parts = ['calf_l', 'calf_r', 'ball_l', 'ball_r']
    let was = parts.map(() => V.clone())
    let went = was
    let n = 0
    const from = Math.round(1.5 / dt)
    for (let i = 0; i < from + seconds / dt; i++) {
      b.tick(v)
      const own = parts.map((p) => b.root.worldToLocal(b.at(p)))
      const go = own.map((p, k) => p.clone().sub(was[k]))
      const low = last.map((l) => {
        const p = b.at(l.n)
        const held = graph.legs.stands(l.n === 'ball_l' ? 0 : 1)
        if (i > from && held && l.held) o.slip = Math.max(o.slip, Math.hypot(p.x - l.p.x, p.z - l.p.z) * 100)
        if (i > from && held && !l.held) o.steps++
        Object.assign(l, { p, held })
        return p.y - feet(p.x, p.z) - rest.ball
      })
      if (i > from) {
        n++
        if (Math.min(...low) > 0.02) o.air++
        o.sunk = Math.min(o.sunk, Math.min(...low) * 100)
        const jolt = Math.max(...go.map((p, k) => p.distanceTo(went[k]) * 100))
        o.jolt = Math.max(o.jolt, jolt)
        o.jolts += jolt
        for (const s of ['l', 'r']) {
          const [hip, kn] = [b.at(`thigh_${s}`), b.at(`calf_${s}`)]
          const w = (c.way ?? 0) / DEG
          const a = Math.atan2((kn.x - hip.x) * Math.sin(w) + (kn.z - hip.z) * Math.cos(w), hip.y - kn.y) * DEG
          o.knee = Math.max(o.knee, a)
          o.back = Math.min(o.back, a)
        }
      }
      was = own
      went = go
    }
    return { ...o, air: o.air / n, jolts: o.jolts / n }
  } finally {
    b.end()
  }
}
/** The hardest jolt of a knee or a boot in one tick (cm), `v` told by the seconds: out of eight places of the stride. */
function hardest(v: (t: number) => number, c: Case, deg = 0): number {
  let most = 0
  for (let k = 0; k < 8; k++) {
    const b = body(c)
    try {
      let was: THREE.Vector3[] = []
      let went: THREE.Vector3[] = []
      for (let i = 0; i < 110 + k * 3; i++) {
        b.tick(v(Math.max(0, i - k * 3) / 60), deg)
        const own = ['calf_l', 'calf_r', 'ball_l', 'ball_r'].map((p) => b.root.worldToLocal(b.at(p)))
        const go = own.map((p, n) => p.clone().sub(was[n] ?? p))
        if (i > 20) go.forEach((p, n) => { most = Math.max(most, p.distanceTo(went[n]) * 100) })
        was = own
        went = go
      }
    } finally {
      b.end()
    }
  }
  return most
}
const told = (o: object): string => Object.entries(o).map(([k, v]) => `${k} ${(v as number).toFixed(k === 'air' ? 2 : 1)}`).join(', ')
const hill = (slope: number) => (_x: number, z: number): number => z * slope

const WHO = [['you', true], ['an opponent', false]] as const

// (first of all, before anything else has been through the same code)
it('leaves next to nothing behind a tick', () => {
  const cost = (on: boolean): number => {
    const b = body({ on, mine: true, ground: hill(0.12) })
    try {
      for (let k = 0; k < 3000; k++) b.tick(9)
      const got: number[] = []
      for (let k = 0; k < 40; k++) {
        const from = process.memoryUsage().heapUsed
        for (let j = 0; j < 120; j++) b.tick(9)
        const bytes = process.memoryUsage().heapUsed - from
        if (bytes > 0) got.push(bytes / 120)
      }
      expect(got.length).toBeGreaterThan(15)
      return got.sort((x, y) => x - y)[got.length >> 1]
    } finally {
      b.end()
    }
  }
  cost(false)
  const [now, was] = [cost(true), cost(false)]
  console.info(`uphill: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
}, 60_000)

describe.each(WHO)('%s, sprinting', (_who, mine) => {
  it.each([['up 1 in 10', 0.1], ['up 1 in 5', 0.2], ['down 1 in 10', -0.1], ['down 1 in 5', -0.2], ['down 3 in 10', -0.3]] as const)('%s: runs as on level ground', (name, slope) => {
    const c = { mine, ground: hill(slope) }
    const [flat, was, now] = [run(9.1, { mine, on: true }), run(9.1, { ...c, on: false }), run(9.1, { ...c, on: true })]
    console.info(`${name}\n  level: ${told(flat)}\n  was: ${told(was)}\n  now: ${told(now)}`)
    expect(Math.abs(now.knee - flat.knee), 'knee drive').toBeLessThan(1.5)
    expect(Math.abs(now.back - flat.back), 'push-off').toBeLessThan(2)
    expect(now.slip, 'a boot that stands moves (cm a tick)').toBeLessThan(0.3)
    expect(now.sunk, 'a boot in the hill (cm)').toBeGreaterThan(-0.5)
    expect(now.jolt).toBeLessThan(was.jolt)
    expect(now.jolts).toBeLessThan(was.jolts * 0.8)
    // (the stride is the game's own)
    expect(now.steps).toBe(was.steps)
  }, 30_000)

  it('goes over the first map as over level ground', () => {
    useMap('kagami-caldera')
    useMap('bastions')
    for (const [x, z, way] of [[-6, -22, 0], [0, -8, 45]] as const) {
      const c = { mine, ground: heightAt, feet: footGround, from: [x, z], way } as const
      const [was, now] = [run(9.1, { ...c, on: false }, 1.5), run(9.1, { ...c, on: true }, 1.5)]
      console.info(`from ${x}, ${z}\n  was: ${told(was)}\n  now: ${told(now)}`)
      expect(now.knee).toBeGreaterThan(92)
      expect(now.slip).toBeLessThan(0.3)
      expect(now.sunk).toBeGreaterThan(Math.min(-1, was.sunk))
      expect(now.jolt).toBeLessThan(was.jolt * 0.8)
    }
  }, 60_000)

  it('as fast as a siege lets them (13 m/s)', () => {
    const flat = run(13, { mine, on: true })
    for (const slope of [0.14, -0.14, -0.2]) {
      const c = { mine, ground: hill(slope) }
      const [was, now] = [run(13, { ...c, on: false }), run(13, { ...c, on: true })]
      console.info(`13 m/s, ${slope}\n  level: ${told(flat)}\n  was: ${told(was)}\n  now: ${told(now)}`)
      expect(Math.abs(now.knee - flat.knee)).toBeLessThan(1.5)
      expect(now.slip).toBeLessThan(0.3)
      expect(now.sunk).toBeGreaterThan(-0.5)
      expect(now.jolts).toBeLessThan(Math.min(flat.jolts * 1.15, was.jolts * 0.75))
    }
  }, 30_000)

  it('at 30 and 120 frames a second', () => {
    for (const hz of [30, 120]) for (const slope of [0.1, -0.2]) {
      const c = { mine, hz, ground: hill(slope) }
      const [was, now] = [run(9.1, { ...c, on: false }), run(9.1, { ...c, on: true })]
      expect(now.slip).toBeLessThan(0.3)
      expect(now.sunk).toBeGreaterThan(-0.5)
      expect(now.jolts, `${hz} Hz, ${slope}`).toBeLessThan(was.jolts)
    }
  }, 30_000)

  it('starts and stops on a hill no harder than before', () => {
    const start = (t: number): number => Math.min(9.1, t * 14)
    const stop = (t: number): number => (t < 1 ? 9.1 : Math.max(0, 9.1 - 27 * (t - 1)))
    for (const slope of [0.2, -0.2]) for (const v of [start, stop]) {
      const c = { mine, ground: hill(slope) }
      expect(hardest(v, { ...c, on: true })).toBeLessThan(hardest(v, { ...c, on: false }) + 0.5)
    }
  }, 60_000)

  it('gives way on a kerb and on ground too steep to run, as before', () => {
    for (const ground of [(_x: number, z: number) => (z % 14 > 7 ? 0.18 : 0), hill(0.45), hill(-0.5)]) {
      const c = { mine, ground }
      const [was, now] = [run(9.1, { ...c, on: false }), run(9.1, { ...c, on: true })]
      expect(now.jolt).toBeLessThan(was.jolt + 0.5)
      expect(now.slip).toBeLessThan(was.slip + 0.3)
      expect(now.sunk).toBeGreaterThan(was.sunk - 0.5)
    }
  }, 30_000)
})

it('leaves level ground and every other way of going exactly as they were', () => {
  const film = (c: Case, v: number, deg: number): number[] => {
    const b = body(c)
    try {
      const out: number[] = []
      for (let i = 0; i < 120; i++) {
        b.tick(v, deg)
        if (i % 5 === 0) for (const o of b.bones) out.push(...o.quaternion.toArray(), ...o.getWorldPosition(V).toArray())
      }
      return out
    } finally {
      b.end()
    }
  }
  const up = hill(0.2)
  const cases: [string, Omit<Case, 'on'>, number, number][] = [
    ['your sprint on level ground', { mine: true }, 9.1, 0],
    ['an opponent\'s', {}, 9.1, 0],
    ['the walk at home', { home: true }, 1.6, 0],
    ['the sprint at home', { home: true }, 7.2, 0],
    ['a walk uphill', { mine: true, ground: up }, 1.6, 0],
    ['standing on a hill', { mine: true, ground: up }, 0, 0],
    ['sideways on a hill', { mine: true, ground: up }, 5, 90],
    ['backing off on a hill', { mine: true, ground: up }, 5, 180],
  ]
  for (const [name, c, v, deg] of cases) expect(film({ ...c, on: true }, v, deg), name).toEqual(film({ ...c, on: false }, v, deg))
}, 60_000)

it('tells whoever comes after the sprint how high the ground is, and leaves nothing behind', () => {
  // (the layers that go round everything from the first mode on are taken off by themselves, in an order of their own)
  const mine = () => [Legs.prototype.update, Flight.prototype.apply, SprintPose.prototype.apply]
  const own = mine()
  const b = body({ on: true, mine: true, ground: hill(0.2) })
  for (let i = 0; i < 120; i++) {
    b.tick(9.1)
    for (const f of b.graph.legs.feet) expect(f.gy).toBeCloseTo((f.z - b.root.position.z) * 0.2, 1)
  }
  b.end()
  mine().forEach((f, i) => expect(f).toBe(own[i]))
})

it('takes only a run straight ahead on a slope that can be run for level ground', () => {
  expect(plugin.id).toBe('hill-sprint')
  expect([share(0.2, 1.6, 1), share(0.2, 9, 1), share(-0.3, 9, 1), share(0.2, 9, 0.7), share(0.2, 9, -1)]).toEqual([0, 1, 1, 0, 0])
  expect([share(HILL.up[1], 9, 1), share(-HILL.down[1], 9, 1)]).toEqual([0, 0])
  const h = new Hill()
  const go = (z: number, y: number): void => h.step(1 / 60, 0, y, z, 0, 0, z + 0.4, 0, z - 0.4)
  for (let i = 0; i < 60; i++) go(i * 0.15, i * 0.03)
  expect(h.rise).toBeCloseTo(0.2, 2)
  expect(h.left).toBeCloseTo(0.08, 2)
  expect(h.right).toBeCloseTo(-0.08, 2)
  // put somewhere else: nothing is known of the ground there
  go(400, 30)
  expect([h.rise, h.level, h.left, h.right]).toEqual([0, 0, 0, 0])
})
