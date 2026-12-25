// The rules on the real camera: reads where the game has put it, moves it from there, and keeps it off walls and ground.
import * as THREE from 'three'
import { cameraFloor } from '../../game/camera.ts'
import { portraitShare } from '../../game/portrait-cam.ts'
import { FOOTWORK, LANE, clearShare, makeSprung, outOf, overPosts, ramp, shiftOf, stepFree, stepSprung, wish, type Body, type Look, type Post, type Shift, type Solid } from './rules.ts'

/** One frame of the fight, as whoever calls `place` found it. */
export interface Scene {
  dt: number
  /** the fight is on; false: the camera goes softly back to the game's own */
  live: boolean
  /** how far the game's camera is from its own place (m): it films something */
  off: number
  me: { x: number; y: number; z: number }
  foes: readonly Body[]
  charge: number
  threat: number
  /** walls somebody has raised */
  posts: readonly Post[]
  calm: boolean
  solid: Solid
  ground: (x: number, z: number) => number
}

const DIR = new THREE.Vector3()
const AIM = new THREE.Vector3()

export class FootworkLayer {
  readonly springs = makeSprung()
  /** the share of its shift the walls leave it, and how much of it there is at all */
  free = 1
  on = 0
  /** 1: the camera follows the fight, 0: it films something */
  mine = 1
  /** how far the last frame moved the camera (m) */
  moved = 0
  private lastX = NaN
  private lastZ = NaN
  private lastEX = NaN
  private lastEZ = NaN
  /** how the game's own camera goes over the ground (m/s) */
  private goX = 0
  private goZ = 0
  private readonly look: Look = { ex: 0, ez: 0, fx: 0, fz: 1, half: 1, upright: 0, px: 0, pz: 0, py: 0, vx: 0, vz: 0, charge: 0, threat: -1, walled: false, calm: false }
  private readonly shift: Shift = { back: 0, low: 0, eyeX: 0, eyeZ: 0, aimX: 0, aimZ: 0 }

  reset(): void {
    for (const lane of [this.springs.to, this.springs.at, this.springs.speed]) lane.fill(0)
    this.free = this.mine = 1
    this.on = this.moved = 0
    this.lastX = this.lastZ = this.lastEX = this.lastEZ = NaN
    this.goX = this.goZ = 0
  }

  /** `camera` stands where the game wants it. True: it was moved. */
  place(camera: THREE.PerspectiveCamera, s: Scene): boolean {
    const { look: v, springs } = this
    const { dt, me } = s
    const e = camera.position
    camera.updateMatrixWorld()
    camera.getWorldDirection(DIR)
    const flat = Math.hypot(DIR.x, DIR.z)
    this.moved = 0
    // (straight down there is no side and no back)
    if (flat < 0.05) return false
    v.ex = e.x
    v.ez = e.z
    v.fx = DIR.x / flat
    v.fz = DIR.z / flat
    v.half = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect
    v.upright = portraitShare(camera.aspect)
    const step = Math.hypot(me.x - this.lastX, me.z - this.lastZ)
    const cut = !(step < FOOTWORK.cut)
    if (dt > 0) {
      v.vx = cut ? 0 : (me.x - this.lastX) / dt
      v.vz = cut ? 0 : (me.z - this.lastZ) / dt
      this.lastX = me.x
      this.lastZ = me.z
      const goes = Math.hypot(e.x - this.lastEX, e.z - this.lastEZ) < FOOTWORK.cut
      this.goX = goes ? (e.x - this.lastEX) / dt : 0
      this.goZ = goes ? (e.z - this.lastEZ) / dt : 0
      this.lastEX = e.x
      this.lastEZ = e.z
    }
    v.px = me.x
    v.pz = me.z
    v.py = me.y
    v.charge = s.charge
    v.threat = s.threat
    v.walled = s.posts.length > 0
    v.calm = s.calm
    wish(springs, v, s.foes)
    if (dt > 0) {
      stepSprung(springs, dt)
      this.on = Math.max(0, Math.min(1, this.on + dt / (s.live ? FOOTWORK.comeIn : -FOOTWORK.goOut)))
    }
    // (a filmed moment may begin with a cut: what is ours still goes and comes back softly)
    const mine = 1 - ramp(FOOTWORK.filmed[0], FOOTWORK.filmed[1], s.off)
    this.mine += Math.max(-dt / FOOTWORK.yield, Math.min(dt / FOOTWORK.comeIn, mine - this.mine))
    const k = ramp(0, 1, this.on) * ramp(0, 1, this.mine)
    if (k < 1e-3) return false

    const dist = Math.hypot(e.x - me.x, e.z - me.z)
    const m = shiftOf(springs, v, dist, this.shift)
    // the point it looks at stays where it is but for the side and the lead: a step back is a step back, not a turn
    const deep = (dist + 2) / flat
    AIM.copy(e).addScaledVector(DIR, deep)
    AIM.x += m.aimX * k
    AIM.z += m.aimZ * k
    const dx = (m.eyeX - DIR.x * m.back) * k
    const dy = (-DIR.y * m.back - m.low) * k
    const dz = (m.eyeZ - DIR.z * m.back) * k
    let clear = clearShare(e.x, e.z, dx, dz, FOOTWORK.pad, s.solid)
    // (where it will be in a moment counts as well, in steps no wider than a column and its margin)
    for (let i = 1; i <= 4 && clear > 0; i++) {
      const t = (FOOTWORK.foresee * i) / 4
      if (Math.hypot(this.goX, this.goZ) * t > 0.1) clear = Math.min(clear, clearShare(e.x + this.goX * t, e.z + this.goZ * t, dx, dz, FOOTWORK.pad, s.solid))
    }
    this.free = stepFree(this.free, clear, dt, Math.hypot(dx, dz))
    // (whatever the easing says, never in one)
    const free = outOf(this.free, e.x, e.z, dx, dz, FOOTWORK.hard, s.solid)
    const x = e.x + dx * free
    const z = e.z + dz * free
    const y = Math.max(overPosts(x, e.y + dy * free, z, s.posts), cameraFloor(AIM.x, AIM.y, AIM.z, x, z, s.ground))
    this.moved = Math.hypot(x - e.x, y - e.y, z - e.z)
    e.set(x, y, z)
    camera.lookAt(AIM)
    return true
  }

  /** For checks. */
  get info() {
    const a = this.springs.at
    return { on: this.on, free: this.free, moved: this.moved, back: a[LANE.back], low: a[LANE.low], side: a[LANE.side], run: Math.hypot(a[LANE.runX], a[LANE.runZ]), push: a[LANE.push], brace: a[LANE.brace] }
  }
}
