// Boots on the slab (src/features/slab-ride-footing): the real rules move the fighter (bending-sim.ts), the game's own visuals lay the
// slab, the exported body is posed as the game poses it, and how the boots stand on that slab is measured with the plugin on and off.
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { afterEach, beforeAll, expect, it } from 'vitest'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { carry, Deck, DECK, deckUnder, Footing } from '../src/features/slab-ride-footing/deck.ts'
import plugin from '../src/features/slab-ride-footing/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { BendEarthVisuals } from '../src/game/bending-earth-visuals.ts'
import type { BendKit } from '../src/game/bending-look.ts'
import { clipAt, frameTime, type BendMoveId } from '../src/game/bending-moves.ts'
import { newSim, newWish, stepSim } from '../src/game/bending-sim.ts'
import { CaptainAnimator, makeCaptainState, type CaptainState } from '../src/game/captain.ts'
import { measureBody, MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { makeGraph } from '../src/game/motion-graph.ts'
import { Legs } from '../src/game/motion-legs.ts'
import { bookFrom, planClip } from '../src/game/motion-plans.ts'
import { surfaceAt } from '../src/game/terrain.ts'

let model: THREE.Group
let lib: ReturnType<typeof fighter>
let looks: BendEarthVisuals
beforeAll(async () => {
  // (textures are painted on a canvas, which node has not: nothing here looks at them)
  const paint: unknown = new Proxy(() => paint, { get: (_, k) => (k === 'data' ? new Uint8ClampedArray(4 * 1024 * 1024) : k === Symbol.toPrimitive ? () => 0 : paint), set: () => true })
  ;(globalThis as { document?: unknown }).document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => paint }), createElementNS: () => ({ style: {} }) }
  THREE.TextureLoader.prototype.load = () => new THREE.Texture<HTMLImageElement>()
  // the real skeleton and skin weights, without the pictures
  const loader = new GLTFLoader().register((parser) => {
    parser.json.materials = parser.json.materials.map(({ name }: { name: string }) => ({ name }))
    return { name: 'geometry-only' }
  })
  const f = readFileSync('public/models/forge/fighters/earth.glb')
  model = (await loader.parseAsync(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer, '')).scene
  lib = fighter('earth')
  const nothing: unknown = new Proxy(() => 0, { get: () => nothing })
  looks = new BendEarthVisuals({ scene: new THREE.Scene(), fx: nothing, smoke: nothing, earth: nothing } as unknown as BendKit)
}, 90_000)

let off = (): void => {}
afterEach(() => { off(); off = () => {} })
const put = (on: boolean): void => { off(); off = on ? (plugin.mount!({} as FeatureContext) as () => void) : () => {} }

interface Asked { hz?: number; turn?: number; hop?: number; hero?: boolean; seconds?: number; id?: BendMoveId; then?: [number, BendMoveId]; at?: (t: number) => Partial<CaptainState> }
interface Tick { t: number; rule: number; clip: string; hips: number; /** each sole's lowest and highest point over the slab, or over the ground when there is none (m) */ soles: [number, number][]; slab: boolean; feet: number[]; spots: number[]; turns: number[] }

