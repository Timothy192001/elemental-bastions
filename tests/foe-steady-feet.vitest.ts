// An opponent who keeps their distance steps along evenly (src/features/foe-steady-feet): the fighters' own skeletons and
// clips, moved the way the match moves a computer's fighter, at full pace outside their reach and not at all inside it.
import { readdirSync, readFileSync } from 'node:fs'
import type * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import plugin from '../src/features/foe-steady-feet/register.ts'
import { STEADY, forget, makeSteady, steady } from '../src/features/foe-steady-feet/rules.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'

const ELS = ['fire', 'water', 'earth', 'air'] as const
type El = (typeof ELS)[number]
const libs = new Map<string, FullLibrary>()
const lib = (el: El): FullLibrary => libs.get(el) ?? libs.set(el, fighter(el)).get(el)!
const offs: (() => void)[] = []
afterEach(() => { while (offs.length) offs.pop()!() })
const at = { x: 0, y: 0, z: 2.8, yaw: 0, hp: 1, maxHp: 1 }
const mount = (mode = 'duel', me: typeof at | null = at): void =>
  void offs.push(plugin.mount!({ mode, player: () => me } as unknown as FeatureContext) as () => void)

const REACH = 2.8
/** One tick of the match's own chase: pushes at 43 m/s2 up to the run, brakes harder than that. */
const pace = (v: number, go: boolean, dt: number): number => {
  if (go) return Math.min(4.4, v + 43 * dt)
  const w = v - (v * 8 + 12) * dt
  return w < 0.1 ? 0 : w
}

interface Row { x: number; z: number; v: number; state: string; joints: THREE.Vector3[]; turns: number[]; off: number }
/** Who chases whom: `drift` m/s, `side` of it round the chaser. */
function chase(el: El, drift: number, side: number, hz: number, seconds = 3.5): Row[] {
  const hero = new TestHero(lib(el), false)
  const { holder, state, drive } = hero
  const dt = 1 / hz
  const rows: Row[] = []
  let [x, z, v, tx, tz] = [0, 0, 0, 0, REACH]
  for (let t = 0; t < seconds; t += dt) {
    if (t > 0.7) {
      tx += side * drift * dt
      tz += drift * Math.sqrt(1 - side * side) * dt
    }
    const [dx, dz] = [tx - x, tz - z]
    const d = Math.sqrt(dx * dx + dz * dz)
    const go = d > REACH
    v = pace(v, go, dt)
    x += (dx / d) * v * dt
    z += (dz / d) * v * dt
    holder.position.set(x, 0, z)
    holder.rotation.y = Math.atan2(dx, dz)
    holder.updateMatrixWorld(true)
    state.speed = v
    drive.wish(go ? dx / d : 0, go ? dz / d : 0)
    drive.follow(holder.matrixWorld.elements, dt)
    drive.update(dt, state)
    holder.updateMatrixWorld(true)
    const { position } = drive.body.root
    rows.push({
      x, z, v, state: drive.body.graph.state, turns: hero.turns(), off: Math.sqrt(position.x ** 2 + position.z ** 2),
      joints: ['calf_l', 'calf_r', 'ball_l', 'ball_r', 'pelvis', 'Head'].map((n) => hero.at(n)),
    })
  }
  return rows
}

/** From the second tenth of the drift on: how often the legs change what they do, and the hardest jolt of a joint in a tick (m). */
function calm(rows: Row[], hz: number) {
  let changes = 0
  let jolt = 0
  for (let i = hz; i < rows.length; i++) {
    if (rows[i].state !== rows[i - 1].state) changes++
    for (let k = 0; k < 6; k++) {
      const [a, b, c] = [rows[i - 2].joints[k], rows[i - 1].joints[k], rows[i].joints[k]]
      jolt = Math.max(jolt, Math.hypot(c.x - 2 * b.x + a.x, c.y - 2 * b.y + a.y, c.z - 2 * b.z + a.z))
    }
  }
  return { changes, jolt }
}

describe('the even way', () => {
  const dt = 1 / 60
  it('evens the nudges out, and stays close by', () => {
    const d = makeSteady()
    let [x, v, t] = [0, 0, 0]
    let [least, most, off] = [9, 0, 0]
    steady(d, 0, 0, dt, true)
    steady(d, 0, 0, dt, true)
    for (let i = 0; i < 240; i++) {
      t += 0.5 * dt
      v = pace(v, t > x, dt)
      x += v * dt
      steady(d, x, 0, dt, true)
      expect(d.even).toBe(true)
      if (i < 60) continue
      least = Math.min(least, d.vx)
      most = Math.max(most, d.vx)
      off = Math.max(off, Math.abs(d.ox))
      expect(d.steps).toBe(true)
    }
    expect(least).toBeGreaterThan(0.3)
    expect(most).toBeLessThan(0.75)
    expect(off).toBeLessThan(0.05)
  })

  it('lets go of somebody who really sets off, within a twelfth of a second, and closes up', () => {
    const d = makeSteady()
    steady(d, 0, 0, dt, true)
    steady(d, 0, 0, dt, true)
    expect(d.even).toBe(true)
    let [x, v, ticks] = [0, 0, 0]
    for (let i = 0; i < 40; i++) {
      v = pace(v, true, dt)
      x += v * dt
      steady(d, x, 0, dt, true)
      if (d.even) ticks++
      expect(Math.abs(d.ox)).toBeLessThan(STEADY.leash + 0.06)
    }
    expect(ticks).toBeLessThanOrEqual(5)
    for (let i = 0; i < 40; i++) steady(d, (x += v * dt), 0, dt, true)
    expect([d.even, d.ox]).toEqual([false, 0])
  })

  it('leaves a steady run and a blow alone, and forgets who was put elsewhere', () => {
    const d = makeSteady()
    for (let i = 0; i < 60; i++) steady(d, i * 0.07, 0, dt, true)
    expect([d.even, d.ox]).toEqual([false, 0])
    forget(d)
    for (let i = 0; i < 9; i++) steady(d, 0, 0, dt, false)
    expect(d.even).toBe(false)
    for (let i = 0; i < 9; i++) steady(d, 0.004 * i, 0, dt, true)
    steady(d, 50, 0, dt, true)
    expect([d.even, d.ox, d.vx]).toEqual([false, 0, 0])
  })
})

