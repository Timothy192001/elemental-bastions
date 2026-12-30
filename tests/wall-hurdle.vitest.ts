// The hurdle over a low wall (src/features/wall-hurdle): the game's own vault rules (traverse.ts) carry a real fighter's
// bones over a wall, and what is measured is what those bones do.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import plugin from '../src/features/wall-hurdle/register.ts'
import { hurdleAt, lowAt, PARTS, peakOver, shareAt } from '../src/features/wall-hurdle/rules.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { CaptainState } from '../src/game/captain.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'
import { RUINS } from '../src/game/ruins.ts'
import { findVault, VAULT, vaultHeight, type LowObstacle, type VaultPlan } from '../src/game/traverse.ts'

const DEG = 180 / Math.PI
const SIDES = ['fire', 'water', 'earth', 'air'] as const
const RADIUS = 0.55
const SPRINT = 9.6
const libs = new Map<string, FullLibrary>()
const libOf = (el: string): FullLibrary => {
  if (!libs.has(el)) libs.set(el, fighter(el))
  return libs.get(el)!
}
const kept = RUINS.slice()
let undo: void | (() => void)
afterEach(() => { undo?.(); undo = undefined; RUINS.length = 0; RUINS.push(...kept) })

/** A fighter who runs along +Z at walls that lie across the way, on the game's own rules for them (`tryVault`, `stepVault`). */
class Runner {
  readonly hero: TestHero
  private vault: (VaultPlan & { t: number; dur: number; from: number }) | null = null
  constructor(readonly el: string, readonly speed: number, readonly walls: LowObstacle[], z = 0, readonly dt = 1 / 60) {
    this.hero = new TestHero(libOf(el), false)
    this.hero.holder.position.z = z
    RUINS.length = 0
    for (const w of walls) RUINS.push({ kind: 'wall', x: w.x, z: w.z, yaw: 0, r: 2, pieces: [], colliders: [], low: [w] })
  }

  mount(): this {
    const p = this.hero.holder.position
    undo = plugin.mount!({ element: this.el, player: () => ({ x: p.x, y: 0, z: p.z, yaw: 0, hp: 1, maxHp: 1 }) } as unknown as FeatureContext)
    return this
  }

  get over(): boolean { return !!this.vault }

  tick(more: Partial<CaptainState> = {}): void {
    const { hero, dt, speed } = this
    const { holder, drive, state } = hero
    const p = holder.position
    let landed = false
    if (this.vault) {
      const v = this.vault
      v.t += dt
      const s = Math.min(1, v.t / v.dur)
      p.z = v.from + (v.toZ - v.from) * s
      p.y = vaultHeight(s, v.top, this.el === 'air' ? VAULT.air.lift : VAULT.lift)
      if (s >= 1) { this.vault = null; p.y = 0; landed = true }
    } else {
      p.z += speed * dt
      const plan = findVault(p.x, p.z, 0, speed, speed, RADIUS, this.walls, () => false)
      if (plan) this.vault = { ...plan, t: 0, from: p.z, dur: Math.max(this.el === 'air' ? VAULT.air.time : VAULT.time, (plan.dist / speed) * 0.9) }
    }
    holder.updateMatrixWorld(true)
    Object.assign(state, { speed, grounded: !this.vault || this.vault.t === 0, vy: 0, height: p.y, landed, blocking: false, stunned: false }, more)
    drive.follow(holder.matrixWorld.elements, dt)
    drive.wish(0, 1, speed > 6)
    drive.update(dt, state)
    holder.updateMatrixWorld(true)
  }

  hang(a: string, b: string): number {
    const p = this.hero.at(a)
    const q = this.hero.at(b)
    return Math.atan2(q.z - p.z, p.y - q.y) * DEG
  }

  look() {
    const { hero } = this
    const thighs = [this.hang('thigh_l', 'calf_l'), this.hang('thigh_r', 'calf_r')]
    const shins = [this.hang('calf_l', 'foot_l'), this.hang('calf_r', 'foot_r')]
    return {
      z: hero.holder.position.z, y: hero.holder.position.y, over: this.over, thighs, shins,
      hips: hero.at('pelvis').y, lean: -this.hang('neck_01', 'pelvis'),
      feet: ['ball_l', 'foot_l', 'ball_r', 'foot_r'].map((n) => { const v = hero.at(n); return [v.x, v.y, v.z] }),
      hands: ['hand_l', 'hand_r'].map((n) => hero.at(n, true).z),
    }
  }
}