/** One move from standing, with the stick forward from 0.2 s on (`turn`: and round at so many radians a second). */
function play(on: boolean, { hz = 60, turn = 0, hop = -1, hero = true, seconds = 2.6, id = 'stone-ride', then, at }: Asked = {}): Tick[] {
  put(on)
  looks.clear()
  const dt = 1 / hz
  const holder = new THREE.Group()
  const root = clone(model)
  holder.add(root)
  new THREE.Scene().add(holder)
  const animator = new CaptainAnimator(root, [], 'earth')
  const drive = (animator.motion = new MotionDrive(new MotionBody(root, measureBody(root)!.rest, lib, makeGraph(lib, { seed: 7 })), 'earth'))
  const s = Object.assign(makeCaptainState(), { alive: true, grounded: true, foeDist: 6 })
  const sim = newSim(5)
  const [me, foe] = sim.fighters
  me.state.book = { ...me.state.book, 'stone-ride': bookFrom(['stone.ride.mount', 'stone.ride.surf', 'stone.ride.dismount', 'earth.stomp'].map((r) => planClip(lib.get(r as 'stone.ride.surf')))).book['stone-ride']! }
  Object.assign(me.body, { el: 'earth', x: 0, z: 0, yaw: 0 })
  const bones = ['pelvis', 'foot_l', 'foot_r', 'ball_l', 'ball_r'].map((n) => root.getObjectByName(n)!)
  const all: THREE.Object3D[] = []
  root.traverse((o) => { if (/^(pelvis|spine|thigh|calf|foot|upperarm|lowerarm|neck|Head)/.test(o.name)) all.push(o) })
  const { soles } = animator as unknown as { soles: { bone: THREE.Object3D; local: THREE.Vector3; weight: number }[][][] }
  const { board } = looks as unknown as { board: { n: number; mesh: THREE.InstancedMesh } }
  const v = new THREE.Vector3()
  const p = new THREE.Vector3()
  const show = { clip: '', t: 0, serial: 0, lift: 0, legs: 0 }
  const rows: Tick[] = []
  const bodies = { part: () => false }
  for (let i = -Math.round(hz * 0.6); i < seconds * hz; i++) {
    const t = i * dt
    const wish = newWish()
    if (i === 0) wish.press = id
    if (then && Math.abs(t - then[0]) < dt / 2) {
      wish.press = then[1]
      me.body.y = 0 // (a simulated duel takes a rider for somebody in the air, whose presses wait; the game does not)
    }
    if (t > 0.2) [wish.x, wish.z] = [Math.sin(turn * (t - 0.2)), Math.cos(turn * (t - 0.2))]
    wish.jump = hop >= 0 && Math.abs(t - hop) < dt / 2
    stepSim(sim, dt, [wish, newWish()])
    Object.assign(foe.body, { x: me.body.x, z: me.body.z + 60 })
    const st = me.state
    let move: CaptainState['bend'] = null
    if (st.id && st.plan) {
      const c = clipAt(st.plan, st.frame, st.mirrored)
      move = Object.assign(show, { clip: c.clip, t: frameTime(c.frame), serial: st.serial, legs: me.legs, lean: me.lean })
    }
    const floor = surfaceAt(me.body.x, me.body.z)
    const ground = hero ? surfaceAt : null
    holder.position.set(me.body.x, floor + me.body.y, me.body.z)
    holder.rotation.y = me.body.yaw
    Object.assign(s, { bend: move, height: me.body.y, vy: 0, baseY: floor, groundAt: ground }, at?.(t))
    drive.wish(wish.x, wish.z)
    holder.updateMatrixWorld(true)
    animator.update(dt, s)
    animator.groundBoots(dt, s)
    // the state is the game's: it is given back as it was
    expect(s.groundAt).toBe(ground)
    expect(s.baseY).toBe(floor)
    expect(s.height).toBe(me.body.y)
    // (as the game does: what is thrown and ridden is drawn once the bodies are posed)
    looks.sync(sim.world.things, bodies, dt, i * dt)
    if (i < 0) continue
    const slab = board.n > 0 && sim.world.things.some((x) => x.kind === 'ride' && x.phase !== 'end')
    const m = board.mesh.instanceMatrix.array
    const top = (x: number, z: number): number => (slab ? m[13] - (m[4] * (x - m[12]) + m[6] * (z - m[14])) / m[5] : surfaceAt(x, z))
    rows.push({
      t, rule: me.body.y, clip: st.id ? show.clip : '', slab, hips: bones[0].getWorldPosition(v).y,
      soles: soles.map((points) => {
        const over = points.map((w) => {
          p.set(0, 0, 0)
          for (const k of w) p.addScaledVector(v.copy(k.local).applyMatrix4(k.bone.matrixWorld), k.weight)
          return p.y - top(p.x, p.z)
        })
        return [Math.min(...over), Math.max(...over)]
      }) as [number, number][],
      feet: [1, 2].map((k) => bones[k].getWorldPosition(v).y),
      // where on the slab the balls of the feet are
      spots: [3, 4].flatMap((k) => { bones[k].getWorldPosition(v); const [x, z, a] = [v.x - me.body.x, v.z - me.body.z, me.body.yaw]; return [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)] }),
      turns: all.flatMap((o) => o.quaternion.toArray()),
    })
  }
  return rows
}
const most = (a: number[]): number => a.reduce((x, y) => Math.max(x, y), -Infinity)
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length
const cm = (x: number): string => (x * 100).toFixed(1)
const standing = (r: Tick[]): Tick[] => r.filter((x) => x.slab && /surf/i.test(x.clip))
/** the hardest change of speed of a joint from one tick to the next, up and down (m) */
const jolt = (a: number[]): number => most(a.slice(2).map((y, i) => Math.abs(y - 2 * a[i + 1] + a[i])))

