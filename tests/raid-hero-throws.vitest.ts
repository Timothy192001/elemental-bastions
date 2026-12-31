import { afterEach, describe, expect, it, vi } from 'vitest'
import { WALL_ABILITIES, WallCaster } from '../src/bases/city-expansion/wall-defense/elevatedAiming.ts'
import type { FactionId } from '../src/bases/core/index.ts'
import type { BaseHero } from '../src/bases/hero/index.ts'
import { CityStand } from '../src/bases/integration/city-defense/index.ts'
import { StancePlayer } from '../src/character/stances/index.ts'
import { armDepth } from '../src/features/hero-locomotion-polish/clearance.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { reachFor } from '../src/features/raid-hero-throws/arm.ts'
import { createRaidThrows } from '../src/features/raid-hero-throws/register.ts'
import { AT, FIGURES, ROW, THROW, ThrowClock, figureOf } from '../src/features/raid-hero-throws/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { ElementId } from '../src/game/elements.ts'
import { solveArm } from '../src/game/motion-fallback.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'
import { copyPose, makeJoints, makePose, placeJoints } from '../src/game/motion-pose.ts'
import { BONE } from '../src/game/motion-rig.ts'

const dt = 1 / 60
const ELEMENT: Record<FactionId, ElementId> = { flame: 'fire', tide: 'water', stone: 'earth', gale: 'air' }
const FACTIONS = Object.keys(ELEMENT) as FactionId[]
const libs = new Map<string, FullLibrary>()
const lib = (name: string): FullLibrary => libs.get(name) ?? libs.set(name, fighter(name)).get(name)!
const cleanup: (() => void)[] = []
afterEach(() => {
  while (cleanup.length) cleanup.pop()!()
})

/** A hero on the wall, on their real skeleton, and the real clock of the raid's throws. `on` false: without the feature. */
function rig(faction: FactionId, on = true) {
  const plugin = createRaidThrows()
  const own = CityStand.prototype.step
  const body = new TestHero(lib(ELEMENT[faction]), true)
  const stance = new StancePlayer(ELEMENT[faction], body.holder)
  const hero = { captain: { root: body.holder }, state: body.state, stance } as unknown as BaseHero
  const walls = { caster: new WallCaster(faction), charging: false, manning: null as object | null, aim: null as { ability: object } | null }
  const raid = { over: false }
  const stand = { defense: { walls, raid } } as unknown as CityStand
  let ahead = 0
  // (the stand's own frame: the body, then the raid. What it does with walls and a page is not looked at here)
  CityStand.prototype.step = function (step, _hands, who) {
    if (who) {
      body.frame(ahead, 0, false, step)
      stance.update(step, body.drive.body, false)
      body.holder.updateMatrixWorld(true)
    }
    walls.caster.step(step)
    const ability = walls.caster.casting ?? held
    walls.aim = ability && { ability }
  }
  let held: object | null = null
  if (on) cleanup.push(plugin.mount!({} as FeatureContext) as () => void)
  const step = CityStand.prototype.step
  CityStand.prototype.step = own
  const run = (seconds: number, each?: () => void): void => {
    for (let i = 0; i < Math.round(seconds / dt); i++) {
      step.call(stand, dt, null!, hero, null!, false)
      each?.()
    }
  }
  return {
    body, plugin, walls, raid, run,
    set ahead(v: number) { ahead = v },
    hold(slot: 0 | 1) { held = WALL_ABILITIES[faction][slot]; walls.charging = true },
    letGo() { held = null; walls.charging = false },
    fly(slot: 0 | 1) { held = null; walls.charging = false; expect(walls.caster.start(slot)).toBe(true) },
    /** how deep the arms are in the trunk, on the bones as they are drawn */
    deep(): number {
      const p = makePose()
      p.rot.set(body.turns())
      return Math.max(armDepth(p, body.drive.body.rest, 0), armDepth(p, body.drive.body.rest, 1))
    },
  }
}
type Rig = ReturnType<typeof rig>
const own = (r: Rig, bone: string) => r.body.at(bone, true)
const HANDS = ['hand_l', 'hand_r']

