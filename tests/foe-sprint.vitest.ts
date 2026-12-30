// An opponent who runs at you sprints like the player does: measured on the exported fighters' skin and skeletons, with every
// layer of the player's stride mounted, this feature on and off. The player's own body, and every other way of going, stay as
// they were to the last bone, and no way out of the sprint is harder than it was.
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
import plugin from '../src/features/foe-sprint/register.ts'
import { SPRINT, left, settle, stride as share } from '../src/features/foe-sprint/rules.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import response from '../src/features/ref-sprint-responsiveness/register.ts'
import bounce from '../src/features/sprint-smooth-bounce/register.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { CaptainAnimator, makeCaptainState, type CaptainState } from '../src/game/captain.ts'
import { measureBody, MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { makeGraph, type FullGraph } from '../src/game/motion-graph.ts'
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
interface Case { el?: El; hz?: number; mine?: boolean; home?: boolean; on: boolean; slope?: number }

/** A fighter in a duel, the player's own body (`mine`) or their opponent's. */
function body({ el = 'fire', hz = 60, mine = false, home = false, on, slope = 0 }: Case) {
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
  const ground = (_x: number, z: number): number => z * slope
  const s = Object.assign(makeCaptainState(), { alive: true, grounded: true, calm: home, baseY: 0, foeDist: home ? Infinity : 4, groundAt: ground })
  // in the registry's order: by name
  const layers: FeaturePlugin[] = [inertia, transfer, starts, airborne, stride, knees, realism, launch, footwork, posture, blend, sidestep, reversals]
  if (on) layers.push(plugin)
  layers.push(polish, response, bounce)
  const off = layers.map((l) => l.mount?.(ctx))
  for (const l of layers) l.onModeChange?.(ctx, ctx.mode)
  for (const l of layers) l.update?.(ctx, dt)
  const bones = BONES.map((n) => root.getObjectByName(n)!)
  return {
    s, dt, animator, drive, graph, rest: moved.rest, bones,
    /** one tick at `v` m/s, `deg` degrees off the way it faces; `wish` 0: the stick is let go */
    tick(v: number, deg = 0, wish = 1) {
      const a = deg / DEG
      holder.position.x += Math.sin(a) * v * dt
      holder.position.z += Math.cos(a) * v * dt
      holder.position.y = ground(0, holder.position.z)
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

/** Four seconds of a steady run, after two to get into it. */
function sprint(v: number, c: Case) {
  const b = body(c)
  try {
    const { dt, rest } = b
    let [skid, steps, air, n, knee, elbow, slip, jolt, was, fell, sunk] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    const last = [0, 1].map((k) => ({ p: b.at(k ? 'ball_r' : 'ball_l'), slow: false, held: false }))
    const from = Math.round(2 / dt)
    for (let i = 0; i < 3 * from; i++) {
      b.tick(v)
      const hips = b.at('pelvis')
      const low: number[] = []
      for (const k of [0, 1] as const) {
        const l = last[k]
        const p = b.at(k ? 'ball_r' : 'ball_l')
        const up = b.up(k ? 'ball_r' : 'ball_l') - rest.ball
        const on = (p.z - l.p.z) / dt
        const ahead = p.z - hips.z
        const held = b.graph.legs.stands(k)
        // a boot low over the floor, ahead of the body, that had slowed down for its landing and shoots on again
        if (up > 0.045 || held) l.slow = false
        else if (ahead > 0.05 && on < v * 0.6) l.slow = true
        if (i > from) {
          if (l.slow && ahead > 0.05 && on > v * 0.6) skid += on * dt * 100
          if (held && !l.held) steps++
          if (held && l.held) slip = Math.max(slip, Math.abs(on) * dt * 100)
        }
        Object.assign(l, { p, held })
        low.push(up)
      }
      const y = b.up('pelvis') * 100
      if (i > from) {
        n++
        if (Math.min(...low) > 0.02) air++
        sunk = Math.min(sunk, Math.min(...low) * 100)
        const [hip, kn] = [b.at('thigh_l'), b.at('calf_l')]
        knee = Math.max(knee, Math.atan2(kn.z - hip.z, hip.y - kn.y) * DEG)
        const e = b.at('lowerarm_l')
        elbow += b.at('upperarm_l').sub(e).angleTo(b.at('hand_l').sub(e)) * DEG
        jolt = Math.max(jolt, Math.abs(y - was - fell))
      }
      fell = y - was
      was = y
    }
    return { skid: skid / steps, steps, air: air / n, knee, elbow: elbow / n, slip, jolt, sunk }
  } finally {
    b.end()
  }
}

describe('an opponent who runs at you', () => {
  it.each(ELS)('%s: is in the air between steps, drives the knees and lands each boot once', (el) => {
    for (const v of [5.2, 6.5, 9]) {
      const was = sprint(v, { el, on: false })
      const now = sprint(v, { el, on: true })
      const you = sprint(v, { el, on: true, mine: true })
      const at = `${el} at ${v} m/s`
      console.info(`${at}: skid ${was.skid.toFixed(0)} -> ${now.skid.toFixed(0)} cm a step, in the air ${(was.air * 100).toFixed(0)} -> ${(now.air * 100).toFixed(0)}% (you ${(you.air * 100).toFixed(0)}%), knee ${was.knee.toFixed(0)} -> ${now.knee.toFixed(0)}, jolt ${was.jolt.toFixed(1)} -> ${now.jolt.toFixed(1)} cm, slip ${was.slip.toFixed(1)} -> ${now.slip.toFixed(1)}`)
      expect(now.skid, `${at}: a boot shoots on over the floor (cm)`).toBeLessThan(1)
      expect(now.air, `${at}: both boots off the ground`).toBeGreaterThan(Math.max(0.45, was.air * 1.5))
      expect(Math.abs(now.air - you.air), `${at}: ... as long as yours`).toBeLessThan(0.1)
      expect(now.knee, `${at}: knee drive`).toBeGreaterThan(88)
      expect(Math.abs(now.knee - you.knee)).toBeLessThan(3)
      expect(Math.abs(now.elbow - 90), `${at}: elbows`).toBeLessThan(8)
      expect(now.slip, `${at}: a boot that stands moves (cm a tick)`).toBeLessThan(0.3)
      expect(now.jolt, `${at}: hips`).toBeLessThan(was.jolt)
      expect(now.sunk).toBeGreaterThan(Math.min(-0.5, was.sunk - 0.5))
      // (the stride is the game's own: as many steps, over the same ground)
      expect(now.steps).toBe(was.steps)
    }
  }, 60_000)

  it.each([['30 frames a second', { hz: 30 }], ['120 frames a second', { hz: 120 }], ['uphill', { slope: 0.05 }], ['downhill', { slope: -0.05 }]] as [string, Partial<Case>][])('holds at %s', (_, more) => {
    const was = sprint(8.8, { ...more, on: false })
    const now = sprint(8.8, { ...more, on: true })
    expect(now.skid).toBeLessThan(2)
    expect(now.air).toBeGreaterThan(was.air)
    expect(now.slip).toBeLessThan(was.slip + 0.5)
    expect(now.steps).toBe(was.steps)
  }, 60_000)
})

it('a body drawn as small as the crowd, whose soles nobody brings to the floor, does not shiver', () => {
  const b = body({ on: true })
  try {
    b.animator.lite = true
    let [was, fell, jolt, turns] = [0, 0, 0, 0]
    for (let i = 0; i < 240; i++) {
      // (the game does not work out where its bones are before it is drawn)
      b.tick(7.5)
      const y = b.up('pelvis') * 100
      const step = y - was
      if (i > 90) {
        jolt = Math.max(jolt, Math.abs(step - fell))
        if (step * fell < 0) turns++
      }
      fell = step
      was = y
    }
    expect(jolt).toBeLessThan(8)
    // up and down twice a stride, and no more often
    expect(turns).toBeLessThan(40)
  } finally {
    b.end()
  }
})

const LIMBS = ['thigh_l', 'calf_l', 'thigh_r', 'calf_r', 'upperarm_l', 'lowerarm_l', 'upperarm_r', 'lowerarm_r']
/** What ends the run: the speed `t` seconds later, and what the game says of the body. */
const ENDS: Record<string, (s: CaptainState, t: number, first: boolean) => number> = {
  'a stop': (_s, t) => 9 - 27 * t,
  'a cast': (s, t, first) => { s.cast = first ? 'Kata_Palm' : ''; return 9 - 20 * t },
  'a blow': (s, t) => { Object.assign(s, { comboStep: t < 0.46 ? 0 : -1, comboT: Math.min(t, 0.46), comboDur: 0.46 }); return 9 - 20 * t },
  'a guard': (s, t) => { s.blocking = true; return Math.max(2.5, 9 - 27 * t) },
  'a dodge': (s, t, first) => { Object.assign(s, { dodged: first, dodging: t < 0.3, dodgeDur: 0.3, dodgeX: 1, dodgeZ: 0 }); return 6 },
  'being thrown back': (s, t, first) => {
    if (first) Object.assign(s, { hits: s.hits + 1, staggers: s.staggers + 1, staggerLen: 0.4 })
    s.staggered = t < 0.4
    return 9 - 40 * t
  },
}
/** The hardest turn of a limb (degrees) and the hardest jolt of the hips (cm) in one tick, wherever in the stride it ends. */
function ending(name: string, on: boolean) {
  let [limb, hips] = [0, 0]
  for (let k = 0; k < 8; k++) {
    const b = body({ on })
    try {
      const from = 90 + k * 4
      const parts = LIMBS.map((n) => b.bones[BONES.indexOf(n as never)])
      const last = parts.map((p) => p.quaternion.clone())
      let [was, fell] = [0, 0]
      for (let i = 0; i < from + 40; i++) {
        const t = (i - from) * b.dt
        b.tick(t < 0 ? 9 : Math.max(0, ENDS[name](b.s, t, i === from)), 0, name === 'a stop' && t >= 0 ? 0 : 1)
        const y = b.up('pelvis') * 100
        if (t >= 0) {
          parts.forEach((p, j) => { limb = Math.max(limb, p.quaternion.angleTo(last[j]) * DEG) })
          hips = Math.max(hips, Math.abs(y - was - fell))
        }
        fell = y - was
        was = y
        parts.forEach((p, j) => last[j].copy(p.quaternion))
      }
    } finally {
      b.end()
    }
  }
  return { limb, hips }
}

it.each(Object.keys(ENDS))('%s out of the sprint is no harder than it was', (name) => {
  const [was, now] = [ending(name, false), ending(name, true)]
  console.info(`${name}: limbs ${was.limb.toFixed(0)} -> ${now.limb.toFixed(0)} degrees a tick, hips ${was.hips.toFixed(1)} -> ${now.hips.toFixed(1)} cm`)
  expect(now.limb).toBeLessThan(was.limb + 5)
  expect(now.hips).toBeLessThan(was.hips + 1.5)
}, 60_000)

it('leaves the player, the hero at home and every other way of going exactly as they were', () => {
  const film = (c: Case, v: (t: number) => number, deg: number): number[] => {
    const b = body(c)
    try {
      const out: number[] = []
      for (let i = 0; i < 150; i++) {
        b.tick(v(i * b.dt), deg)
        if (i % 5 === 0) for (const o of b.bones) out.push(...o.quaternion.toArray(), ...o.getWorldPosition(V).toArray())
      }
      return out
    } finally {
      b.end()
    }
  }
  const steady = (v: number) => () => v
  const cases: [string, Omit<Case, 'on'>, (t: number) => number, number][] = [
    ['your own sprint', { mine: true }, steady(9.7), 0],
    ['your own start and stop', { mine: true }, (t) => (t < 1.5 ? Math.min(9.7, t * 18) : Math.max(0, 9.7 - (t - 1.5) * 27)), 0],
    ['the walk at home', { home: true }, steady(1.6), 0],
    ['the sprint at home', { home: true }, steady(7.2), 0],
    ['an opponent who stands', {}, steady(0), 0],
    ['... walks', {}, steady(1.6), 0],
    ['... jogs', {}, steady(3.9), 0],
    ['... runs on a slant', {}, steady(6), 45],
    ['... goes sideways', {}, steady(5), 90],
    ['... backs off', {}, steady(5), 180],
  ]
  for (const [name, c, v, deg] of cases) expect(film({ ...c, on: true }, v, deg), name).toEqual(film({ ...c, on: false }, v, deg))
}, 60_000)

it('comes in with speed, straight ahead, and runs out in a moment', () => {
  expect(plugin.id).toBe('foe-sprint')
  expect([share(3.9, 1), share(5.2, 1), share(9, 0.7), share(9, -1)]).toEqual([0, 1, 0, 0])
  let k = 0
  for (let t = 0; t < 0.31; t += 1 / 60) k = settle(k, true, 1 / 60)
  expect(k).toBe(1)
  for (let t = 0; t < SPRINT.leave + 0.02; t += 1 / 60) k = settle(k, false, 1 / 60)
  expect(k).toBe(0)
  expect([left(0), left(SPRINT.rest), left(1)]).toEqual([1, 0, 0])
  for (let t = 0.01; t < SPRINT.rest; t += 0.01) expect(left(t)).toBeLessThan(left(t - 0.01))
})

it('leaves next to nothing behind a tick', () => {
  // Runs, blows and guards in turn; windows in which the collector ran are left out.
  const cost = (on: boolean): number => {
    const b = body({ on })
    try {
      let i = 0
      const tick = (): void => {
        const t = (i++ % 180) / 60
        b.s.blocking = t > 2.6 && t < 2.8
        b.s.comboStep = t > 2 && t < 2.46 ? 0 : -1
        b.s.comboT = b.s.comboStep < 0 ? 0 : t - 2
        b.tick(9)
      }
      for (let k = 0; k < 4000; k++) tick()
      const got: number[] = []
      for (let k = 0; k < 60; k++) {
        const from = process.memoryUsage().heapUsed
        for (let j = 0; j < 180; j++) tick()
        const bytes = process.memoryUsage().heapUsed - from
        if (bytes > 0) got.push(bytes / 180)
      }
      expect(got.length).toBeGreaterThan(20)
      return got.sort((x, y) => x - y)[got.length >> 1]
    } finally {
      b.end()
    }
  }
  const [was, now] = [cost(false), cost(true)]
  console.info(`bytes a tick, body and harness: was ${was.toFixed(0)}, now ${now.toFixed(0)}`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(1500)
}, 60_000)

it('puts back what it wrapped', () => {
  const { update, reset } = MotionDrive.prototype
  const { write } = MotionBody.prototype
  const { groundBoots } = CaptainAnimator.prototype
  const off = plugin.mount!({} as FeatureContext) as () => void
  plugin.onModeChange!({} as FeatureContext, 'duel')
  expect(MotionDrive.prototype.update).not.toBe(update)
  off()
  expect(MotionDrive.prototype.update).toBe(update)
  expect(MotionDrive.prototype.reset).toBe(reset)
  expect(MotionBody.prototype.write).toBe(write)
  expect(CaptainAnimator.prototype.groundBoots).toBe(groundBoots)
})