it('is one of the features, and gives everything back', () => {
  expect(plugin.id).toBe('slab-ride-footing')
  const had = [MotionDrive.prototype.update, MotionDrive.prototype.reset, Legs.prototype.update, BendEarthVisuals.prototype.sync]
  put(true)
  expect(MotionDrive.prototype.update).not.toBe(had[0])
  put(false)
  expect([MotionDrive.prototype.update, MotionDrive.prototype.reset, Legs.prototype.update, BendEarthVisuals.prototype.sync]).toEqual(had)
})

it('reads a tilted slab off its matrix, and says how high it is anywhere on it', () => {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(3, 5, -2), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, 1.1, -0.3, 'YXZ')), new THREE.Vector3(1, 1, 1))
  const deck = new Deck()
  deck.read([...new Array(16).fill(0), ...m.elements], 16, 4.9)
  const foot = new Footing()
  foot.tell(1 / 60, deck, 3, -2, 0.4, () => 4.5, 0, true)
  for (const [a, b] of [[0, 0], [0.5, 0.6], [-0.4, 0.7]]) {
    const p = new THREE.Vector3(a, 0, b).applyMatrix4(m)
    expect(foot.at(p.x, p.z)).toBeCloseTo(p.y, 5)
  }
  // it goes where its rider goes, and below the ground there is no slab
  foot.tell(1 / 60, deck, 13, 8, 0.4, null, 4.5, true)
  expect(foot.at(13, 8)).toBeCloseTo(5, 5)
  expect(foot.at(13, 1e3)).toBeLessThan(6)
  foot.tell(1 / 60, deck, 3, -2, -3, () => 4.5, 0, true)
  expect(foot.at(3, -2)).toBe(4.5)
})

it('lets a rider fall from a slab that breaks, or that the rules put down at once', () => {
  for (const gone of [true, false]) {
    const deck = new Deck()
    const foot = new Footing()
    foot.tell(1 / 60, deck, 0, 0, 0.4, null, 0, true)
    expect(foot.at(0, 0)).toBeCloseTo(0.4, 6)
    expect(foot.falls).toBe(0)
    let last = 0.4
    let ticks = 0
    for (; foot.on && ticks < 100; ticks++) {
      foot.tell(1 / 60, gone ? null : deck, 0, 0, 0, null, 0, false)
      expect(foot.at(0, 0)).toBe(0)
      expect(foot.falls).toBeLessThan(last)
      last = foot.falls
    }
    expect(ticks / 60).toBeGreaterThan(0.2)
    expect(ticks / 60).toBeLessThan(0.35)
    expect(last).toBe(0)
  }
})

it('finds the slab that is under a rider, not one across the court', () => {
  const [a, b, c] = [new Deck(), new Deck(), new Deck()]
  a.x = 5
  b.x = 0.4
  expect(deckUnder([a, b, c], 2, 0, 0)).toBe(b)
  expect(deckUnder([a, b, c], 1, 0, 0)).toBe(null)
  expect(deckUnder([a, b, c], 3, 5 - DECK.near * 0.9, 0)).toBe(a)
})

