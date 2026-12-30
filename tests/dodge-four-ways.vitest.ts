// A dodge goes the way it is sent (src/features/dodge-four-ways): the fighters' own skeletons and clips, moved by the game's
// own `MotionDrive`, with and without the feature.
import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { createDodgeFourWays } from '../src/features/dodge-four-ways/register.ts'
import { TIME, clipTime, wayOf, type Way } from '../src/features/dodge-four-ways/rules.ts'
import { MoveRunner, show, shownOf, type Move, type Shown } from '../src/features/dodge-four-ways/seam.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'

const dt = 1 / 60
const BODIES = ['stone', 'earth', 'water', 'fire', 'air']
const libs = new Map<string, FullLibrary>()
const lib = (name: string): FullLibrary => libs.get(name) ?? libs.set(name, fighter(name)).get(name)!
const offs: (() => void)[] = []
afterEach(() => {
  while (offs.length) offs.pop()!()
})
const mount = (): void => void offs.push(createDodgeFourWays().mount!({} as FeatureContext) as () => void)

/** How the game carries a dodge: 3.8 m in all, fast at first, and what it tells the body meanwhile. */
const SECONDS = 0.55
const REACH = 3.8
const gone = (t: number): number => REACH * (1 - (1 - Math.min(1, t / 0.42)) ** 1.9)

function dodge(name: string, x: number, z: number, opts: { yaw?: number; id?: string; clip?: string; dt?: number } = {}) {
  const { yaw = 0, id = 'dodge', clip = 'Dodge_Torso_Spin', dt: h = dt } = opts
  const hero = new TestHero(lib(name), false)
  const { holder, state, drive } = hero
  holder.rotation.y = yaw
  const step = (): void => {
    holder.updateMatrixWorld(true)
    drive.follow(holder.matrixWorld.elements, h)
    drive.update(h, state)
    holder.updateMatrixWorld(true)
  }
  for (let i = 0; i < 40; i++) step()
  const move = { id, serial: 5, dirX: x, dirZ: z } as unknown as Move
  const runner = { sides: [{ actor: { id: 1 }, f: { state: move } }] }
  const told: Shown = { clip, t: 0, serial: 5, lift: 0.2, legs: 0 }
  const rows: { t: number; state: string; head: number; deep: number; slide: number; away: boolean; lift: number }[] = []
  let was: { x: number; y: number; z: number }[] | null = null
  for (let t = h; t < SECONDS; t += h) {
    holder.position.set(x * gone(t), 0, z * gone(t))
    told.t = t * 1.83
    show(state, told)
    MoveRunner.prototype.state.call(runner as unknown as MoveRunner, 1)
    step()
    expect(shownOf(state)).toBe(told)
    expect(told.clip).toBe(clip)
    const { graph } = drive.body
    const boots = ['ball_l', 'ball_r'].map((n) => hero.at(n))
    const i = boots[0].y < boots[1].y ? 0 : 1
    rows.push({
      t, state: graph.state, lift: graph.lift, head: hero.at('Head').y,
      // how far what the body rolls over is in the ground, by the joint (each is thicker than this)
      deep: -Math.min(...['pelvis', 'spine_03', 'Head', 'upperarm_l', 'upperarm_r', 'hand_l', 'hand_r'].map((b) => hero.at(b).y)),
      // how far the boot that is on the ground goes over it in this tick
      slide: was && boots[i].y < 0.08 && t < 0.42 ? Math.hypot(boots[i].x - was[i].x, boots[i].z - was[i].z) : 0,
      away: hero.at('upperarm_l', true).x < hero.at('upperarm_r', true).x,
    })
    was = boots
  }
  return { hero, rows }
}

const TO: [Way, number, number][] = [['dash.f', 0, 1], ['dash.b', 0, -1], ['dash.l', 1, 0], ['dash.r', -1, 0]]
const turned = (x: number, z: number, yaw: number): [number, number] => [x * Math.cos(yaw) + z * Math.sin(yaw), z * Math.cos(yaw) - x * Math.sin(yaw)]

describe('which way', () => {
  it('goes by where the body faces, whatever way that is', () => {
    for (const yaw of [0, 0.7, 2, 3.1, -1.4, -2.9]) for (const [way, x, z] of TO) expect(wayOf(...turned(x, z, yaw), yaw), `${way} at ${yaw}`).toBe(way)
  })
  it('takes a slant for a step to the side', () => {
    for (const x of [1, -1]) for (const z of [1, -1]) expect(wayOf(x, z, 0)).toBe(x > 0 ? 'dash.l' : 'dash.r')
    expect(wayOf(0.5, 1, 0)).toBe('dash.f')
    expect(wayOf(0.5, -1, 0)).toBe('dash.b')
  })
})

describe('the clock', () => {
  it('starts loaded, lands when the push is nearly spent, never goes back and ends with the clip', () => {
    for (const whole of [1, 1.27]) {
      expect(clipTime(0, whole, 0.767)).toBe(TIME.from)
      expect(clipTime(whole * TIME.spin, whole, 0.767)).toBeCloseTo(TIME.land, 6)
      expect(clipTime(whole + 1, whole, 0.767)).toBe(0.767)
      for (let t = 0, was = 0; t < whole; t += 0.01) {
        const now = clipTime(t, whole, 0.767)
        expect(now).toBeGreaterThanOrEqual(was)
        expect(now - was).toBeLessThan(0.11)
        was = now
      }
    }
  })
})

