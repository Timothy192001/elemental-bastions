// The end of a ride (src/features/ride-landing): the real rules move the fighter (bending-sim.ts), the exported body is posed the
// way the game poses it, `groundBoots` and all, and what a picture would show is measured with the plugin on and off.
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { beforeAll, expect, it } from 'vitest'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import plugin from '../src/features/ride-landing/register.ts'
import { FLOATS, RIDE, Ride } from '../src/features/ride-landing/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { clipAt, frameTime, type BendMoveId } from '../src/game/bending-moves.ts'
import { FIRE_AIR } from '../src/game/bending-fireair-moves.ts'
import { newSim, newWish, stepSim } from '../src/game/bending-sim.ts'
import { SHAPE } from '../src/game/bending-world.ts'
import { CaptainAnimator, makeCaptainState, type CaptainState } from '../src/game/captain.ts'
import { measureBody, MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { makeGraph } from '../src/game/motion-graph.ts'
import { bookFrom, planClip } from '../src/game/motion-plans.ts'

type El = 'air' | 'earth' | 'fire'
const models = {} as Record<El, THREE.Group>
const libs = {} as Record<El, ReturnType<typeof fighter>>
beforeAll(async () => {
  // the real skeleton and skin weights, without the pictures
  const loader = new GLTFLoader().register((parser) => {
    parser.json.materials = parser.json.materials.map(({ name }: { name: string }) => ({ name }))
    return { name: 'geometry-only' }
  })
  for (const el of ['air', 'earth', 'fire'] as const) {
    const f = readFileSync(`public/models/forge/fighters/${el}.glb`)
    models[el] = (await loader.parseAsync(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer, '')).scene
    libs[el] = fighter(el)
  }
}, 60_000)

const put = (on: boolean): (() => void) => (on ? (plugin.mount!({} as FeatureContext) as () => void) : () => {})
const ROLES = { air: ['air.scooter'], earth: ['stone.ride.mount', 'stone.ride.surf', 'stone.ride.dismount'], fire: [] } as const

interface Asked { hz?: number; floor?: number; ahead?: number; hop?: number; hero?: boolean; seconds?: number; at?: (t: number) => Partial<CaptainState> }
interface Tick { t: number; rule: number; on: boolean; hips: number; head: number; soles: number; feet: number[]; turns: number[] }

function play(el: El, id: BendMoveId, on: boolean, { hz = 60, floor = 0, ahead = 0, hop = -1, hero = true, seconds = 4, at }: Asked = {}): Tick[] {
  const off = put(on)
  try {
    const dt = 1 / hz
    const holder = new THREE.Group()
    const root = clone(models[el])
    holder.add(root)
    new THREE.Scene().add(holder)
    const lib = libs[el]
    const animator = new CaptainAnimator(root, [], el)
    const drive = (animator.motion = new MotionDrive(new MotionBody(root, measureBody(root)!.rest, lib, makeGraph(lib, { seed: 7 })), el))
    const s = Object.assign(makeCaptainState(), { alive: true, grounded: true, foeDist: 6, baseY: floor, groundAt: hero ? () => floor : null })
    const sim = newSim(5)
    const [me, foe] = sim.fighters
    me.state.book = { ...me.state.book, ...pick(bookFrom(ROLES[el].map((r) => planClip(lib.get(r)))).book, id) }
    me.body.el = el
    me.body.x = me.body.z = 0
    me.body.yaw = 0
    foe.body.z = 60
    foe.body.x = 0
    const bones = ['pelvis', 'Head', 'foot_l', 'foot_r'].map((n) => root.getObjectByName(n)!)
    const all: THREE.Object3D[] = []
    root.traverse((o) => { if (/^(pelvis|spine|thigh|calf|foot|upperarm|lowerarm|neck|Head)/.test(o.name)) all.push(o) })
    const { soles } = animator as unknown as { soles: { bone: THREE.Object3D; local: THREE.Vector3; weight: number }[][] }
    const v = new THREE.Vector3()
    const lowest = (): number => Math.min(...soles.flat().map((p) => p.reduce((y, k) => y + v.copy(k.local).applyMatrix4(k.bone.matrixWorld).y * k.weight, 0)))
    const show = { clip: '', t: 0, serial: 0, lift: 0, legs: 0 }
    const rows: Tick[] = []
    for (let i = -Math.round(hz * 0.6); i < seconds * hz; i++) {
      const t = i * dt
      const wish = newWish()
      if (i === 0) wish.press = id
      wish.z = t > 0.2 ? ahead : 0
      wish.jump = hop >= 0 && Math.abs(t - hop) < dt / 2
      const was = me.body.z
      stepSim(sim, dt, [wish, newWish()])
      foe.body.z = me.body.z + 60
      foe.body.x = 0
      const st = me.state
      let move: CaptainState['bend'] = null
      if (st.id && st.plan) {
        const c = clipAt(st.plan, st.frame, st.mirrored)
        move = Object.assign(show, { clip: c.clip, t: frameTime(c.frame), serial: st.serial, legs: me.legs })
      }
      holder.position.set(me.body.x, floor + me.body.y, me.body.z)
      holder.rotation.y = me.body.yaw
      Object.assign(s, { bend: move, height: me.body.y, speed: (me.body.z - was) / dt, vy: 0 }, at?.(t))
      drive.wish(0, wish.z)
      holder.updateMatrixWorld(true)
      animator.update(dt, s)
      animator.groundBoots(dt, s)
      if (i < 0) continue
      const y = (o: THREE.Object3D): number => o.getWorldPosition(v).y - floor
      rows.push({ t, rule: me.body.y, on: !!st.id, hips: y(bones[0]), head: y(bones[1]), soles: lowest() - floor, feet: [y(bones[2]), y(bones[3])], turns: all.flatMap((o) => o.quaternion.toArray()) })
      // the state is the game's: it is given back as it was
      expect(s.bend).toBe(move)
      expect(s.height).toBe(me.body.y)
      if (!at) expect(s.grounded).toBe(true)
      expect(s.baseY).toBe(floor)
    }
    return rows
  } finally {
    off()
  }
}
const pick = <T extends object>(o: T, k: keyof T): Partial<T> => ({ [k]: o[k] }) as unknown as Partial<T>
const most = (a: number[]): number => a.reduce((x, y) => Math.max(x, y), -Infinity)
/** the most the hips go down in one tick beyond what the rules take the fighter down (m) */
const pulled = (r: Tick[]): number => most(r.slice(1).map((x, i) => r[i].hips - x.hips - Math.max(0, r[i].rule - x.rule)))
/** how far the soles are off the ground when the rules have just set the fighter down for good (m) */
const hangs = (r: Tick[]): number => r[r.findLastIndex((x) => x.rule > 0.004) + 1].soles

it('is one of the features, and gives everything back', () => {
  expect(plugin.id).toBe('ride-landing')
  const { update, reset } = MotionDrive.prototype
  put(true)()
  expect(MotionDrive.prototype.update).toBe(update)
  expect(MotionDrive.prototype.reset).toBe(reset)
})

it('knows how high the rules carry a ride, and the clips it is played with', () => {
  expect(FLOATS.Air_Glider_Hover).toBe(FIRE_AIR['air-glide'].hold!.up)
  expect(FLOATS.Air_Scooter).toBe(SHAPE.ride.lift)
  for (const name of Object.keys(FLOATS)) expect(libs.air.named(name)?.clip.loop, name).toBe(true)
  expect(libs.earth.named('Stone_Ride_Dismount')?.role).toBe('stone.ride.dismount')
})

it('tells a hop on the Orb from the end of the ride', () => {
  const ride = new Ride()
  const tell = (y: number, serial = 1): void => ride.tell(1 / 60, serial, 0.4, y)
  for (const y of [0, 0.1, 0.3, 0.4, 0.4, 0.9, 1.4, 0.9, 0.41, 0.4]) {
    tell(y)
    expect(ride.falls, `at ${y}`).toBe(false)
  }
  tell(0.38)
  expect(ride.falls).toBe(true)
  let last = 0
  for (const y of [0.3, 0.2, 0.1]) {
    tell(y)
    expect(ride.hidden).toBeLessThan(y)
    last = ride.hidden
  }
  expect(last).toBeLessThan(0.03)
  tell(0)
  expect(ride.touched).toBe(true)
  expect(ride.fall).toBeGreaterThanOrEqual(RIDE.soft)
  tell(0)
  expect(ride.touched).toBe(false)
  expect(ride.falls).toBe(true)
  tell(0, 2)
  expect(ride.falls).toBe(false)
  ride.tell(1 / 60, NaN, undefined, 0)
  expect(ride.falls).toBe(false)
})

const CASES = [
  { el: 'air', id: 'air-glide', was: 0.7, jump: 0.7, most: 0.1 },
  { el: 'air', id: 'air-scooter', was: 0.3, jump: 0.3, most: 0.07 },
  { el: 'earth', id: 'stone-ride', was: 0.28, jump: 0.28, most: 0.12 },
] as const
for (const c of CASES) for (const hz of [30, 60, 120])
  it(`${c.id} at ${hz} Hz ends on the boots, not above them`, () => {
    for (const ahead of [0, 1]) for (const floor of [0, 3.5]) {
      const was = play(c.el, c.id, false, { hz, ahead, floor })
      const now = play(c.el, c.id, true, { hz, ahead, floor })
      const at = `${c.id}, ${hz} Hz, stick ${ahead}, floor ${floor}`
      const cm = (x: number): string => (x * 100).toFixed(0)
      if (!floor) console.log(`${at}: pulled down in a tick ${cm(pulled(was))} -> ${cm(pulled(now))} cm, soles over the ground at the end ${cm(hangs(was))} -> ${cm(hangs(now))} cm`)
      expect(hangs(was), `${at}: before`).toBeGreaterThan(c.was)
      if (!ahead) expect(pulled(was), `${at}: before`).toBeGreaterThan(c.jump)
      expect(pulled(now), at).toBeLessThan(c.most * Math.max(1, 60 / hz))
      expect(hangs(now), at).toBeLessThan(0.03)
      expect(most(now.map((r) => -r.soles)), `${at}: not through the ground`).toBeLessThan(0.02)
      // up to the way down it is the same ride, and the rules never hear of any of this
      const down = now.findLastIndex((r) => r.rule > FLOATS_OF[c.id] * 0.99)
      expect(now.map((r) => r.rule)).toEqual(was.map((r) => r.rule))
      if (c.el === 'air') for (let i = 0; i < down; i++) expect(now[i].turns).toEqual(was[i].turns)
    }
  }, 60_000)
const FLOATS_OF: Record<string, number> = { 'air-glide': 2.6, 'air-scooter': 0.4, 'stone-ride': 0.4 }

it('goes on riding after a hop on the Orb', () => {
  const was = play('air', 'air-scooter', false, { hop: 0.8 })
  const now = play('air', 'air-scooter', true, { hop: 0.8 })
  expect(most(now.map((r) => r.rule))).toBeGreaterThan(0.8)
  const down = now.findLastIndex((r) => r.rule >= 0.4)
  for (let i = 0; i < down; i++) expect(now[i].turns).toEqual(was[i].turns)
  expect(pulled(now)).toBeLessThan(0.1)
})

it('holds for a fighter who is told no ground (far ones)', () => {
  for (const c of CASES) expect(pulled(play(c.el, c.id, true, { hero: false })), c.id).toBeLessThan(0.12)
}, 60_000)

it('gives way to a blow on the way down', () => {
  const at = (t: number): Partial<CaptainState> => (t >= 1.9 ? { staggers: 1, hits: 1, hitSide: 'front', hitWeight: 1.2, staggered: t < 2.5, stunned: t < 2.5, staggerLen: 0.6 } as Partial<CaptainState> : {})
  for (const c of CASES) {
    const now = play(c.el, c.id, true, { at })
    expect(now.every((r) => r.turns.every(Number.isFinite))).toBe(true)
    expect(now[now.length - 1].soles, c.id).toBeLessThan(0.02)
  }
}, 60_000)

it('leaves other moves, a stand, a jog, a sprint and the walk at home exactly as they were', () => {
  for (const [el, id] of [['air', 'air-leap'], ['air', 'air-push'], ['fire', 'fire-hover'], ['earth', 'stone-kick']] as [El, BendMoveId][]) {
    const a = play(el, id, true, { ahead: 1 })
    expect(a, id).toEqual(play(el, id, false, { ahead: 1 }))
  }
  for (const [ahead, calm, sprint] of [[0, false, false], [1, false, false], [1, false, true], [0.35, true, false]] as const) {
    const run = (on: boolean): number[][] => {
      const off = put(on)
      try {
        const h = new TestHero(libs.air, calm)
        return Array.from({ length: 150 }, () => (h.frame(ahead, 0, sprint), h.turns()))
      } finally { off() }
    }
    expect(run(true)).toEqual(run(false))
  }
}, 60_000)

it("adds next to nothing to a tick's garbage", () => {
  const h = new TestHero(libs.air, false)
  h.state.foeDist = 5
  const ground = (): number => 0
  h.state.groundAt = ground
  const show = { clip: 'Air_Scooter', t: 0, serial: 1, lift: 0 }
  let n = 0
  const tick = (): void => {
    const at = n++ % 90
    if (at === 0) show.serial++
    show.t = (at / 60) % 1.6
    const y = at < 20 ? at / 50 : at < 50 ? 0.4 : at < 62 ? 0.4 - (at - 49) / 30 : 0
    h.state.height = Math.max(0, y)
    h.state.bend = at < 75 ? show : null
    h.holder.position.y = h.state.height
    h.drive.wish(0, 0)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
  }
  const median = (): number => {
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 180; i++) tick()
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 180)
    }
    expect(got).toHaveLength(15)
    return got.sort((a, b) => a - b)[7]
  }
  for (let i = 0; i < 9000; i++) tick()
  const was = median()
  const off = put(true)
  for (let i = 0; i < 9000; i++) tick()
  const now = median()
  off()
  console.log(`one ride after another: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(400)
}, 60_000)
