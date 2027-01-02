// The hero on the main menu (src/features/menu-hero-alive): the shipped bodies through the menu's own `Standing`, and what is
// measured is where their bones are.
import { readFileSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { Group, Quaternion, Vector3 } from 'three'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { HeroFace, rememberParts } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import { TURNED, inside } from '../src/features/menu-hero-alive/body.ts'
import plugin from '../src/features/menu-hero-alive/register.ts'
import { HAND, WAIT, Waiting, breath } from '../src/features/menu-hero-alive/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { buildBody, freshBody } from '../src/game/bending-body.ts'
import { makeCaptainState, type Captain } from '../src/game/captain.ts'
import type { ElementId } from '../src/game/elements.ts'
import { LibraryShelf, wearMotion } from '../src/game/motion-body.ts'
import { readMotion } from '../src/game/motion-glb.ts'
import { BONES, CLOTH_START } from '../src/game/motion-rig.ts'
import * as settings from '../src/game/settings.ts'
import { Standing } from '../src/hub/standing.ts'

const DT = 1 / 60
const own = { update: Standing.prototype.update, step: FaceClock.prototype.step, find: HeroFace.find }
let off: (() => void) | undefined
/** What the settings page does when its switch is used. */
let calm: (less: boolean) => void = () => {}
const mount = (less = false): void => {
  const now = { ...settings.getSettings(), reduceMotion: less }
  vi.spyOn(settings, 'getSettings').mockReturnValue(now)
  vi.spyOn(settings, 'onSettingsChange').mockImplementation((f) => { calm = (reduceMotion) => f({ ...now, reduceMotion }); return () => {} })
  off = plugin.mount!({} as FeatureContext) as () => void
}
const unmount = (): void => { off?.(); off = undefined }

const bytes = (path: string): ArrayBuffer => {
  const d = readFileSync(`public/models/forge/${path}.glb`)
  return d.buffer.slice(d.byteOffset, d.byteOffset + d.length) as ArrayBuffer
}
const shelf = new LibraryShelf()
const models = new Map<string, Awaited<ReturnType<typeof buildBody>>[1]>()

beforeAll(async () => {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  const real = globalThis.fetch
  vi.stubGlobal('fetch', (input: RequestInfo, o?: RequestInit) => String((input as Request).url ?? input).startsWith('blob:') ? real(input, o) : Promise.resolve(new Response(null, { status: 404 })))
  for (const pack of ['locomotion', 'fire_bending']) {
    const { rest, scale, clips } = readMotion(bytes('packs/' + pack))
    shelf.add({ from: 'pack', rest, scale, clips })
  }
  for (const id of ['earth', 'fire', 'water', 'air', 'fire_samurai']) models.set(id, (await buildBody(bytes('fighters/' + id), 'site'))[1])
}, 60_000)
afterAll(() => vi.unstubAllGlobals())
afterEach(() => {
  unmount()
  vi.restoreAllMocks()
})

/** One of the menu's heroes on their turntable. */
class Stage {
  readonly cap: Captain
  readonly table = new Group()
  readonly standing: Standing
  t = 0
  constructor(id: string, yaw = 0.48) {
    this.cap = freshBody(models.get(id)!, id.split('_')[0] as ElementId)
    wearMotion(this.cap, shelf)
    this.standing = new Standing(this.cap)
    this.table.rotation.y = yaw
    this.table.add(this.cap.root)
  }
  step(dt = DT): void {
    this.t += dt
    this.standing.update(this.t, dt)
  }
  /** `each` after every step. */
  run(seconds: number, each?: () => void, dt = DT): this {
    for (let i = Math.round(seconds / dt); i > 0; i--) { this.step(dt); each?.() }
    return this
  }
  at(name: string): Vector3 {
    this.table.updateMatrixWorld(true)
    return this.table.worldToLocal(this.cap.root.getObjectByName(name)!.getWorldPosition(new Vector3()))
  }
  /** Where the face points, from where the body does. */
  facing(): { yaw: number; up: number } {
    this.table.updateMatrixWorld(true)
    const q = this.table.getWorldQuaternion(new Quaternion()).invert().multiply(this.cap.root.getObjectByName('Head')!.getWorldQuaternion(new Quaternion()))
    const v = new Vector3(0, 0, 1).applyQuaternion(q)
    return { yaw: Math.atan2(v.x, v.z), up: Math.asin(v.y) }
  }
  get alive() { return plugin.of(this.standing)! }
}

describe('what they do (rules)', () => {
  it('looks at you, at their hand first, and then never at the same thing twice in a row', () => {
    const w = new Waiting(3)
    const seen: number[] = []
    let was = -1
    for (let i = 0; i < 60 * 400; i++) {
      w.step(DT, -0.48)
      if (w.sight >= 0 && w.sight !== was) seen.push(w.sight)
      was = w.sight
    }
    expect(seen[0]).toBe(HAND)
    expect(new Set(seen).size).toBe(HAND + 1)
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1])
  })

  it('has the eyes there before the head, and both within what a neck and an eye can do', () => {
    for (let seed = 1; seed < 9; seed++) {
      const w = new Waiting(seed)
      let ahead = 0
      for (let i = 0; i < 60 * 60; i++) {
        w.step(DT, Math.sin(i / 300) * 3)
        expect(Math.abs(w.head.x)).toBeLessThan(WAIT.turn)
        expect(Math.abs(w.eyeYaw)).toBeLessThanOrEqual(WAIT.eye)
        expect(Math.abs(w.eyeUp)).toBeLessThanOrEqual(WAIT.eyeUp)
        // (the eyes are on their way to where the head is going)
        if (Math.abs(w.head.v) > 0.5 && Math.sign(w.eyeYaw) === Math.sign(w.head.v)) ahead++
      }
      expect(ahead).toBeGreaterThan(10)
    }
  })

  it('is the same at 30 and 120 pictures a second', () => {
    const run = (dt: number): Waiting => {
      const w = new Waiting(5)
      for (let i = Math.round(3 / dt); i > 0; i--) w.step(dt, 0.3)
      return w
    }
    expect(run(1 / 30).head.x).toBeCloseTo(run(1 / 120).head.x, 2)
  })

  it('breathes between empty and full', () => {
    let [least, most] = [1, 0]
    for (let t = 0; t < 9; t += 0.02) { least = Math.min(least, breath(t)); most = Math.max(most, breath(t)) }
    expect(least).toBeGreaterThanOrEqual(0)
    expect(least).toBeLessThan(0.01)
    expect(most).toBeGreaterThan(0.99)
    expect(most).toBeLessThanOrEqual(1)
  })
})

