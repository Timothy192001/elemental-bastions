// A fighter who circles a foe takes steps: measured on the real skeletons and clips, with the plugin on and off. A foot that is
// not standing has to clear the floor (it used to glide a centimetre over it at the body's own speed), a standing one stays
// where it stands, and nothing else about the stride changes.
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { expect, it } from 'vitest'
import type { FeatureContext } from '../src/features/types.ts'
import plugin from '../src/features/duel-sidestep-footwork/register.ts'
import { STEP, arc } from '../src/features/duel-sidestep-footwork/steps.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { CaptainAnimator, makeCaptainState } from '../src/game/captain.ts'
import { MotionBody, measureBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { makeGraph, type FullGraph } from '../src/game/motion-graph.ts'

const BODIES = ['fire', 'water', 'earth', 'air', 'stone'] as const
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
type Way = (t: number) => { deg: number; v: number }
interface Walk { skim: number; planted: number; slip: number; worst: number; sink: number; jolt: number; turns: number[]; path: number[] }

const put = (on: boolean): (() => void) => (on ? (plugin.mount!({} as FeatureContext) as () => void) : () => {})

/** Six seconds along `way` (degrees to the left of where it faces, m/s); the first two are not counted. */
function walk(body: (typeof BODIES)[number], on: boolean, way: Way, { hz = 60, slope = 0, calm = false, guard = false as boolean | ((t: number) => boolean) } = {}): Walk {
  const off = put(on)
  try {
    const lib = libs.get(body)!
    const h = new TestHero(lib, calm)
    const dt = 1 / hz
    const ground = (x: number): number => x * slope
    h.state.groundAt = ground
    const { legs } = h.drive.body.graph as FullGraph
    const last = [0, 1].map(() => ({ x: 0, z: 0, held: false, k: h.at('calf_l'), move: h.at('calf_l') }))
    let [skim, planted, feet, slip, stood, worst, sink, jolt] = [0, 0, 0, 0, 0, 0, 0, 0]
    const path: number[] = []
    for (let i = 0; i < 6 * hz; i++) {
      const { deg, v } = way(i * dt)
      const a = (deg * Math.PI) / 180
      const p = h.holder.position
      p.x += Math.sin(a) * v * dt
      p.z += Math.cos(a) * v * dt
      p.y = ground(p.x)
      h.state.speed = v
      h.state.blocking = typeof guard === 'function' ? guard(i * dt) : guard
      h.drive.wish(v > 0 ? Math.sin(a) : 0, v > 0 ? Math.cos(a) : 0)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, dt)
      h.drive.update(dt, h.state)
      h.holder.updateMatrixWorld(true)
      const balls = [h.at('ball_l'), h.at('ball_r')]
      for (const s of [0, 1] as const) {
        const b = balls[s]
        const l = last[s]
        const speed = Math.hypot(b.x - l.x, b.z - l.z) / dt
        const up = b.y - ground(b.x) - lib.rest.ball
        const held = legs.stands(s)
        const knee = h.at(s ? 'calf_r' : 'calf_l')
        const move = knee.clone().sub(l.k)
        if (i > 2 * hz) {
          feet++
          if (up < 0.02 && speed > 1) skim++
          if (up < 0.02 && speed < 0.5) planted++
          if (held && l.held) {
            slip += speed
            stood++
            worst = Math.max(worst, speed)
          }
          sink = Math.max(sink, -up)
          jolt = Math.max(jolt, move.distanceTo(l.move) / dt / dt)
        }
        Object.assign(l, { x: b.x, z: b.z, held, k: knee, move })
      }
      if (i > 2 * hz) path.push(balls[0].x, balls[0].z, balls[1].x, balls[1].z)
    }
    return { skim: skim / feet, planted: planted / feet, slip: slip / Math.max(1, stood), worst, sink, jolt, turns: h.turns(), path }
  } finally {
    off()
  }
}
const steady = (deg: number, v: number): Way => () => ({ deg, v })

it('is one of the features', () => {
  expect(plugin.id).toBe('duel-sidestep-footwork')
})

it('a step goes up once and comes down again', () => {
  expect([arc(0), arc(1), arc(-1), arc(2)]).toEqual([0, 0, 0, 0])
  expect(arc(0.5)).toBe(1)
  for (let u = 0.02; u <= STEP.up; u += 0.02) expect(arc(u)).toBeGreaterThan(arc(u - 0.02))
  for (let u = 1 - STEP.down + 0.02; u < 1; u += 0.02) expect(arc(u)).toBeLessThan(arc(u - 0.02))
})