describe('the body', () => {
  const slid = (rows: { slide: number }[]): number => rows.reduce((a, r) => a + r.slide, 0)

  it('spins upright without the feature, whichever way it is sent, with its back to the foe', () => {
    for (const [, x, z] of TO) {
      const { rows } = dodge('fire', x, z)
      expect(rows[8].state).toBe('move:Dodge_Torso_Spin')
      expect(Math.min(...rows.map((r) => r.head))).toBeGreaterThan(1)
      expect(rows.some((r) => r.away)).toBe(true)
    }
  })

  for (const name of BODIES) {
    it(`${name}: goes over the way it is sent, and is up again`, () => {
      mount()
      for (const [way, x, z] of TO) {
        for (const yaw of [0, 2.2]) {
          const { rows } = dodge(name, ...turned(x, z, yaw), { yaw })
          if (process.env.VERBOSE) console.log(name, way, yaw, `head ${Math.min(...rows.map((r) => r.head)).toFixed(2)}, deepest ${Math.max(...rows.map((r) => r.deep)).toFixed(2)}, slid ${slid(rows).toFixed(2)}`)
          expect(new Set(rows.map((r) => r.state)), way).toEqual(new Set([`move:${way}`]))
          expect(Math.min(...rows.map((r) => r.head)), `${way}: the head goes under`).toBeLessThan(0.6)
          expect(Math.max(...rows.map((r) => r.deep)), `${way}: nothing is in the ground`).toBeLessThan(-0.03)
          expect(slid(rows), `${way}: the boots are off the ground while it goes fast`).toBeLessThan(1.3)
          expect(rows.some((r) => r.away), `${way}: its back is not turned`).toBe(false)
          expect(rows.every((r) => r.lift === 0)).toBe(true)
          expect(rows.at(-1)!.head, `${way}: up again`).toBeGreaterThan(1.3)
        }
      }
    }, 20_000)
  }

  it('does the same at 30 pictures a second', () => {
    mount()
    const { rows } = dodge('air', 1, 0, { dt: 1 / 30 })
    expect(rows[2].state).toBe('move:dash.l')
    expect(rows.at(-1)!.head).toBeGreaterThan(1.3)
  })

  it('knows the spin that is turned about for the left', () => {
    mount()
    const mirrored = lib('fire').named('BendWS_S04_DodgeSpinMirror_v02') ? 'BendWS_S04_DodgeSpinMirror_v02' : 'dodge.spin'
    expect(dodge('fire', 1, 0, { clip: mirrored }).rows[4].state).toBe('move:dash.l')
  })

  it('leaves every other move alone', () => {
    mount()
    expect(dodge('fire', 1, 0, { id: 'fire-axe' }).rows[4].state).toBe('move:Dodge_Torso_Spin')
  })
})

it('gives both seams back', () => {
  const { update } = MotionDrive.prototype
  const { state } = MoveRunner.prototype
  mount()
  expect(MotionDrive.prototype.update).not.toBe(update)
  offs.pop()!()
  expect(MotionDrive.prototype.update).toBe(update)
  expect(MoveRunner.prototype.state).toBe(state)
})

it('makes next to nothing in a tick', () => {
  const cost = [false, true].map((on) => {
    if (on) mount()
    const { hero } = dodge('fire', 1, 0)
    const { holder, state, drive } = hero
    const move = { id: 'dodge', serial: 5, dirX: 1, dirZ: 0 } as unknown as Move
    const runner = { sides: [{ actor: { id: 1 }, f: { state: move } }] } as unknown as MoveRunner
    const told: Shown = { clip: 'Dodge_Torso_Spin', t: 0, serial: 5, lift: 0, legs: 0 }
    holder.matrixWorldAutoUpdate = false
    let i = 0
    const run = (n: number): void => {
      for (; n > 0; n--, i++) {
        if (i % 33 === 0) (move as { serial: number }).serial = ++told.serial
        told.t = ((i % 33) / 60) * 1.83
        show(state, told)
        MoveRunner.prototype.state.call(runner, 1)
        holder.matrixWorld.elements[12] += 0.1
        drive.follow(holder.matrixWorld.elements, dt)
        drive.update(dt, state)
      }
    }
    run(6000)
    return Array.from({ length: 41 }, () => {
      const before = process.memoryUsage().heapUsed
      run(150)
      return (process.memoryUsage().heapUsed - before) / 150
    }).sort((a, b) => a - b)[20]
  })
  if (process.env.VERBOSE) console.log('bytes a tick', cost.map(Math.round))
  expect(cost[1]).toBeLessThan(6000)
  expect(cost[1] - cost[0]).toBeLessThan(500)
}, 30_000)

it('uses only names of our own (the seam says the engine\'s older ones)', () => {
  const folder = new URL('../src/features/dodge-four-ways/', import.meta.url)
  for (const f of readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((n) => /\.(ts|md|cjs)$/.test(n) && n !== 'seam.ts')) expect(readFileSync(new URL(f, folder), 'utf8').match(BANNED), f).toBeNull()
})
