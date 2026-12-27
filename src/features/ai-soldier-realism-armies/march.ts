// How the soldiers of a base siege are drawn: each on the hero's stride, their boots covering just the ground they cover,
// one pose flowing into the next, their weight in starts, stops and curves. It takes the place of `Stage3`'s own drawing of a
// soldier and writes into the same crowd, so it adds no mesh, material or draw call.
//
// Everything lives in arrays made once and is worked out in place: a function that takes or returns broken numbers leaves
// garbage behind on Node 22 and on phones alike, once for each of them and each soldier.
import type * as THREE from 'three'
import type { Figure } from '../../bases/integration/stage3/index.ts'
import { ARMY, type CrowdClip } from '../../game/army.ts'
import { CROWD_VARIETY, type Crowd } from '../../game/crowd.ts'
import { REACT } from '../../game/react.ts'
import { bakedOf, gaitsOf, type Baked, type Gaits } from './refit.ts'
import { LOD, MOST, SHOW, STRIDE, WEIGHT, blendFor, gaitFor } from './rules.ts'
import type { ElementId } from '../../game/elements.ts'

/** What crowd.ts works out in `begin`. */
interface Inside { eye: THREE.Vector3; frustum: THREE.Frustum }

const CLIPS: readonly CrowdClip[] = ['idle', 'punch', 'hit', 'death', 'stumble']
/** Seconds one blow takes, and a soldier's own of the crowd's size (stage3.ts). */
const SWING = 0.6
const SHIELD = 1.05
/** How a struck soldier pales. */
const FLASH = { time: 0.12, k: 0.35 } as const
const GOLDEN = 0.6180339

const { fall, lie, rise } = REACT.down

export class March {
  /** who is drawn this frame, for `info` */
  drawn = 0
  /** new poses worked out this frame: the rest hold theirs for a picture or two */
  posed = 0
  private readonly slots = new Map<number, number>()
  private readonly free: number[] = Array.from({ length: MOST }, (_, i) => MOST - 1 - i)
  private frame = 0
  private time = 0
  private dt = 0
  /** each soldier's stride (whole strides since they were first seen), the pace they lean by, what the ground is like */
  private readonly phase = new Float64Array(MOST)
  private readonly calm = new Float32Array(MOST)
  private readonly bank = new Float32Array(MOST)
  private readonly yaw = new Float32Array(MOST)
  private readonly ground = new Float32Array(MOST)
  private readonly owed = new Float32Array(MOST)
  /** what they show: which clip or gait, the picture left behind, how far the change has come (s), and the last pose */
  private readonly show = new Uint8Array(MOST)
  private readonly was = new Uint8Array(MOST)
  private readonly from = new Int32Array(MOST)
  private readonly since = new Float32Array(MOST)
  private readonly pose = new Float32Array(MOST * 3)
  private readonly seen = new Uint32Array(MOST)
  /** 1: a new pose is due as soon as they are in the picture */
  private readonly stale = new Uint8Array(MOST)

  /** A new picture, `dt` seconds after the last. */
  begin(dt: number): void {
    this.dt = dt
    this.time += dt
    this.frame++
    this.drawn = this.posed = 0
  }

  /** Nobody is there any more. */
  clear(): void {
    this.slots.clear()
    this.free.length = 0
    for (let i = MOST - 1; i >= 0; i--) this.free.push(i)
  }

  get size(): number {
    return this.slots.size
  }