for (const body of BODIES)
  it(`${body}: feet that swing clear the floor, feet that stand stay put`, () => {
    for (const v of [2, 3.9, 5, 6])
      for (const deg of [-90, 90, 120, 180]) {
        const was = walk(body, false, steady(deg, v))
        const now = walk(body, true, steady(deg, v))
        const at = `${body} ${deg} degrees at ${v} m/s`
        // (straight back, and slantwise at a slow pace, most of them were clear already)
        expect(now.skim, `${at}: feet gliding over the floor`).toBeLessThan(was.skim * (deg === 180 ? 1.01 : Math.abs(deg) === 90 ? 0.6 : 0.85))
        expect(now.skim, at).toBeLessThan(0.23)
        expect(now.slip, `${at}: a planted foot`).toBeLessThan(was.slip + 0.005)
        expect(now.worst, `${at}: a planted foot, at the worst`).toBeLessThan(was.worst + 0.02)
        expect(now.sink, `${at}: into the floor`).toBeLessThan(Math.max(0.004, was.sink + 0.002))
        // the steps are as long, as quick and in the same places: they are only higher
        const aside = now.path.reduce((most, x, i) => Math.max(most, Math.abs(x - was.path[i])), 0)
        expect(aside, `${at}: a foot goes elsewhere (m)`).toBeLessThan(0.02)
      }
  }, 60_000)

for (const body of BODIES)
  it(`${body}: with the guard up they step as well, and do not skate`, () => {
    // (a guard slows a fighter down to 1.6 to 2.3 m/s)
    for (const v of [1.6, 2.25])
      for (const deg of [-90, 90, 135, -135, 180]) {
        const was = walk(body, false, steady(deg, v), { guard: true })
        const now = walk(body, true, steady(deg, v), { guard: true })
        const at = `${body} on guard, ${deg} degrees at ${v} m/s`
        const aside = Math.abs(deg) === 90
        expect(now.skim, `${at}: feet gliding over the floor`).toBeLessThan(aside ? was.skim * 0.5 : was.skim)
        expect(now.skim, at).toBeLessThan(aside ? 0.21 : 0.1)
        expect(now.slip, `${at}: a planted foot`).toBeLessThan(was.slip + 0.005)
        expect(now.sink, `${at}: into the floor`).toBeLessThan(0.004)
        expect(now.jolt, `${at}: a knee's jolt`).toBeLessThan(300)
        const off = now.path.reduce((most, x, i) => Math.max(most, Math.abs(x - was.path[i])), 0)
        expect(off, `${at}: a foot goes elsewhere (m)`).toBeLessThan(0.02)
      }
  }, 60_000)

it('goes on when the guard comes up or down in the middle of a step', () => {
  const guard = (t: number): boolean => t % 0.9 < 0.45
  for (const deg of [90, -90, 180])
    for (const hz of [30, 60, 120]) {
      const was = walk('fire', false, steady(deg, 2.25), { guard, hz })
      const now = walk('fire', true, steady(deg, 2.25), { guard, hz })
      const at = `${deg} degrees, ${hz} frames a second`
      expect(now.skim, `${at}: gliding`).toBeLessThan(was.skim * (deg === 180 ? 1.01 : 0.6))
      expect(now.slip, `${at}: slip`).toBeLessThan(was.slip + 0.01)
      expect(now.jolt, `${at}: a knee's jolt`).toBeLessThan(Math.max(was.jolt * 1.35, 650))
    }
}, 60_000)

it('leaves a guard that goes ahead or stands exactly as it was', () => {
  for (const [deg, v] of [[0, 1.6], [0, 2.25], [45, 2.25], [90, 0]] as const)
    expect(walk('fire', true, steady(deg, v), { guard: true }).turns, `${deg} degrees at ${v} m/s`).toEqual(walk('fire', false, steady(deg, v), { guard: true }).turns)
})

it('leaves a run ahead, a slantwise one, a stand and a hero at home exactly as they were', () => {
  for (const [deg, v, calm] of [[0, 1.6, false], [0, 3.9, false], [0, 8.58, false], [45, 5, false], [90, 0, false], [0, 1.6, true], [0, 5.148, true]] as const)
    expect(walk('fire', true, steady(deg, v), { calm }).turns, `${deg} degrees at ${v} m/s`).toEqual(walk('fire', false, steady(deg, v), { calm }).turns)
})

it('holds when the way changes, on a slope and at 30 frames a second', () => {
  const ways: Record<string, Way> = {
    'back and forth': (t) => ({ deg: Math.floor(t / 0.7) % 2 ? 90 : -90, v: 4.5 }),
    'in and out': (t) => ({ deg: Math.floor(t / 0.9) % 2 ? 180 : 0, v: 4.5 }),
    'round and round': (t) => ({ deg: t * 100, v: 5 }),
    'go and stop': (t) => ({ deg: 90, v: t % 1.4 < 0.8 ? 5 : 0 }),
  }
  for (const [name, way] of Object.entries(ways))
    for (const more of [{}, { hz: 30 }, { slope: 0.18 }]) {
      const was = walk('earth', false, way, more)
      const now = walk('earth', true, way, more)
      const at = `${name} ${JSON.stringify(more)}`
      expect(now.turns.every(Number.isFinite), at).toBe(true)
      expect(now.skim, `${at}: gliding`).toBeLessThanOrEqual(was.skim)
      expect(now.slip, `${at}: slip`).toBeLessThan(was.slip + 0.01)
      expect(now.sink, `${at}: sink`).toBeLessThan(was.sink + 0.003)
      expect(now.jolt, `${at}: a knee's jolt`).toBeLessThan(Math.max(was.jolt * 1.35, 650))
    }
}, 60_000)