describe('on the menu’s own bodies', () => {
  it.each(['earth', 'fire', 'water', 'air', 'fire_samurai'])('%s shifts, looks about and lifts a hand on boots that stay put, and nothing jumps', (id) => {
    mount()
    const s = new Stage(id)
    s.step()
    const names = ['foot_l', 'foot_r', 'ball_l', 'ball_r'] as const
    const from = names.map((n) => s.at(n))
    const rows: { hand: Vector3; head: Vector3; hips: Vector3; yaw: number; flex: number }[] = []
    let slip = 0
    s.run(24, () => {
      names.forEach((n, i) => { slip = Math.max(slip, s.at(n).distanceTo(from[i])) })
      const [up, mid, end] = [s.at('upperarm_r'), s.at('lowerarm_r'), s.at('hand_r')]
      rows.push({ hand: end, head: s.at('Head'), hips: s.at('pelvis'), yaw: s.facing().yaw, flex: end.clone().sub(mid).angleTo(mid.clone().sub(up)) })
    })
    const span = (f: (r: (typeof rows)[number]) => number): number => Math.max(...rows.map(f)) - Math.min(...rows.map(f))
    expect(slip, 'boots, m').toBeLessThan(0.002)
    expect(span((r) => r.hips.x), 'hips from side to side, m').toBeGreaterThan(0.03)
    expect(span((r) => r.hips.x)).toBeLessThan(0.09)
    expect(span((r) => r.yaw), 'head').toBeGreaterThan(0.3)
    expect(span((r) => r.hand.y), 'the hand comes up, m').toBeGreaterThan(0.2)
    expect(Math.max(...rows.map((r) => r.flex)), 'elbow').toBeLessThan(2.1)
    // m/s2 of the joints: an arm that is lifted, a body that sways
    const hardest = (f: (r: (typeof rows)[number]) => Vector3): number => {
      let most = 0
      for (let i = 2; i < rows.length; i++) most = Math.max(most, f(rows[i]).clone().addScaledVector(f(rows[i - 1]), -2).add(f(rows[i - 2])).length() / DT / DT)
      return most
    }
    expect(hardest((r) => r.hand)).toBeLessThan(6)
    expect(hardest((r) => r.head)).toBeLessThan(1.5)
    expect(hardest((r) => r.hips)).toBeLessThan(1.5)
  }, 30_000)

  it('keeps looking at you while you turn them, and lets go once you are behind them', () => {
    mount()
    for (const yaw of [0.8, 0.3, -0.5, -0.9]) {
      const s = new Stage('earth', yaw).run(3)
      // (0 would be straight at the picture; the eyes do the rest)
      expect(Math.abs(s.facing().yaw + yaw), `turned by ${yaw}`).toBeLessThan(0.3)
    }
    expect(Math.abs(new Stage('earth', 2.8).run(3).facing().yaw)).toBeLessThan(0.2)
  })

  it('looks down at the hand that is held up', () => {
    mount()
    const s = new Stage('earth').run(3)
    const you = s.facing().up
    s.run(3)
    expect(s.alive.waiting.sight).toBe(HAND)
    expect(s.facing().up).toBeLessThan(you - 0.25)
  })

  it('moves the eyes of the face it finds, and only that one’s', () => {
    mount()
    const s = new Stage('earth')
    for (const p of s.cap.lod.parts()) rememberParts(p.geo)
    const face = HeroFace.find(s.cap.root, 7)!
    const other = new FaceClock(7)
    const plain = new FaceClock(7)
    const state = makeCaptainState()
    let most = 0
    s.run(8, () => {
      const w = face.clock.step(DT, state)
      expect(Math.abs(w.yaw)).toBeLessThanOrEqual(0.17)
      most = Math.max(most, Math.abs(w.yaw - other.step(DT, state).yaw))
      own.step.call(plain, DT, state)
      expect(other.weights).toEqual(plain.weights)
    })
    expect(most).toBeGreaterThan(0.08)
    face.dispose()
  })

  it('gives way to a move that is tapped, and comes back after it', () => {
    mount()
    const s = new Stage('earth').run(1)
    s.standing.play('fire.arc.l')
    let most = 0
    s.run(5, () => { most = Math.max(most, inside(s.standing).weight) })
    expect(most).toBe(1)
    expect(s.standing.playing).toBe(false)
    expect(s.alive.share).toBe(1)
  })
})