  /**
   * Puts one soldier into the crowd between its `begin` and `end`. False when that is not for this file: a champion, or a
   * soldier who was not refitted.
   */
  draw(crowd: Crowd, el: ElementId, f: Figure, heightAt: (x: number, z: number) => number, flash: ArrayLike<number>): boolean {
    if (f.key <= 0) return false
    const b = bakedOf(crowd, el)
    const g = b && gaitsOf(b)
    if (!g) return false
    const i = this.slotOf(f)
    if (i < 0) return false
    const { eye, frustum } = crowd as unknown as Inside
    const { dt } = this
    const x = f.x
    const z = f.z
    const dx = x - eye.x
    const dz = z - eye.z
    const d2 = dx * dx + dz * dz
    const size = f.scale * (f.role === 'shieldbearer' ? SHIELD : 1)
    const fresh = this.seen[i] === 0
    // (the clocks go on for whoever is not in the picture, so nobody comes back into it out of step)
    this.seen[i] = this.frame
    const pace = f.pace
    const now = this.what(i, f, pace)
    if (fresh) {
      this.show[i] = this.was[i] = now
      this.since[i] = 9
      this.calm[i] = pace
      this.yaw[i] = f.yaw
      this.stale[i] = 1
    } else if (now !== this.show[i]) {
      // (left behind: the picture they show now)
      this.from[i] = this.pose[i * 3 + 2] < 0.5 ? this.pose[i * 3] : this.pose[i * 3 + 1]
      this.was[i] = this.show[i]
      this.show[i] = now
      this.since[i] = 0
      this.stale[i] = 1
    }
    if (now >= SHOW.gait) this.phase[i] += (pace * dt) / (g.ground[now - SHOW.gait] * size)
    this.since[i] += dt
    this.owed[i] += dt

    const due = d2 < LOD.near * LOD.near ? 0 : d2 < LOD.far * LOD.far ? LOD.mid : LOD.slow
    if (fresh || this.owed[i] >= due - 0.002) {
      this.weigh(i, f, pace)
      this.ground[i] = heightAt(x, z)
      this.owed[i] = 0
      this.stale[i] = 1
    }
    const sink = f.alive ? 0 : Math.max(0, f.deadT - 3.8) * 1.1
    const y = this.ground[i] + f.lift - sink

    // ---- in the picture? (crowd.ts: a ball round the soldier against the view's six planes) ----
    const my = y + 0.9 * size
    const r = 1.3 * size
    const { planes } = frustum
    for (let k = 0; k < 6; k++) {
      const n = planes[k].normal
      if (n.x * x + n.y * my + n.z * z + planes[k].constant < -r) {
        crowd.culled++
        return true
      }
    }
    if (this.stale[i]) {
      this.stand(i, f, b, g)
      this.stale[i] = 0
      this.posed++
    }
    const near = d2 <= crowd.farFrom * crowd.farFrom
    const band = b.bands[near ? 0 : 1]
    if (band.count >= band.anim.count) return true
    const at = band.count++
    crowd.drawn++
    this.drawn++

    const yaw = f.yaw
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    const own = (f.key * GOLDEN) % 1
    const tall = size * (1 + (own - 0.5) * CROWD_VARIETY.height * 2)
    // (the body leans over its boots, which stay where they are: the way up is tilted, nothing is turned)
    const ahead = f.alive ? this.leanOf(i, pace) : 0
    const side = f.alive ? this.bank[i] : 0
    const m = band.matrix.array as Float32Array
    const o = at * 16
    m[o] = c * size
    m[o + 1] = 0
    m[o + 2] = -s * size
    m[o + 3] = 0
    m[o + 4] = (s * ahead + c * side) * tall
    m[o + 5] = tall
    m[o + 6] = (c * ahead - s * side) * tall
    m[o + 7] = 0
    m[o + 8] = s * size
    m[o + 9] = 0
    m[o + 10] = c * size
    m[o + 11] = 0
    m[o + 12] = x
    m[o + 13] = y
    m[o + 14] = z
    m[o + 15] = 1
    const a = band.anim.array as Float32Array
    a[at * 4] = this.pose[i * 3]
    a[at * 4 + 1] = this.pose[i * 3 + 1]
    a[at * 4 + 2] = this.pose[i * 3 + 2]
    a[at * 4 + 3] = 0
    const k = f.alive && f.hitT < FLASH.time ? FLASH.k : 0
    const l = band.glow.array as Float32Array
    l[at * 3] = flash[0] * k
    l[at * 3 + 1] = flash[1] * k
    l[at * 3 + 2] = flash[2] * k
    ;(band.fade.array as Float32Array)[at] = 0
    return true
  }

  /** The strides a soldier has made, for the test. */
  strides(key: number): number {
    const i = this.slots.get(key)
    return i === undefined ? NaN : this.phase[i]
  }

  /** The two pictures a soldier shows and their blend, for the test. */
  shown(key: number): readonly [number, number, number] | null {
    const i = this.slots.get(key)
    return i === undefined ? null : [this.pose[i * 3], this.pose[i * 3 + 1], this.pose[i * 3 + 2]]
  }

  private slotOf(f: Figure): number {
    const had = this.slots.get(f.key)
    if (had !== undefined) return had
    if (!this.free.length) this.sweep()
    const i = this.free.pop()
    if (i === undefined) return -1
    this.slots.set(f.key, i)
    this.seen[i] = 0
    // (no two step together)
    this.phase[i] = (f.key * 0.37) % 1
    this.owed[i] = this.bank[i] = this.show[i] = 0
    return i
  }