it('takes the boots along and round with the slab', () => {
  const foot = (): { x: number; z: number; yaw: number; sx: number; sz: number; sa: number } => ({ x: 1, z: 2.5, yaw: 0.3, sx: 1, sz: 2, sa: 0.1 })
  const s = { px: 1, pz: 2, pyaw: 0.2, feet: [foot(), foot()] }
  carry(s, 4, 7, 0.2 + Math.PI / 2)
  for (const f of s.feet) {
    expect(f.x).toBeCloseTo(4.5, 6)
    expect(f.z).toBeCloseTo(7, 6)
    expect(f.yaw).toBeCloseTo(0.3 + Math.PI / 2, 6)
    expect(f.sx).toBeCloseTo(4, 6)
  }
  expect([s.px, s.pz, s.pyaw]).toEqual([4, 7, 0.2 + Math.PI / 2])
})

const RIDES = [['straight on', {}], ['in a turn', { turn: 2.5 }], ['turning the other way', { turn: -2.5 }], ['with a hop', { hop: 0.7 }], ['told no ground', { hero: false, turn: 2 }]] as const
for (const hz of [30, 60, 120]) for (const [name, o] of RIDES)
  it(`${name}, ${hz} Hz: the boots stand on the slab, not in it`, () => {
    const was = play(false, { hz, ...o })
    const now = play(true, { hz, ...o })
    const [a, b] = [standing(was), standing(now)]
    expect(b.length).toBeGreaterThan(hz * 0.4)
    const deep = (r: Tick[]): number => mean(r.flatMap((x) => x.soles.map((q) => -q[0])))
    const late = b.slice(Math.ceil(hz * 0.12))
    if (hz === 60) console.log(`${name}: soles in the slab ${cm(deep(a))} -> ${cm(deep(b))} cm; deepest ${cm(most(b.flatMap((x) => x.soles.map((q) => -q[0]))))}, highest ${cm(most(late.flatMap((x) => x.soles.map((q) => q[0]))))}; hips' hardest jolt ${cm(jolt(was.map((x) => x.hips)))} -> ${cm(jolt(now.map((x) => x.hips)))}, ankles' ${cm(jolt(was.map((x) => x.feet[0])))} -> ${cm(jolt(now.map((x) => x.feet[0])))}`)
    if (o !== RIDES[4][1]) expect(deep(a), 'before').toBeGreaterThan(0.15)
    expect(Math.abs(deep(b))).toBeLessThan(0.03)
    for (const r of late) for (const [low, high] of r.soles) {
      expect(low, `${name} at ${r.t}`).toBeGreaterThan(-0.05)
      expect(low, `${name} at ${r.t}`).toBeLessThan(0.05)
      // flat on it, not on an edge
      expect(high - low, `${name} at ${r.t}`).toBeLessThan(0.09)
    }
    // the rules never hear of it
    expect(now.map((r) => [r.rule, r.clip])).toEqual(was.map((r) => [r.rule, r.clip]))
    expect(now.every((r) => r.turns.every(Number.isFinite))).toBe(true)
  }, 60_000)

it('a boot stays where it stands on the slab', () => {
  const r = standing(play(true, {})).slice(8)
  const slid = most(r.slice(1).flatMap((x, i) => [0, 2].map((k) => Math.hypot(x.spots[k] - r[i].spots[k], x.spots[k + 1] - r[i].spots[k + 1]))))
  console.log(`a boot moves ${cm(slid)} cm a tick on the slab at most`)
  expect(slid).toBeLessThan(0.02)
})

it('a blow in the middle of a ride, and the stomp that can follow it, are no rougher than before', () => {
  const hit = (t: number): Partial<CaptainState> => (t >= 0.8 ? { staggers: 1, hits: 1, hitSide: 'front', hitWeight: 1.2, staggered: t < 1.4, stunned: t < 1.4, staggerLen: 0.6 } as Partial<CaptainState> : {})
  for (const [name, o] of [['a blow', { at: hit }], ['the stomp', { then: [0.9, 'stone-ride'] }]] as [string, Asked][]) {
    const [was, now] = [play(false, o), play(true, o)]
    // (from the blow, or the stomp, to where the ride would have ended: its landing is not what is looked at)
    const of = (all: Tick[]): number[] => ((r) => [jolt(r.map((x) => x.hips)), jolt(r.map((x) => x.feet[0])), jolt(r.map((x) => x.feet[1]))])(all.filter((x) => x.t > 0.75 && x.t < 1.4))
    console.log(`${name}: hardest jolt of hips and ankles ${of(was).map(cm).join(', ')} -> ${of(now).map(cm).join(', ')} cm; clips ${[...new Set(now.map((x) => x.clip))].join(' ')}`)
    if (name === 'the stomp') expect(now.some((x) => /stomp/i.test(x.clip))).toBe(true)
    of(now).forEach((j, i) => expect(j, name).toBeLessThan(Math.max(0.12, of(was)[i] * 1.1)))
    // ... and it all ends as it did
    now[now.length - 1].soles.flat().forEach((y, i) => expect(y, name).toBeCloseTo(was[was.length - 1].soles.flat()[i], 1))
  }
}, 60_000)