const wallAt = (z: number, h = 0.7, r = 0.41): LowObstacle => ({ x: 0, z, r, h })
/** The run-up, the crossing and the way on. */
function cross(el: string, speed: number, wall: LowObstacle, from: number, on = true, dt = 1 / 60) {
  const r = new Runner(el, speed, [wall], from, dt)
  if (on) r.mount()
  const rows: ReturnType<Runner['look']>[] = []
  let turned = 0
  let was = r.hero.turns()
  let after = 0
  for (let i = 0; i < 400 && after < 0.35; i++) {
    r.tick()
    const now = r.hero.turns()
    const l = r.look()
    if (r.over || after > 0) {
      for (let b = 0; b < now.length; b += 4) turned = Math.max(turned, 2 * Math.acos(Math.min(1, Math.abs(now[b] * was[b] + now[b + 1] * was[b + 1] + now[b + 2] * was[b + 2] + now[b + 3] * was[b + 3]))) * DEG)
    }
    if (r.over) rows.push(l)
    else if (rows.length) { rows.push(l); after += dt }
    was = now
  }
  undo?.()
  undo = undefined
  return { rows, turned }
}

describe('the rules', () => {
  it('tell the wall and how much of the way over is done from the height alone', () => {
    for (const light of [false, true]) for (const h of [0.4, 0.7, 1.1]) for (const speed of [4, 9.6]) {
      const wall = wallAt(20, h)
      const from = 20 - 0.41 - RADIUS - 0.8
      const plan = findVault(0, from, 0, 1, speed, RADIUS, [wall], () => false)!
      const lift = light ? VAULT.air.lift : VAULT.lift
      for (const s of [0.03, 0.1, 0.2]) {
        expect(peakOver(0, from + plan.dist * s, 0, speed, vaultHeight(s, plan.top, lift), light, [wallAt(24, 1), wall])).toBeCloseTo(h + lift, 5)
      }
      for (const s of [0, 0.03, 0.3, 0.5, 0.8, 1]) expect(shareAt(vaultHeight(s, plan.top, lift), h + lift, s > 0.5)).toBeCloseTo(s, 5)
    }
    // no wall, one off the line, one too high to cross
    for (const lows of [[], [{ ...wallAt(20), x: 1 }], [wallAt(20, 1.3)]]) expect(peakOver(0, 19, 0, 9, 0.1, false, lows)).toBe(0)
  })

  it('go from the push-off to the ground without a step or a rest', () => {
    const a = new Float64Array(PARTS)
    const b = new Float64Array(PARTS)
    for (let s = 0; s < 1; s += 0.02) {
      hurdleAt(a, s)
      hurdleAt(b, s + 0.02)
      expect(Math.max(...a.map((v, i) => Math.abs(v - b[i])))).toBeLessThan(14)
      // (it sets out and arrives softly)
      if (s > 0.03 && s < 0.95) expect(Math.max(...a.slice(0, 4).map((v, i) => Math.abs(v - b[i])))).toBeGreaterThan(0.8)
    }
    expect([lowAt(0), lowAt(0.5), lowAt(1)]).toEqual([0, 1, 0])
  })
})