describe('the body', () => {
  for (const el of ELS) {
    it(`${el}: walks after somebody who drifts away, and does not twitch`, () => {
      const WAYS = [[0.4, 0], [0.7, 0.95], [1.2, 0], [2, 0.95], [3, 0]] as const
      const was = WAYS.map(([v, side]) => calm(chase(el, v, side, 60), 60))
      mount()
      WAYS.forEach(([v, side], i) => {
        const rows = chase(el, v, side, 60)
        const now = calm(rows, 60)
        if (process.env.VERBOSE) console.log(el, v, side, was[i], now)
        expect(was[i].changes, 'this is what it was').toBeGreaterThan(30)
        expect(now.changes, `${v} m/s`).toBeLessThan(6)
        expect(now.jolt, `${v} m/s`).toBeLessThan(0.2)
        expect(now.jolt, `${v} m/s`).toBeLessThan(was[i].jolt)
        expect(Math.max(...rows.map((r) => r.off))).toBeLessThan(0.15)
      })
    }, 30_000)
  }

  it('is calmer at 30 pictures a second too', () => {
    const was = calm(chase('fire', 0.7, 0, 30), 30)
    mount()
    const now = calm(chase('fire', 0.7, 0, 30), 30)
    expect(now.changes).toBeLessThan(6)
    expect(now.jolt).toBeLessThan(was.jolt / 2)
  })

  /** Every bone of a fighter who stands, runs 6 m and stops, and where their body stands. */
  const run = (): number[] => {
    const hero = new TestHero(lib('fire'), false)
    const out: number[] = []
    for (let i = 0; i < 150; i++) {
      hero.frame(i > 30 && i < 100 ? 1 : 0, 0, i > 60)
      const { position } = hero.drive.body.root
      out.push(...hero.turns(), position.x, position.z)
    }
    return out
  }

  it("leaves the player's own body, and the base's hero, as they are to the last bone", () => {
    const [was, stood] = [run(), chase('fire', 0.7, 0, 60, 2).flatMap((r) => r.turns)]
    // (the player is wherever this body is)
    const me = { ...at }
    const own = MotionDrive.prototype.follow
    offs.push(() => (MotionDrive.prototype.follow = own))
    mount('duel', me)
    const { follow } = MotionDrive.prototype
    MotionDrive.prototype.follow = function (this: MotionDrive, m, dt) {
      me.x = m[12]
      me.z = m[14]
      follow.call(this, m, dt)
    }
    expect(run()).toEqual(was)
    expect(chase('fire', 0.7, 0, 60, 2).flatMap((r) => r.turns)).toEqual(stood)
    offs.pop()!()
    mount('city')
    expect(run()).toEqual(was)
    offs.pop()!()
    mount('duel', null)
    expect(run()).toEqual(was)
  })
})

it('gives every seam back', () => {
  const { follow, reset } = MotionDrive.prototype
  const { update } = MotionBody.prototype
  mount()
  expect(MotionDrive.prototype.follow).not.toBe(follow)
  offs.pop()!()
  expect([MotionDrive.prototype.follow, MotionDrive.prototype.reset]).toEqual([follow, reset])
  expect(MotionBody.prototype.update).toBe(update)
})

it('makes next to nothing in a tick', () => {
  const cost = [false, true].map((on) => {
    if (on) mount()
    const { holder, state, drive } = new TestHero(lib('fire'), false)
    holder.matrixWorldAutoUpdate = false
    holder.updateMatrixWorld(true)
    const m = holder.matrixWorld.elements
    let [z, tz, v] = [0, 0, 0]
    const go = (n: number): void => {
      for (; n > 0; n--) {
        tz += 0.5 / 60
        v = pace(v, tz > z, 1 / 60)
        z += v / 60
        m[14] = z
        drive.follow(m, 1 / 60)
        drive.update(1 / 60, state)
      }
    }
    go(3000)
    return Array.from({ length: 41 }, () => {
      const before = process.memoryUsage().heapUsed
      go(150)
      return (process.memoryUsage().heapUsed - before) / 150
    }).sort((a, b) => a - b)[20]
  })
  if (process.env.VERBOSE) console.log('bytes a tick', cost.map(Math.round))
  expect(cost[1]).toBeLessThan(6000)
  expect(cost[1] - cost[0]).toBeLessThan(600)
}, 30_000)

it('uses only names of our own', () => {
  const folder = new URL('../src/features/foe-steady-feet/', import.meta.url)
  for (const f of readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((n) => /\.(ts|md|cjs)$/.test(n))) expect(readFileSync(new URL(f, folder), 'utf8').match(BANNED), f).toBeNull()
})
