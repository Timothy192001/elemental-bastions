// The action camera (src/features/claude-ref-action-camera): its rules, and the plugin itself on a real three.js camera that
// is placed anew every frame the way the game does it. `npm run test:features`
import { readFileSync, readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MoveRunner } from '../src/features/charged-techniques/seam.ts'
import { createActionCamera } from '../src/features/claude-ref-action-camera/register.ts'
import { ACTION, ActionFrame, newFrame, ramp } from '../src/features/claude-ref-action-camera/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { AudioBus } from '../src/game/audio.ts'
import { REACH, keepOut } from '../src/game/camera.ts'
import { GameFeel } from '../src/game/feel.ts'
import { chargeNow, showCharge } from '../src/game/hold-charge.ts'
import { portraitShare } from '../src/game/portrait-cam.ts'
import * as settings from '../src/game/settings.ts'

const DEG = Math.PI / 180
const DT = 1 / 60
const WIDE = 844 / 390
const TALL = 390 / 844

/** A run of the rules alone: `vx`, `vz` m/s at time t, the camera looking along +Z (so the picture's right is -X). */
function run(o: { seconds: number; dt?: (i: number) => number; v?: (t: number) => [number, number]; charge?: (t: number) => number; cast?: (t: number, was: number) => boolean; set?: Partial<ReturnType<typeof newFrame>> }, each?: (t: number, a: ActionFrame) => void): ActionFrame {
  const a = new ActionFrame()
  const f = Object.assign(newFrame(), { live: true, aspect: WIDE }, o.set)
  let was = 0
  for (let i = 0, t = 0; t < o.seconds; i++) {
    f.dt = o.dt?.(i) ?? DT
    t += f.dt
    const [vx, vz] = o.v?.(t) ?? [0, 0]
    f.x += vx * f.dt
    f.z += vz * f.dt
    f.charge = o.charge?.(t) ?? -1
    if (o.cast?.(t, was)) a.cast()
    was = t
    a.step(f)
    each?.(t, a)
  }
  return a
}