describe('over a wall', () => {
  it('both feet clear it, whatever its height, the pace and the step it is met on', () => {
    let least = Infinity
    for (const el of SIDES) for (const speed of [4.5, SPRINT]) for (const h of [0.41, 0.75, 1.09]) for (let k = 0; k < 4; k++) {
      const wall = wallAt(14, h, 0.35 + 0.08 * k)
      const { rows } = cross(el, speed, wall, k * 0.9)
      let low = Infinity
      for (const r of rows) for (const f of r.feet) if (Math.abs(f[2] - wall.z) < wall.r) low = Math.min(low, f[1] - h)
      least = Math.min(least, low)
      for (const r of rows) expect(Math.min(r.feet[0][1], r.feet[2][1])).toBeGreaterThan(-0.01)
      expect(low, `${el} ${speed} m/s over ${h} m, step ${k}`).toBeGreaterThan(0.08)
    }
    console.info(`least room between a foot and the wall: ${(least * 100).toFixed(0)} cm`)
  }, 60000)

  it('is a hurdle: a leg out ahead, the other round the side, the chest down, and no frozen legs', () => {
    for (const el of SIDES) for (const speed of [4.5, SPRINT]) {
      const plain = cross(el, speed, wallAt(14), 0, false)
      const now = cross(el, speed, wallAt(14), 0)
      const air = now.rows.filter((r) => r.over)
      const best = (f: (r: (typeof air)[0]) => number, rows = air) => Math.max(...rows.map(f))
      // the foot of the lead leg is as high as its knee, and well ahead of the hips
      expect(best((r) => Math.max(...[0, 1].map((s) => Math.min(r.thighs[s], r.shins[s])))), el).toBeGreaterThan(55)
      expect(best((r) => r.lean), el).toBeGreaterThan(best((r) => r.lean, plain.rows.filter((r) => r.over)) + 6)
      // the trailing foot swings out to its side
      const wide = (rows: typeof air) => best((r) => Math.max(Math.abs(r.feet[1][0]), Math.abs(r.feet[3][0])), rows)
      expect(wide(air), el).toBeGreaterThan(wide(plain.rows) + 0.1)
      // it skims the wall
      expect(best((r) => r.hips), el).toBeLessThan(best((r) => r.hips, plain.rows) - 0.15)
      // the legs never stop on the way
      const still = (rows: typeof air) => rows.filter((r, i) => i > 0 && r.thighs.every((t, s) => Math.abs(t - rows[i - 1].thighs[s]) < 0.6) && r.shins.every((t, s) => Math.abs(t - rows[i - 1].shins[s]) < 0.6)).length
      console.info(`${el} ${speed}: ticks with frozen legs ${still(plain.rows)} -> ${still(now.rows)}, sharpest turn of a bone ${plain.turned.toFixed(0)} -> ${now.turned.toFixed(0)} deg, lean ${best((r) => r.lean, plain.rows.filter((r) => r.over)).toFixed(0)} -> ${best((r) => r.lean).toFixed(0)}, wide ${wide(plain.rows).toFixed(2)} -> ${wide(air).toFixed(2)}`)
      expect(still(now.rows), el).toBeLessThan(2)
      expect(now.turned, el).toBeLessThan(Math.max(46, plain.turned + 4))
    }
  }, 60000)

  it('comes down on the lead foot, low and ahead, and runs on', () => {
    const slides: number[] = []
    let most = 0
    for (const el of SIDES) for (const speed of [4.5, SPRINT]) for (const k of [0, 1, 2]) {
      const { rows } = cross(el, speed, wallAt(14), k * 0.7)
      const land = rows.findIndex((r) => !r.over)
      const [a, b] = [rows[land].feet[0], rows[land].feet[2]]
      const [first, other] = a[1] < b[1] ? [a, b] : [b, a]
      const s = `${el} ${speed} step ${k}: ${first.map((v) => v.toFixed(2))} / ${other.map((v) => v.toFixed(2))}`
      expect(first[1], s).toBeLessThan(0.2)
      expect(other[1], s).toBeGreaterThan(0.25)
      // the leg that landed carries the body: it does not slide on with it
      let slid = 0
      const side = first === a ? 0 : 2
      for (let i = land + 1; i < land + 6; i++) if (rows[i].feet[side][1] < 0.09) slid = Math.max(slid, Math.abs(rows[i].feet[side][2] - rows[i - 1].feet[side][2]))
      slides.push(slid)
      most = Math.max(most, slid)
    }
    // (before: 11 cm a tick in the middle case, 31 at worst)
    slides.sort((a, b) => a - b)
    console.info(`the foot that landed slides on, a tick: ${(slides[slides.length >> 1] * 100).toFixed(0)} cm, at most ${(most * 100).toFixed(0)}`)
    expect(slides[slides.length >> 1]).toBeLessThan(0.08)
    expect(most).toBeLessThan(0.15)
  }, 60000)

  it('is the same crossing at 30 and at 120 frames a second', () => {
    for (const dt of [1 / 30, 1 / 120]) {
      const { rows } = cross('fire', SPRINT, wallAt(14), 0, true, dt)
      const air = rows.filter((r) => r.over)
      expect(Math.max(...air.map((r) => r.lean))).toBeGreaterThan(35)
      for (const r of rows) for (const f of r.feet) if (Math.abs(f[2] - 14) < 0.41) expect(f[1]).toBeGreaterThan(0.75)
    }
  })

  it('goes on when a taller wall beside it holds the hero back and lets them go on the far side', () => {
    const go = (on: boolean) => {
      const r = new Runner('fire', SPRINT, [wallAt(14)])
      if (on) r.mount()
      for (let i = 0; i < 300 && !r.over; i++) r.tick()
      for (let i = 0; i < 12; i++) r.tick()
      const before = r.look()
      r.hero.drive.reset()
      r.tick()
      const now = r.look()
      // ... and given to somebody who stands
      r.hero.drive.reset()
      Object.assign(r.hero.state, { grounded: true, height: 0 })
      for (let i = 0; i < 20; i++) r.hero.frame(0)
      const stands = r.hero.turns()
      undo?.()
      undo = undefined
      return { before, now, stands }
    }
    const { before, now, stands } = go(true)
    for (const s of [0, 1]) expect(Math.abs(now.thighs[s] - before.thighs[s])).toBeLessThan(20)
    expect(Math.abs(now.lean - before.lean)).toBeLessThan(14)
    const plain = go(false).stands
    expect(Math.max(...plain.map((v, i) => Math.abs(v - stands[i])))).toBeLessThan(0.02)
  })

  it('never piles up when the hero is held in place on the way over and the motion graph starts one blend after another', () => {
    const r = new Runner('fire', SPRINT, [wallAt(14)]).mount()
    for (let i = 0; i < 300 && !r.over; i++) r.tick()
    for (let i = 0; i < 6; i++) r.tick()
    for (let i = 0; i < 18 && r.over; i++) {
      // (stuck, let go, stuck: as against the side of a taller wall)
      r.hero.drive.body.event({ kind: 'hit', side: 'front', strength: 0.2 })
      if (i === 5) r.hero.drive.reset()
      r.tick()
      const l = r.look()
      expect(l.lean, `tick ${i}`).toBeLessThan(62)
      expect(l.hips - l.y, `tick ${i}`).toBeGreaterThan(0.5)
    }
  })

  it('gives way to a guard on the way over', () => {
    const go = (on: boolean) => {
      const r = new Runner('water', SPRINT, [wallAt(14)])
      if (on) r.mount()
      for (let i = 0; i < 300 && !r.over; i++) r.tick()
      for (let i = 0; i < 8; i++) r.tick()
      for (let i = 0; i < 14; i++) r.tick({ blocking: true })
      const t = r.hero.turns()
      undo?.()
      undo = undefined
      return t
    }
    const [a, b] = [go(false), go(true)]
    expect(Math.max(...a.map((v, i) => Math.abs(v - b[i])))).toBeLessThan(0.15)
  })
})

