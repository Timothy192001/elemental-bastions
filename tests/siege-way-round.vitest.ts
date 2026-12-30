// The way round what stands on a siege's field (src/features/siege-way-round): the hero's own movement rules, run at stakes,
// sandbags and boulders with it and without it.
import { afterEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { fixedCircles } from '../src/bases/integration/stage3/ground.ts'
import { Stage3, madeUp } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { buildGroundChunks } from '../src/game/ground-chunks.ts'
import { FieldArmy } from '../src/features/siege-field-army/siege.ts'
import { FIELD_ARMY } from '../src/features/siege-field-army/rules.ts'
import { FieldWorks } from '../src/features/siege-field-works/siege.ts'
import { Trenches } from '../src/features/siege-bf-trench-lines/looks.ts'
import { plan } from '../src/features/siege-bf-trench-lines/plan.ts'
import { STAT } from '../src/game/elements.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { makeMoveState, stepMove, type MoveIntent } from '../src/game/move.ts'
import { resolveCircle, slideVelocity, type Circle } from '../src/game/sim.ts'
import { WORKS, solidsOf } from '../src/features/siege-field-works/rules.ts'
import { createWayRound } from '../src/features/siege-way-round/register.ts'
import { ROUND, Things, WayRound, type Mark } from '../src/features/siege-way-round/rules.ts'

/** A row of stakes across the way at z = 10, as `siege-field-works` lays it. */
const stakes: Circle[] = solidsOf([{ stand: { id: 'a', x: 0, z: 0 }, rows: [{ x: 0, z: 10, yaw: WORKS.turn }], flag: null }])
/** A breastwork of sandbags, 8 m long, as `siege-bf-trench-lines` lays them. */
const bags: Circle[] = Array.from({ length: 24 }, (_, i) => ({ x: -4 + (i * 8) / 23, z: 10, r: 0.44 }))

interface Run { x: number; z: number; pace: number; yaw?: number; hz?: number; seconds?: number; with?: boolean; marks?: Mark[]; things?: Things; until?: number }
/** The hero's tick in game.ts: speed, the way round, then along what is solid. */
function run(circles: readonly Circle[], o: Run) {
  const hz = o.hz ?? 60
  const dt = 1 / hz
  const yaw = o.yaw ?? 0
  const mv = makeMoveState()
  const it = { wantX: Math.sin(yaw) * o.pace, wantZ: Math.cos(yaw) * o.pace, faceX: Math.sin(yaw), faceZ: Math.cos(yaw), jump: false, dodge: false } as MoveIntent
  const way = new WayRound()
  const things = o.things ?? new Things(circles, o.marks)
  const path: [number, number][] = []
  let { x, z } = o
  let still = 0
  let steepest = 0
  let slowest = Infinity
  let was = yaw
  for (let i = 0; i < (o.seconds ?? 5) * hz; i++) {
    stepMove(mv, it, dt)
    const speed = Math.hypot(mv.vx, mv.vz)
    if (o.with !== false && way.step(things, x, z, Math.atan2(mv.vx, mv.vz), yaw, speed, dt)) {
      mv.vx = Math.sin(way.way) * speed
      mv.vz = Math.cos(way.way) * speed
    }
    const to = Math.atan2(mv.vx, mv.vz)
    steepest = Math.max(steepest, Math.abs(Math.atan2(Math.sin(to - was), Math.cos(to - was))) * hz)
    was = to
    const v = slideVelocity(x, z, mv.vx, mv.vz, STAT.playerRadius, circles)
    const at = resolveCircle(x + v.vx * dt, z + v.vz * dt, STAT.playerRadius, circles)
    const went = Math.hypot(at.x - x, at.z - z) / dt
    if (i > hz / 2) slowest = Math.min(slowest, went)
    still = went < o.pace * 0.2 && i > hz / 2 ? still + dt : 0
    x = at.x
    z = at.z
    path.push([x, z])
    if (o.until !== undefined && z > o.until) return { x, z, still: 0, steepest, slowest, moved: Infinity }
  }
  const last = path[path.length - hz]
  /** how far they came in the last second */
  const moved = Math.hypot(x - last[0], z - last[1])
  return { x, z, still, steepest, slowest, moved }
}

it('measures the hero as the game does', () => {
  expect(ROUND.body).toBe(STAT.playerRadius)
  // (the game takes the speed away `feel` off a solid, and not a hand further)
  const one = [{ x: 0, z: 0, r: 1 }]
  const off = (d: number) => slideVelocity(0, -(1 + ROUND.body + d), 0, 5, ROUND.body, one).vz
  expect(off(ROUND.feel - 0.01)).toBeCloseTo(0, 6)
  expect(off(ROUND.feel + 0.01)).toBe(5)
})

for (const [name, solid, half, many] of [['stakes', stakes, 2.2, 8], ['sandbags', bags, 4, 25]] as const) {
  it(`runs round ${name} at every pace, aim and frame rate`, () => {
    let stuck = 0
    for (const hz of [30, 60, 120]) for (const pace of [1.6, 4.4, 7.5, 10]) for (let k = -4; k <= 4; k++) {
      const x = (k / 4) * half
      const o = { x, z: 2, pace, hz, seconds: 6 + 12 / pace }
      const got = run(solid, o)
      expect(got.z, `${hz} Hz, ${pace} m/s, ${x} m off the middle`).toBeGreaterThan(14)
      expect(got.slowest, `${hz} Hz, ${pace} m/s, ${x} m: never held up`).toBeGreaterThan(pace * 0.45)
      expect(got.steepest).toBeLessThan(40)
      if (run(solid, { ...o, with: false }).still > 1) stuck++
    }
    // (what it is for: without it, many of the same runs end on the spot)
    expect(stuck).toBeGreaterThan(many)
  })
}

it('gets away from them out of a stand, right up against the middle', () => {
  for (const solid of [stakes, bags]) for (const x of [-0.7, 0, 0.7]) expect(run(solid, { x, z: 8.2, pace: 7.5, seconds: 4 }).z).toBeGreaterThan(14)
})

it('leaves a run alone that nothing is in the way of, to the last digit', () => {
  for (const x of [-4.6, 4.6, 9]) expect(run(stakes, { x, z: 0, pace: 7.5 })).toEqual(run(stakes, { x, z: 0, pace: 7.5, with: false }))
  // away from them, and along them
  expect(run(stakes, { x: 0, z: 8, pace: 7.5, yaw: Math.PI })).toEqual(run(stakes, { x: 0, z: 8, pace: 7.5, yaw: Math.PI, with: false }))
})

it('still ends a run at a wall, and at what is there to be struck', () => {
  const wall: Circle[] = Array.from({ length: 30 }, (_, i) => ({ x: -14.5 + i, z: 10, r: 1 }))
  expect(run(wall, { x: 0.3, z: 0, pace: 7.5 })).toEqual(run(wall, { x: 0.3, z: 0, pace: 7.5, with: false }))
  const wagon: Circle[] = [{ x: -0.9, z: 10, r: 1.15 }, { x: 0.9, z: 10, r: 1.15 }]
  const marks = [{ x: 0, z: 10, r: 1.6 }]
  expect(run(wagon, { x: 0.1, z: 0, pace: 7.5, marks }).z).toBeLessThan(9)
  expect(run(wagon, { x: 0.1, z: 0, pace: 7.5 }).z).toBeGreaterThan(14)
})

it('goes through a gap that is wide enough, and round both where it is not', () => {
  const pair = (gap: number): Circle[] => [{ x: -1.5 - gap / 2, z: 10, r: 1.5 }, { x: 1.5 + gap / 2, z: 10, r: 1.5 }]
  const through = run(pair(2), { x: 0, z: 0, pace: 7.5 })
  expect(Math.abs(through.x)).toBeLessThan(0.3)
  expect(through.z).toBeGreaterThan(20)
  const round = run(pair(0.8), { x: 0.2, z: 0, pace: 7.5 })
  expect(round.z).toBeGreaterThan(14)
})

it('takes one side and keeps to it', () => {
  const things = new Things(bags)
  const way = new WayRound()
  let sides = 0
  let last = 0
  for (let i = 0; i < 60; i++) {
    // (a thumb that shakes a little, dead on the middle)
    way.step(things, 0.02 * Math.sin(i), 6 + i * 0.03, 0, 0.05 * Math.sin(i * 1.7), 7.5, 1 / 60)
    const side = Math.sign(way.way)
    if (last && side !== last) sides++
    last = side
  }
  expect(sides).toBe(0)
})

it('lets go of most of the runs that a dug-in field held up', () => {
  const m = new SiegeMatch(madeUp('attacker', 'tide', 'flame').options)
  void new FieldArmy(m)
  const works = new FieldWorks(m)
  const scene = new THREE.Scene()
  scene.add(buildGroundChunks(190, new THREE.MeshStandardMaterial(), () => 0).group)
  const trenches = new Trenches(m, { scene, surfaceAt: () => 0, tier: () => 'low' } as never, plan(m.ground.field, FIELD_ARMY.second, WORKS.before[0]))
  const solid = [...fixedCircles(m.ground), ...trenches.solid]
  works.solids(solid)
  const things = new Things(solid)
  let [before, now, all] = [0, 0, 0]
  for (let i = 0; i < 400; i++) {
    const o = { x: -55 + ((i * 7.31) % 110), z: m.ground.field.camp.maxZ + 4 + ((i * 13.7) % 85), pace: 9, seconds: 4, until: -46 }
    if (solid.some((c) => Math.hypot(c.x - o.x, c.z - o.z) < c.r + 0.7)) continue
    all++
    if (run(solid, { ...o, with: false }).moved < 1.5) before++
    if (run(solid, { ...o, things }).moved < 1.5) now++
  }
  trenches.dispose()
  works.dispose()
  console.log(`a dug-in field: ${before} of ${all} runs end on the spot without it, ${now} with it`)
  expect(before).toBeGreaterThan(all * 0.12)
  expect(now).toBeLessThan(before * 0.2)
}, 30_000)

it('makes no garbage to speak of', () => {
  const { gc } = globalThis as { gc?: () => void }
  const things = new Things([...stakes, ...bags.map((c) => ({ ...c, z: 20 }))])
  const way = new WayRound()
  const go = (n: number) => { for (let i = 0; i < n; i++) way.step(things, Math.sin(i) * 2, 6 + (i % 30) * 0.1, 0, 0, 7.5, 1 / 60) }
  go(20_000)
  let least = Infinity
  for (let k = 0; k < 5; k++) {
    gc?.()
    const from = process.memoryUsage().heapUsed
    go(2000)
    least = Math.min(least, (process.memoryUsage().heapUsed - from) / 2000)
  }
  expect(least).toBeLessThan(200)
})

// ---- the plugin on the game's own methods ----
const undo: (() => void)[] = []
afterEach(() => undo.splice(0).forEach((f) => f()))

function field() {
  const heard: [number, number, boolean | undefined][] = []
  const spies = [
    vi.spyOn(Stage3.prototype, 'update').mockImplementation(() => {}),
    vi.spyOn(Stage3.prototype, 'dispose').mockImplementation(() => {}),
    vi.spyOn(MotionDrive.prototype, 'wish').mockImplementation((x, z, s) => void heard.push([x, z, s])),
    vi.spyOn(Stage3.prototype, 'circles').mockImplementation(() => stakes),
    vi.spyOn(Stage3.prototype, 'targets').mockImplementation(() => []),
    vi.spyOn(Stage3.prototype, 'solidsKey', 'get').mockImplementation(() => 1),
  ]
  const plugin = createWayRound()
  const off = plugin.mount!({} as never) as () => void
  undo.push(() => { off(); for (const s of spies) s.mockRestore() })
  const drive = Object.create(MotionDrive.prototype) as MotionDrive
  const mv = Object.assign(makeMoveState(), { vz: 7.5 })
  const hero = { x: 0, z: 7, yaw: 0, alive: true, mv, figure: { anim: { animator: { motion: drive } } } }
  const stage = Object.assign(Object.create(Stage3.prototype) as Stage3, { h: { hero: () => hero } })
  return { plugin, off, drive, mv, hero, stage, heard }
}

it('turns the hero, their body with them, and nobody else', () => {
  const { drive, mv, stage, heard } = field()
  drive.wish(0, 1, true)
  expect(heard.pop()).toEqual([0, 1, true])
  stage.update(1 / 60)
  drive.wish(0, 1, true)
  const [x, z, sprint] = heard.pop()!
  expect(Math.abs(x)).toBeGreaterThan(0.1)
  expect(sprint).toBe(true)
  // the pace is kept, and body and run go the same way
  expect(Math.hypot(mv.vx, mv.vz)).toBeCloseTo(7.5, 9)
  expect(Math.atan2(mv.vx, mv.vz)).toBeCloseTo(Math.atan2(x, z), 9)
  const other = Object.create(MotionDrive.prototype) as MotionDrive
  other.wish(0, 1, false)
  expect(heard.pop()).toEqual([0, 1, false])
})

it('keeps out of a jump, a dodge, a fall and a stick let go', () => {
  for (const change of [{ grounded: false }, { dodgeT: 0.1 }, { dashT: 0.1 }, { slideT: 0.1 }, { flying: true }]) {
    const { drive, mv, stage, heard } = field()
    stage.update(1 / 60)
    Object.assign(mv, change)
    drive.wish(0, 1, true)
    expect(heard.pop(), JSON.stringify(change)).toEqual([0, 1, true])
    expect([mv.vx, mv.vz]).toEqual([0, 7.5])
    undo.splice(0).forEach((f) => f())
  }
  const { drive, mv, stage, heard } = field()
  stage.update(1 / 60)
  drive.wish(0, 0, false)
  expect(heard.pop()).toEqual([0, 0, false])
  expect(mv.vx).toBe(0)
})

it('is gone with the siege, and with the plugin', () => {
  const { off, drive, stage, heard } = field()
  stage.update(1 / 60)
  stage.dispose()
  drive.wish(0, 1, true)
  expect(heard.pop()).toEqual([0, 1, true])
  stage.update(1 / 60)
  off()
  drive.wish(0, 1, true)
  expect(heard.pop()).toEqual([0, 1, true])
})