it('adds next to nothing to a tick\'s garbage', () => {
  const h = new TestHero(libs.get('fire')!, false)
  const dt = 1 / 60
  const tick = (): void => {
    h.holder.position.x += 5 * dt
    h.state.speed = 5
    h.drive.wish(1, 0)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, dt)
    h.drive.update(dt, h.state)
  }
  const median = (): number => {
    const got: number[] = []
    for (let n = 0; got.length < 15 && n < 60; n++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 200; i++) tick()
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 200)
    }
    expect(got).toHaveLength(15)
    return got.sort((a, b) => a - b)[7]
  }
  for (let i = 0; i < 6000; i++) tick()
  const was = median()
  const off = put(true)
  for (let i = 0; i < 6000; i++) tick()
  const now = median()
  off()
  console.log(`sidestep: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(400)
}, 60_000)

it('puts back what it wrapped', () => {
  const { update, write } = MotionBody.prototype
  const { groundBoots } = CaptainAnimator.prototype
  const off = put(true)
  expect(MotionBody.prototype.update).not.toBe(update)
  off()
  expect(MotionBody.prototype.update).toBe(update)
  expect(MotionBody.prototype.write).toBe(write)
  expect(CaptainAnimator.prototype.groundBoots).toBe(groundBoots)
})

it('lifts the feet and not the body, as it is drawn: the game sets the lower boot on the floor last of all', async () => {
  // (the real skin weights and boots, without the pictures)
  const loader = new GLTFLoader().register((parser) => {
    parser.json.materials = parser.json.materials.map(({ name }: { name: string }) => ({ name }))
    return { name: 'geometry-only' }
  })
  const file = readFileSync('public/models/forge/fighters/fire.glb')
  const model = (await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')).scene
  const lib = libs.get('fire')!
  const drawn = (on: boolean, deg: number, v: number): { hips: number[]; balls: number[][] } => {
    const off = put(on)
    try {
      const holder = new THREE.Group()
      const root = clone(model)
      holder.add(root)
      const animator = new CaptainAnimator(root, [], 'fire')
      const drive = (animator.motion = new MotionDrive(new MotionBody(root, measureBody(root)!.rest, lib, makeGraph(lib, { seed: 7 })), 'fire'))
      const state = Object.assign(makeCaptainState(), { alive: true, grounded: true, speed: v, foeDist: 4, groundAt: () => 0 })
      const y = (name: string): number => root.getObjectByName(name)!.matrixWorld.elements[13]
      const a = (deg * Math.PI) / 180
      const [hips, balls]: [number[], number[][]] = [[], []]
      for (let i = 0; i < 240; i++) {
        holder.position.x += (Math.sin(a) * v) / 60
        holder.position.z += (Math.cos(a) * v) / 60
        holder.updateMatrixWorld(true)
        drive.wish(Math.sin(a), Math.cos(a))
        animator.update(1 / 60, state)
        animator.groundBoots(1 / 60, state)
        if (i < 90) continue
        hips.push(y('pelvis'))
        balls.push([y('ball_l'), y('ball_r')])
      }
      return { hips, balls }
    } finally {
      off()
    }
  }
  for (const [deg, v] of [[90, 4.7], [-106, 4.7], [106, 3.3], [180, 5]]) {
    const was = drawn(false, deg, v)
    const now = drawn(true, deg, v)
    const at = `${deg} degrees at ${v} m/s`
    const dip = Math.max(...now.hips.map((y, i) => Math.abs(y - was.hips[i])))
    console.log(at, dip.toFixed(4))
    expect(dip, `${at}: the hips go up or down (m)`).toBeLessThan(0.015)
    let higher = 0
    now.balls.forEach((b, i) => b.forEach((y, k) => {
      expect(y, `${at}: no foot lower than it was, frame ${i}`).toBeGreaterThan(was.balls[i][k] - 0.004)
      if (y > was.balls[i][k] + 0.02) higher++
    }))
    expect(higher / (now.balls.length * 2), `${at}: share of the time a foot is 2 cm higher`).toBeGreaterThan(deg === 180 ? 0.08 : 0.3)
  }
}, 60_000)