describe('the figures', () => {
  it('has one for each of the eight throws', () => {
    expect(FACTIONS.map((f) => WALL_ABILITIES[f].map(figureOf))).toEqual([['spear', 'breath'], ['spear', 'wave'], ['heave', 'heave'], ['spear', 'wave']])
    for (const f of Object.values(FIGURES)) for (const row of [f.gather, f.back, f.loose, f.after]) expect(row).toHaveLength(ROW)
  })
  it('lets go in the very moment the throw leaves the hands', () => {
    for (const f of FACTIONS) for (const a of WALL_ABILITIES[f]) {
      const [c, caster] = [new ThrowClock(), new WallCaster(f)]
      caster.start(WALL_ABILITIES[f].indexOf(a) as 0 | 1)
      c.cast(figureOf(a), a.windup, 0)
      for (let i = 0; i < 60; i++) {
        c.step(dt, 0, true)
        if (caster.step(dt)?.throws) break
      }
      const { loose } = FIGURES[figureOf(a)]
      for (const at of [AT.right, AT.right + 1, AT.right + 2]) expect(Math.abs(c.row[at] - loose[at]), a.id).toBeLessThan(0.02)
      expect(c.weight, a.id).toBe(1)
    }
  })
})

it('brings a wrist where the game\'s own arm solver brings it', () => {
  const { rest, graph } = rig('flame').body.drive.body
  const [a, b, j] = [makePose(), makePose(), makeJoints()]
  for (let i = 0; i < 200; i++) {
    const side = (i % 2) as 0 | 1
    const r = (n: number): number => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1
    const to: [number, number, number] = [(side ? -1 : 1) * (0.05 + 0.4 * r(1)), 0.9 + r(2), -0.15 + 0.7 * r(3)]
    const elbow: [number, number, number] = [(side ? -1 : 1) * (0.5 + 0.5 * r(4)), r(5) - 0.7, r(6) - 0.8]
    solveArm(copyPose(a, graph.pose), placeJoints(j, graph.pose, rest), side, to, elbow)
    reachFor(copyPose(b, graph.pose), placeJoints(j, graph.pose, rest), side, Float64Array.of(...to, ...elbow))
    for (const bone of side ? [BONE.foreR, BONE.handR] : [BONE.foreL, BONE.handL]) {
      const [p, q] = [placeJoints(makeJoints(), a, rest), placeJoints(makeJoints(), b, rest)]
      for (let k = 0; k < 3; k++) expect(Math.abs(p.pos[bone * 3 + k] - q.pos[bone * 3 + k]), `${i}`).toBeLessThan(2e-3)
      const dot = [0, 1, 2, 3].reduce((n, k) => n + p.turn[bone * 4 + k] * q.turn[bone * 4 + k], 0)
      expect(Math.abs(dot), `turn ${i}`).toBeGreaterThan(0.999)
    }
  }
})