describe('leaves alone', () => {
  // (no two bodies' cloth blows alike)
  const turns = (s: Stage): number[] => inside(s.standing).bones.filter(({ bone }) => BONES.slice(0, CLOTH_START).includes(bone.name)).flatMap(({ bone, q, p }) => [...bone.quaternion.toArray(), ...bone.position.toArray(), ...q.toArray(), ...p.toArray()])

  it('whoever wants less motion: the menu’s own pose, to the last bit', () => {
    const plain = turns(new Stage('earth').run(6))
    mount(true)
    expect(turns(new Stage('earth').run(6))).toEqual(plain)
    // (asked for while they stand there)
    calm(false)
    const s = new Stage('earth').run(5)
    calm(true)
    s.run(1)
    const { bones } = inside(s.standing)
    const was = inside(new Stage('earth').standing).bones
    bones.forEach(({ q, p }, i) => {
      expect(q.angleTo(was[i].q)).toBeLessThan(1e-3)
      expect(p.distanceTo(was[i].p)).toBeLessThan(1e-6)
    })
  })

  it('everything, once it is switched off', () => {
    mount()
    const s = new Stage('earth').run(5)
    unmount()
    expect(Standing.prototype.update).toBe(own.update)
    expect(FaceClock.prototype.step).toBe(own.step)
    expect(HeroFace.find).toBe(own.find)
    s.run(0.1)
    expect(plugin.of(s.standing)).toBeUndefined()
    const was = inside(new Stage('earth').standing).bones
    inside(s.standing).bones.forEach(({ q }, i) => expect(q.angleTo(was[i].q)).toBeLessThan(1e-3))
  })

  it('knows every bone it turns', () => {
    expect(TURNED.every((i) => i > 0 && BONES[i])).toBe(true)
    expect(new Set(TURNED).size).toBe(TURNED.length)
  })
})

it('makes next to no garbage', () => {
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc') as () => void
  const cost = (): number => {
    const s = new Stage('earth').run(10)
    let least = Infinity
    for (let k = 0; k < 4; k++) {
      gc()
      const from = process.memoryUsage().heapUsed
      s.run(5)
      least = Math.min(least, (process.memoryUsage().heapUsed - from) / 300)
    }
    return least
  }
  const before = cost()
  mount()
  const more = cost() - before
  console.log(`menu-hero-alive: ${Math.round(more)} bytes a picture more (${Math.round(before)} without it)`)
  // (all of the menu's hero is held to what a motion graph may make in a fight)
  expect(more).toBeLessThan(2000)
  expect(before + more).toBeLessThan(6000)
})