describe('the rules', () => {
  it('open the view at a sprint and leave a walk alone', () => {
    expect(run({ seconds: 3, v: () => [0, 5.2] }).fov).toBeCloseTo(0, 6)
    const fight = run({ seconds: 3, v: () => [0, 6.9] }).fov
    const road = run({ seconds: 3, v: () => [0, 9.2] }).fov
    expect(fight).toBeGreaterThan(1.5)
    expect(road).toBeGreaterThan(fight + 1)
    expect(road).toBeCloseTo(ACTION.run.fov, 1)
    // straight on there is no swing and no lean
    const straight = run({ seconds: 3, v: () => [0, 9.2] })
    expect(Math.abs(straight.roll) + Math.abs(straight.turn) + Math.abs(straight.eyeX)).toBeLessThan(1e-9)
  })

  it('are there soon, start and end softly, never overshoot and come back to nothing', () => {
    let was = 0
    let speed = 0
    let atHalf = 0
    let most = 0
    const a = run({ seconds: 5, v: (t) => [0, t < 2.5 ? 9.2 : 0] }, (t, s) => {
      const now = (s.fov - was) / DT
      expect(Math.abs(now - speed), `a jerk at ${t.toFixed(2)}`).toBeLessThan(2.5)
      speed = now
      was = s.fov
      most = Math.max(most, s.fov)
      if (t <= 0.6) atHalf = s.fov
    })
    expect(atHalf).toBeGreaterThan(ACTION.run.fov * 0.7)
    expect(most).toBeLessThanOrEqual(ACTION.run.fov + 1e-9)
    expect(Math.abs(a.fov)).toBeLessThan(0.01)
  })

  it('look the same at 30, 60 and 120 frames a second, and with an uneven clock', () => {
    const v = (): [number, number] => [-4, 6]
    const at = (dt: (i: number) => number) => run({ seconds: 0.5, dt, v })
    const good = at(() => 1 / 120)
    for (const [name, other] of [['30', at(() => 1 / 30)], ['60', at(() => DT)], ['uneven', at((i) => (i % 3 ? 0.012 : 0.026))]] as const) {
      expect(Math.abs(other.fov - good.fov), name).toBeLessThan(0.45)
      expect(Math.abs(other.roll - good.roll), name).toBeLessThan(0.15 * DEG)
    }
    // a steady run under a clock that jumps about: the picture stands still
    let least = Infinity
    let most = -Infinity
    run({ seconds: 6, dt: (i) => DT + (i % 2 ? 0.003 : -0.003), v }, (t, s) => {
      if (t < 3) return
      least = Math.min(least, s.fov)
      most = Math.max(most, s.fov)
    })
    expect(most - least).toBeLessThan(0.01)
  })

  it('swing out, turn and lean the way they strafe, the same to both sides', () => {
    // (looking along +Z the picture's right is -X)
    const right = run({ seconds: 2, v: () => [-6.5, 0] })
    const left = run({ seconds: 2, v: () => [6.5, 0] })
    expect(right.eyeX).toBeLessThan(-0.05)
    expect(right.turn).toBeLessThan(-1 * DEG)
    expect(right.roll).toBeLessThan(-1 * DEG)
    expect(Math.abs(right.roll)).toBeLessThan(1.5 * DEG)
    expect(left.eyeX).toBeCloseTo(-right.eyeX, 9)
    expect(left.turn).toBeCloseTo(-right.turn, 9)
    expect(left.roll).toBeCloseTo(-right.roll, 9)
    // a stick thrown from side to side four times a second is no rocking boat
    let step = 0
    let was = 0
    run({ seconds: 3, v: (t) => [Math.sin(t * 8 * Math.PI) > 0 ? 6.5 : -6.5, 0] }, (_t, s) => {
      step = Math.max(step, Math.abs(s.roll - was))
      was = s.roll
    })
    expect(step).toBeLessThan(0.2 * DEG)
  })

  it('settle on a cast: narrower, nearer, and calmer than the run', () => {
    const held = run({ seconds: 2, charge: () => 1 })
    expect(held.fov).toBeCloseTo(-ACTION.cast.fov, 1)
    expect(held.eyeZ).toBeGreaterThan(0.05)
    const sprint = (): [number, number] => [-5, 7]
    const free = run({ seconds: 2, v: sprint })
    const casting = run({ seconds: 2, v: sprint, charge: () => 0.6 })
    expect(casting.fov).toBeLessThan(0)
    expect(Math.abs(casting.roll)).toBeLessThan(Math.abs(free.roll) * 0.7)
    // one throw: in, and out again by itself
    let least = 0
    const once = run({ seconds: 3, cast: (t, was) => t >= 0.5 && was < 0.5 }, (_t, s) => void (least = Math.min(least, s.fov)))
    expect(least).toBeLessThan(-1.5)
    expect(Math.abs(once.fov)).toBeLessThan(0.02)
    // throw after throw (three a second) is one focus, not a pump
    let near = -Infinity
    let far = Infinity
    run({ seconds: 5, cast: (t, was) => Math.floor(t * 3) > Math.floor(was * 3) }, (t, s) => {
      if (t < 1.5) return
      near = Math.max(near, s.fov)
      far = Math.min(far, s.fov)
    })
    expect(near - far).toBeLessThan(0.3)
  })

  it('let go for a filmed moment, high flight, a wall at the back, and where nobody lives', () => {
    const v = (): [number, number] => [-5, 7]
    for (const set of [{ off: 3 }, { live: false }, { dist: 1.2 }]) {
      const a = run({ seconds: 2, v, charge: () => 1, set })
      expect(Math.abs(a.fov) + Math.abs(a.roll) + Math.abs(a.eyeX) + Math.abs(a.eyeZ), JSON.stringify(set)).toBeLessThan(1e-9)
    }
    expect(run({ seconds: 2, v: () => [0, 9], set: { y: 6 } }).fov).toBeCloseTo(0, 6)
    // the player's own widest setting is not pushed past the limit
    expect(run({ seconds: 2, v: () => [0, 9], set: { fov: 86 } }).fov).toBeLessThanOrEqual(ACTION.widest - 86 + 1e-9)
  })

  it('take a new round, or a step through the air, for no run', () => {
    const a = new ActionFrame()
    const f = Object.assign(newFrame(), { live: true, dt: DT })
    for (let i = 0; i < 60; i++) {
      if (i === 30) f.x += 12
      a.step(f)
      expect(Math.abs(a.fov) + Math.abs(a.roll)).toBeLessThan(1e-9)
    }
  })

  it('keep an upright phone on its middle line', () => {
    const a = run({ seconds: 2, v: () => [-6.5, 0], set: { aspect: TALL, upright: portraitShare(TALL) } })
    expect(Math.abs(a.eyeX) + Math.abs(a.eyeZ) + Math.abs(a.turn)).toBeLessThan(1e-9)
    expect(Math.abs(a.roll)).toBeGreaterThan(1 * DEG)
  })

  it('never bring a corner of the lens into a wall the game keeps its camera off', () => {
    const near = 0.12
    let most = 0
    for (const aspect of [TALL, 1, 1.6, WIDE, 2.4])
      for (const fov of [50, 58, 66, 75, 83]) {
        for (let yaw = 0; yaw < 6.2; yaw += 0.5)
          run({ seconds: 1, v: () => [-6 * Math.cos(yaw), 6 * Math.sin(yaw)], charge: () => 1, set: { aspect, fov, yaw } }, (_t, s) => {
            const moved = Math.hypot(s.eyeX, s.eyeZ)
            // (measured anew, not with the rules' own `eyeRoom`)
            const t = Math.tan(((fov + s.fov) * DEG) / 2)
            const corner = near * Math.hypot(1, t, t * aspect)
            expect(moved + corner).toBeLessThanOrEqual(REACH.pad + 1e-9)
            most = Math.max(most, moved)
          })
      }
    expect(most).toBeGreaterThan(0.1)
  })
})