  /** Places of those who have not been drawn for a while go to others. */
  private sweep(): void {
    for (const [key, i] of this.slots) {
      if (this.frame - this.seen[i] < 30) continue
      this.slots.delete(key)
      this.free.push(i)
    }
  }

  /** What a soldier does: the order is `crowdPose`'s (src/game/army.ts). */
  private what(i: number, f: Figure, pace: number): number {
    if (!f.alive) return SHOW.death
    const s = f.soldier
    if (s) {
      if (s.downT >= 0 && s.downT < fall + lie + rise) return SHOW.death
      if (s.sinceStagger < s.staggerLen) return SHOW.stumble
    }
    if (f.swing >= 0) return SHOW.punch
    if (f.hitT < 0.3) return SHOW.hit
    const was = this.show[i]
    const moving = was >= SHOW.gait
    if (pace > (moving ? STRIDE.stand : STRIDE.stand + 0.2)) return SHOW.gait + gaitFor(pace, moving ? was - SHOW.gait : -1)
    return SHOW.idle
  }

  /** Works out the two pictures a soldier shows and how much of the second. */
  private stand(i: number, f: Figure, b: Baked, g: Gaits): void {
    const { pose } = this
    const now = this.show[i]
    const p = i * 3
    let first = 0
    let next = 0
    let k = 0
    if (now >= SHOW.gait) {
      const u = (this.phase[i] - Math.floor(this.phase[i])) * STRIDE.frames
      const n = Math.floor(u) % STRIDE.frames
      const start = g.start[now - SHOW.gait]
      first = start + n
      next = start + ((n + 1) % STRIDE.frames)
      k = u - Math.floor(u)
    } else {
      const clip = CLIPS[now]
      const span = b.spans[clip]
      const long = b.dur[clip]
      const s = f.soldier
      let t = 0
      if (now === SHOW.idle) t = this.time + (f.key % 97) * 0.37
      else if (now === SHOW.punch) t = Math.min(1, f.swing / SWING) * long
      else if (now === SHOW.hit) t = f.hitT
      else if (now === SHOW.stumble) t = Math.min(long, s!.sinceStagger * 0.72)
      else if (!f.alive) t = f.deadT * 1.3
      else if (s!.downT < fall + lie) t = Math.min(long, (s!.downT / (fall + 0.25)) * long)
      else t = long * (1 - (s!.downT - fall - lie) / rise)
      const u = Math.max(0, t) * ARMY.bakeFps
      if (span.loop) {
        const n = Math.floor(u) % span.frames
        first = span.start + n
        next = span.start + ((n + 1) % span.frames)
        k = u - Math.floor(u)
      } else {
        const n = Math.min(span.frames - 1, Math.floor(u))
        first = span.start + n
        next = span.start + Math.min(span.frames - 1, n + 1)
        k = next === first ? 0 : u - Math.floor(u)
      }
    }
    // the change from what they did before
    const long = blendFor(this.was[i], now)
    if (this.since[i] < long) {
      const w = this.since[i] / long
      next = k < 0.5 ? first : next
      k = w * w * (3 - 2 * w)
      first = this.from[i]
      // (from one gait to the next the old one runs on, step for step, for both begin on the same boot)
      if (now >= SHOW.gait && this.was[i] >= SHOW.gait) {
        const u = Math.round((this.phase[i] - Math.floor(this.phase[i])) * STRIDE.frames) % STRIDE.frames
        first = g.start[this.was[i] - SHOW.gait] + u
      }
    }
    pose[p] = first
    pose[p + 1] = next
    pose[p + 2] = k
  }

  /** The pace and the turn a soldier's weight has come to terms with. */
  private weigh(i: number, f: Figure, pace: number): void {
    const dt = this.owed[i]
    if (!(dt > 0)) return
    this.calm[i] += (pace - this.calm[i]) * Math.min(1, dt / WEIGHT.settle)
    let turn = f.yaw - this.yaw[i]
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI
    this.yaw[i] = f.yaw
    // (as a runner leans into a curve: speed times turn against the earth's pull)
    const want = Math.max(-WEIGHT.tilt, Math.min(WEIGHT.tilt, ((pace * turn) / dt / 9.81) * WEIGHT.bank))
    this.bank[i] += (want - this.bank[i]) * Math.min(1, dt / WEIGHT.turn)
  }

  private leanOf(i: number, pace: number): number {
    return Math.max(-WEIGHT.back, Math.min(WEIGHT.most, (pace - this.calm[i]) * WEIGHT.lean))
  }
}