it('leaves other moves, a stand, a jog, a sprint and the walk at home exactly as they were', () => {
  for (const id of ['stone-kick', 'splitstone', 'mountain-spikes', 'dodge'] as const) expect(play(true, { id }), id).toEqual(play(false, { id }))
  for (const [ahead, calm, sprint] of [[0, false, false], [1, false, false], [1, false, true], [0.35, true, false]] as const) {
    const run = (on: boolean): number[][] => {
      put(on)
      const h = new TestHero(lib, calm)
      return Array.from({ length: 150 }, () => (h.frame(ahead, 0, sprint), h.turns()))
    }
    expect(run(true)).toEqual(run(false))
  }
}, 60_000)

it("adds next to nothing to a tick's garbage", () => {
  const h = new TestHero(lib, false)
  h.state.foeDist = 5
  const ground = (): number => 0
  h.state.groundAt = ground
  const show = { clip: '', t: 0, serial: 1, lift: 0 }
  const m = new THREE.Matrix4()
  const spot = { x: 0, z: 0 }
  // (the slab alone, without the rocks and the dust that come with it, which are the game's)
  const drawn = Object.assign(Object.create(BendEarthVisuals.prototype), { board: { n: 0, mesh: { instanceMatrix: { array: new Float32Array(64) } } } })
  const { sync, ride } = BendEarthVisuals.prototype as unknown as { sync: unknown; ride: unknown }
  Object.assign(BendEarthVisuals.prototype, {
    sync(this: { ride(v: unknown, t: unknown, dt: number): void }, things: unknown[], _: unknown, dt: number) { this.ride(view, things[0], dt) },
    ride(this: typeof drawn) { m.toArray(this.board.mesh.instanceMatrix.array, 0); this.board.n = 1 },
  })
  const view = { g: 0 }
  const thing = { kind: 'ride', phase: 'live', y: 0.4 }
  const things = [thing]
  let n = 0
  const tick = (): void => {
    const at = n++ % 130
    if (at === 0) show.serial++
    show.clip = at < 30 ? 'Stone_Ride_Mount' : at < 70 ? 'Stone_Ride_Surf' : 'Stone_Ride_Dismount'
    show.t = at < 30 ? at / 38 : at < 70 ? (at - 30) / 60 : (at - 70) / 60
    h.state.height = at < 24 ? 0 : at < 100 ? 0.4 : 0
    h.state.bend = at < 115 ? show : null
    thing.y = h.state.height
    thing.phase = at < 100 ? 'live' : 'end'
    if (at > 30 && at < 70) spot.z += 0.17
    h.holder.position.set(spot.x, h.state.height, spot.z)
    h.drive.wish(0, 0)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
    m.makeRotationZ(0.1).setPosition(spot.x, h.state.height, spot.z)
    drawn.board.n = 0
    drawn.sync(things, null, 1 / 60, 0)
  }
  const median = (): number => {
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 260; i++) tick()
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 260)
    }
    expect(got).toHaveLength(15)
    return got.sort((a, b) => a - b)[7]
  }
  try {
    for (let i = 0; i < 9000; i++) tick()
    const was = median()
    put(true)
    for (let i = 0; i < 9000; i++) tick()
    const now = median()
    put(false)
    console.log(`one ride after another: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
    expect(now).toBeLessThan(6000)
    expect(now - was).toBeLessThan(600)
  } finally {
    Object.assign(BendEarthVisuals.prototype, { sync, ride })
  }
}, 60_000)