describe.each(FACTIONS)('on the real body of %s', (faction) => {
  it.each([[0, 0], [1, 0], [0, 1.4], [1, 1.4]] as const)('throw %i after %f s of charging: high and ahead, boots planted, arms clear, no jump', (slot, charge) => {
    const [r, plain] = [rig(faction), rig(faction, false)]
    r.run(2)
    plain.run(2)
    const calm = r.deep()
    const stood = r.body.at('ball_r').clone()
    let [high, slid, deep, jump, head, low] = [0, 0, 0, 0, 0, 9]
    let was = [...HANDS, 'Head', 'pelvis'].map((b) => own(r, b))
    const watch = (): void => {
      const now = [...HANDS, 'Head', 'pelvis'].map((b) => own(r, b))
      jump = Math.max(jump, now[0].distanceTo(was[0]), now[1].distanceTo(was[1]))
      head = Math.max(head, now[2].distanceTo(was[2]), now[3].distanceTo(was[3]))
      was = now
      slid = Math.max(slid, r.body.at('ball_r').distanceTo(stood))
      deep = Math.max(deep, r.deep())
      low = Math.min(low, r.body.at('ball_l').y, r.body.at('ball_r').y)
    }
    if (charge) {
      r.hold(slot)
      r.run(charge, watch)
    }
    r.fly(slot)
    const { windup } = WALL_ABILITIES[faction][slot]
    let t = 0
    r.run(3.5, () => {
      watch()
      t += dt
      const top = own(r, 'hand_r')
      if (Math.abs(t - windup) < dt * 1.01 && top.z > 0.25) high = Math.max(high, top.y)
    })
    const leg = r.body.drive.body.rest.leg / 0.86
    console.log(`${faction} ${slot} ${charge}: hand ${high.toFixed(2)} m, boot ${(slid * 1000).toFixed(1)} mm, in the robe ${(deep * 1000).toFixed(0)} mm (at ease ${(calm * 1000).toFixed(0)}), hand ${(jump * 60).toFixed(1)} m/s, trunk ${(head * 60).toFixed(1)} m/s, sole ${(low * 1000).toFixed(0)} mm`)
    expect(high).toBeGreaterThan(1.55 * leg)
    expect(slid).toBeLessThan(0.012)
    expect(deep).toBeLessThan(Math.max(0.015, calm + 0.005))
    expect(jump * 60).toBeLessThan(16)
    expect(head * 60).toBeLessThan(3.5)
    // and afterwards they stand as if nothing had been
    plain.run(charge + 3.5)
    for (const b of [...HANDS, 'Head', 'ball_l', 'ball_r', 'pelvis']) expect(own(r, b).distanceTo(own(plain, b)), b).toBeLessThan(1e-3)
  })

  it('leaves the walk alone, and the legs of a throw on the walk', () => {
    const [r, plain] = [rig(faction), rig(faction, false)]
    r.ahead = plain.ahead = 0.4
    const legs = ['pelvis', 'calf_l', 'calf_r', 'ball_l', 'ball_r']
    for (const x of [r, plain]) x.run(2)
    for (const b of [...legs, ...HANDS, 'Head']) expect(own(r, b).distanceTo(own(plain, b)), b).toBeLessThan(1e-6)
    r.fly(0)
    let up = 0
    for (let i = 0; i < 90; i++) {
      r.run(dt)
      plain.run(dt)
      up = Math.max(up, own(r, 'hand_r').y)
      for (const b of legs) expect(own(r, b).distanceTo(own(plain, b)), b).toBeLessThan(1e-6)
    }
    expect(up).toBeGreaterThan(1.4)
  })
})

it('comes down when the throw is let go of, the raid is over, or a cannon is manned', () => {
  for (const end of [(r: Rig) => r.letGo(), (r: Rig) => { r.raid.over = true }, (r: Rig) => { r.walls.manning = {} }]) {
    const r = rig('tide')
    r.run(1)
    r.hold(0)
    r.run(0.6)
    expect(r.plugin.now!.clock.weight).toBe(1)
    end(r)
    r.run(THROW.drop + THROW.back + 0.1)
    expect(r.plugin.now!.clock.active).toBe(false)
    cleanup.pop()!()
  }
})

it('gives everything back, and a fault switches it off without stopping the raid', () => {
  const was = [CityStand.prototype.step, StancePlayer.prototype.update]
  const off = createRaidThrows().mount!({} as FeatureContext) as () => void
  expect(CityStand.prototype.step).not.toBe(was[0])
  off()
  expect([CityStand.prototype.step, StancePlayer.prototype.update]).toEqual(was)
  const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const r = rig('flame')
  ;(r.walls as { caster: unknown }).caster = { step: () => null, get casting() { throw new Error('gone') } }
  expect(() => r.run(0.1)).toThrow() // (the stand of this test asks it too)
  expect(said).toHaveBeenCalledOnce()
  expect(r.plugin.now).toBe(null)
  said.mockRestore()
})

/** bytes a tick, the middle one of fifteen stretches, once the code is warm */
function garbage(r: Rig, charge: boolean): number {
  const gc = (globalThis as { gc?: () => void }).gc
  if (charge) r.hold(1)
  r.run(50)
  const samples: number[] = []
  for (let n = 0; n < 15; n++) {
    gc?.()
    const from = process.memoryUsage().heapUsed
    r.run(2)
    const used = (process.memoryUsage().heapUsed - from) / 120
    if (used > 0) samples.push(used)
  }
  return samples.sort((p, q) => p - q)[samples.length >> 1]
}
it('stays under 6,000 bytes a tick while a throw is held', () => {
  const [held, still, without] = [garbage(rig('tide'), true), garbage(rig('tide'), false), garbage(rig('tide', false), true)]
  console.log(`raid-hero-throws: ${held.toFixed(0)} bytes a tick held, ${still.toFixed(0)} at ease, ${without.toFixed(0)} without it`)
  expect(held).toBeLessThan(6000)
})