// ---- the plugin in a game's frame -------------------------------------------------------------------------------------

type Started = { started: string | null }

class Rig {
  readonly camera = new THREE.PerspectiveCamera(58, WIDE, 0.12, 700)
  readonly plugin = createActionCamera()
  readonly me = { x: 0, y: 0, z: 0, yaw: 0, hp: 100, maxHp: 100 }
  mode = 'duel'
  phase = 'play'
  paused = false
  yaw = 0
  off = 0
  /** what the game asks for */
  fov = 58
  readonly out: Started = { started: null }
  readonly game = { from: new THREE.Vector3(), turn: new THREE.Quaternion() }
  walls: { x: number; z: number; r: number }[] = []
  readonly ear = Object.assign(Object.create(AudioBus.prototype) as AudioBus, { ear: { x: 0, y: 0, z: 0, yaw: 0 } })
  readonly feel = new GameFeel(this.camera)
  readonly runner = Object.create(MoveRunner.prototype) as MoveRunner
  private readonly aim = new THREE.Vector3()
  readonly ctx: FeatureContext
  private readonly stop: () => void

  constructor() {
    const rig = this
    this.ctx = {
      scene: new THREE.Scene(), camera: this.camera, renderer: null as never, hud: null as never, element: 'fire',
      get phase() { return rig.phase }, get mode() { return rig.mode }, get paused() { return rig.paused },
      player: () => rig.me,
      hook: ((name: string) => (name === 'camOffset' ? rig.off : undefined)) as FeatureContext['hook'],
    }
    this.stop = this.plugin.mount!(this.ctx) as () => void
  }

  dispose(): void {
    this.stop()
  }

  frame(vx = 0, vz = 0, dt = DT): void {
    this.plugin.update!(this.ctx, dt)
    this.feel.remove()
    this.runner.drive(null as never, {} as never, true, dt)
    if (!this.paused) {
      this.me.x += vx * dt
      this.me.z += vz * dt
    }
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov
      this.camera.updateProjectionMatrix()
    }
    const { me, camera, aim, yaw } = this
    let x = me.x - Math.sin(yaw) * 5.4
    let z = me.z - Math.cos(yaw) * 5.4
    if (this.walls.length) ({ x, z } = keepOut(me.x, me.z, x, z, this.walls))
    camera.position.set(x, 3.4, z)
    camera.lookAt(aim.set(me.x + Math.sin(yaw) * 0.8, 1.25, me.z + Math.cos(yaw) * 0.8))
    this.game.from.copy(camera.position)
    this.game.turn.copy(camera.quaternion)
    this.ear.setListener(me.x, 1.6, me.z, yaw)
    this.feel.apply(dt)
    camera.updateMatrixWorld()
  }

  run(seconds: number, vx = 0, vz = 0): void {
    for (let i = 0; i < seconds * 60; i++) this.frame(vx, vz)
  }

  /** how far the picture is from the game's own */
  get moved(): number {
    return this.camera.position.distanceTo(this.game.from) + this.camera.quaternion.angleTo(this.game.turn) + Math.abs(this.camera.fov - this.fov)
  }
}