describe('everything else', () => {
  it('a run past walls, a jump and a fall are as they were, to the last bit', () => {
    const go = (on: boolean) => {
      // (one wall off to the side, one that is too high)
      const r = new Runner('fire', SPRINT, [{ ...wallAt(6), x: 1.2 }, wallAt(12, 1.4)])
      if (on) r.mount()
      const all: number[] = []
      for (let i = 0; i < 110; i++) {
        const t = (i - 40) / 60
        const up = t > 0 && t < 0.6
        r.tick(up ? { grounded: false, jumped: i === 41, vy: 6 - 20 * t, height: Math.max(0.01, 6 * t - 10 * t * t) } : {})
        all.push(...r.hero.turns())
      }
      undo?.()
      undo = undefined
      return all
    }
    expect(go(true)).toEqual(go(false))
  })

  it('is gone when it is taken out', () => {
    const a = cross('earth', SPRINT, wallAt(14), 0, false)
    cross('earth', SPRINT, wallAt(14), 0)
    expect(cross('earth', SPRINT, wallAt(14), 0, false)).toEqual(a)
  })

  it('makes next to no garbage, one wall after another', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const measure = (on: boolean): number => {
      const r = new Runner('air', SPRINT, Array.from({ length: 700 }, (_, i) => wallAt(10 + i * 8)))
      if (on) r.mount()
      for (let i = 0; i < 1500; i++) r.tick()
      let least = Infinity
      for (let k = 0; k < 5; k++) {
        gc()
        const from = process.memoryUsage().heapUsed
        for (let i = 0; i < 400; i++) r.tick()
        least = Math.min(least, (process.memoryUsage().heapUsed - from) / 400)
      }
      undo?.()
      undo = undefined
      return least
    }
    const plain = measure(false)
    const now = measure(true)
    console.info(`bytes a tick, a wall every 8 m: ${plain.toFixed(0)} -> ${now.toFixed(0)}`)
    expect(now).toBeLessThan(6000)
    expect(now - plain).toBeLessThan(400)
  }, 60000)
})