describe('the plugin', () => {
  const ownDrive = MoveRunner.prototype.drive
  const hearing = AudioBus.prototype.setListener
  const shaking = GameFeel.prototype.apply
  let rig: Rig
  let drives: Started

  beforeEach(() => {
    drives = { started: null }
    MoveRunner.prototype.drive = (() => drives) as unknown as typeof ownDrive
    rig = new Rig()
  })
  afterEach(() => {
    rig.dispose()
    showCharge(chargeNow.match, false)
    MoveRunner.prototype.drive = ownDrive
    vi.restoreAllMocks()
  })

  it('opens the view on a sprint and hands the game its own back', () => {
    rig.run(1.5, 0, 9)
    expect(rig.camera.fov).toBeGreaterThan(62)
    expect(rig.camera.projectionMatrix.elements[5]).toBeCloseTo(1 / Math.tan((rig.camera.fov * DEG) / 2), 9)
    rig.run(4)
    expect(rig.camera.fov).toBeCloseTo(58, 1)
    // the game's view is eased by itself all the while: nothing of ours is ever taken for its own
    for (let i = 0; i < 400; i++) {
      rig.fov = 58 + Math.sin(i * 0.02) * 0.004
      rig.frame(0, 9)
    }
    expect(Math.abs(rig.camera.fov - 58 - rig.plugin.frame.fov)).toBeLessThan(0.02)
  })

  it('leans the horizon into a strafe', () => {
    rig.run(1.5, -6.5, 0)
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(rig.camera.quaternion)
    // running to the right the right side of the picture dips
    expect(right.y).toBeLessThan(-0.015)
    expect(right.y).toBeGreaterThan(-0.03)
    expect(rig.camera.position.x).toBeLessThan(rig.game.from.x - 0.05)
    // the hero stays well inside the picture
    const at = new THREE.Vector3(rig.me.x, 1.2, rig.me.z).project(rig.camera)
    expect(Math.abs(at.x)).toBeLessThan(0.12)
    // the Duel's camera aims anew after ours: the lean comes after that, about the line of sight, and turns nothing else
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(rig.camera.quaternion)
    expect(right.y).toBeCloseTo(Math.sin(rig.plugin.frame.roll) * Math.hypot(ahead.x, ahead.z), 9)
  })

  it('settles on what the hero throws, not on what their feet do', () => {
    for (const id of ['dodge', 'break-free', 'stone-ride']) {
      drives.started = id
      rig.run(0.3)
      expect(rig.camera.fov, id).toBeCloseTo(58, 6)
    }
    drives.started = 'splitstone'
    rig.frame()
    drives.started = null
    rig.run(0.35)
    expect(rig.camera.fov).toBeLessThan(56)
    rig.run(3)
    expect(rig.camera.fov).toBeCloseTo(58, 1)
    showCharge(chargeNow.match, true, 'flame', 1)
    rig.run(1)
    expect(rig.camera.fov).toBeLessThan(54.5)
  })

  it('moves nothing by jerks through a whole fight', () => {
    let was = new THREE.Vector3()
    let fov = 0
    let seen = false
    for (let i = 0; i < 60 * 20; i++) {
      const t = i * DT
      drives.started = i % 47 === 0 ? 'splitstone' : null
      showCharge(chargeNow.match, t % 5 > 3.5, 'tide', Math.min(1, (t % 5) - 3.5))
      rig.yaw = Math.sin(t * 0.7) * 2
      const fast = i % 200 < 12 ? 16 : 7
      rig.frame(Math.sin(t * 2.1) * fast, Math.cos(t * 1.3) * fast, i % 90 === 0 ? 0.05 : DT)
      const now = rig.camera.position.clone().sub(rig.game.from)
      const wide = rig.camera.fov - rig.fov
      if (seen) {
        expect(now.distanceTo(was), `the eye at ${t.toFixed(2)}`).toBeLessThan(0.05)
        expect(Math.abs(wide - fov), `the view at ${t.toFixed(2)}`).toBeLessThan(1)
      }
      was = now
      fov = wide
      seen = true
    }
  })

  it('stands in no wall and brings no corner of the picture into one, all round a ring of columns', () => {
    rig.walls = Array.from({ length: 40 }, (_, i) => ({ x: Math.sin(i * 0.157) * 9, z: Math.cos(i * 0.157) * 9, r: 0.6 }))
    const corner = new THREE.Vector3()
    let moved = 0
    rig.me.z = 6.5
    for (let i = 0; i < 60 * 12; i++) {
      const t = i * DT
      rig.yaw = t * 1.1
      showCharge(chargeNow.match, t % 3 > 2, 'gale', 1)
      // round the ring, backs to the columns
      rig.frame(Math.cos(t) * 6.5, -Math.sin(t) * 6.5)
      moved = Math.max(moved, rig.camera.position.distanceTo(rig.game.from))
      for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        corner.set(u, v, -1).unproject(rig.camera)
        for (const w of rig.walls) expect(Math.hypot(corner.x - w.x, corner.z - w.z)).toBeGreaterThan(w.r)
      }
    }
    expect(moved).toBeGreaterThan(0.05)
  })

  it('is off with Reduce Motion, for a pinned camera, on a pause it holds still, and outside a match it is gone', () => {
    rig.run(1, -5, 7)
    expect(rig.moved).toBeGreaterThan(1)
    const held = rig.camera.fov
    rig.paused = true
    rig.run(1)
    expect(rig.camera.fov).toBeCloseTo(held, 9)
    rig.paused = false
    rig.phase = 'menu'
    rig.plugin.update!(rig.ctx, DT)
    expect(rig.camera.fov).toBe(58)
    rig.phase = 'play'
    rig.mode = 'city'
    rig.run(1, -5, 7)
    expect(rig.moved).toBeLessThan(1e-6)
    rig.dispose()

    const pin = vi.fn()
    const hooks = { pinCamera: pin as unknown }
    vi.stubGlobal('__bastions', hooks)
    rig = new Rig()
    rig.run(1, -5, 7)
    ;(hooks.pinCamera as (a: unknown, b: unknown) => void)([0, 0, 0], [0, 0, 1])
    expect(pin).toHaveBeenCalledOnce()
    rig.run(0.1, -5, 7)
    expect(rig.moved).toBeLessThan(1e-6)
    rig.dispose()
    expect(hooks.pinCamera).toBe(pin)
    vi.unstubAllGlobals()

    vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
    rig = new Rig()
    showCharge(chargeNow.match, true, 'stone', 1)
    rig.run(1, -5, 7)
    expect(rig.moved).toBeLessThan(1e-6)
  })

  it('takes everything away again', () => {
    rig.run(1, 0, 9)
    rig.dispose()
    expect(rig.camera.fov).toBe(58)
    expect(AudioBus.prototype.setListener).toBe(hearing)
    expect(GameFeel.prototype.apply).toBe(shaking)
    expect(rig.plugin.frame.info).toEqual({ run: 0, side: 0, focus: 0 })
  })

  it('makes next to no garbage: under 3,000 bytes a tick, and under 6,000 with a charge held', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    // (this rig's own frame is in it as well: what is measured is more than the plugin makes)
    const perTick = (): number => {
      let best = Infinity
      for (let round = 0; round < 5; round++) {
        gc()
        const before = process.memoryUsage().heapUsed
        for (let i = 0; i < 600; i++) rig.frame(Math.sin(i * 0.05) * 7, Math.cos(i * 0.03) * 7)
        best = Math.min(best, (process.memoryUsage().heapUsed - before) / 600)
      }
      return best
    }
    rig.run(10, -5, 7)
    const plain = perTick()
    showCharge(chargeNow.match, true, 'flame', 0.8)
    rig.run(5, -5, 7)
    const charging = perTick()
    console.log(`action camera: ${plain.toFixed(0)} bytes a tick, ${charging.toFixed(0)} with a charge held (${process.version})`)
    expect(plain).toBeLessThan(3000)
    expect(charging).toBeLessThan(6000)
  })
})

describe('the folder', () => {
  const dir = new URL('../src/features/claude-ref-action-camera/', import.meta.url)
  const files = (readdirSync(dir, { recursive: true }) as string[]).filter((f) => /\.(ts|cjs|md)$/.test(f))
  const text = files.map((f) => readFileSync(new URL(f, dir), 'utf8'))

  it('puts nothing on the page', () => {
    for (const [i, f] of files.entries()) if (f.endsWith('.ts')) expect(text[i], f).not.toMatch(/\bdocument\b|createElement|innerHTML|\.hud\b/)
  })

  it('keeps to our own names', () => {
    // (spelt in halves, so that this file keeps to them too)
    const not = new RegExp(['ava' + 'tar', 'be' + 'nd'].join('|'), 'i')
    for (const [i, f] of files.entries()) expect(text[i], f).not.toMatch(not)
  })

  it('ramps softly', () => {
    expect([ramp(1, 3, 0), ramp(1, 3, 2), ramp(1, 3, 9)]).toEqual([0, 0.5, 1])
  })
})
