// The legs and hips of one runner who has been stopped by a blow, laid on the finished body: last of all, after the clip, the
// reaction's own lean and the game's grounding, whose sum folded them up. Chest, arms and head stay theirs.
import { Quaternion, Vector3, type Object3D } from 'three'
import type { CaptainState } from '../../game/captain.ts'
import type { MotionDrive } from '../../game/motion-drive.ts'
import { LEG_BONES } from '../../game/motion-legs.ts'
import { quatAxis, quatInvMul, quatMix, quatMul, quatNormalize, quatTurn, springTo, wrap, type Spring } from '../../game/motion-math.ts'
import { makeJoints, makePose, placeJoints } from '../../game/motion-pose.ts'
import type { RigRest } from '../../game/motion-rig.ts'
import { CAUGHT, braced, down, ease, give, height, shoved, stepHeight } from './rules.ts'

/** How a leg hangs at rest, in the figure's space: the turns of its four bones, and thigh and shin as a line and the way the knee
 *  points off it. */
interface Hang { readonly turn: Float32Array; readonly line: Float32Array }
const hangs = new WeakMap<RigRest, readonly [Hang, Hang]>()
function hangOf(rest: RigRest): readonly [Hang, Hang] {
  const had = hangs.get(rest)
  if (had) return had
  const pose = makePose()
  pose.rot.set(rest.turn)
  const j = placeJoints(makeJoints(), pose, rest)
  const one = (side: 0 | 1): Hang => {
    const b = LEG_BONES[side]
    const turn = new Float32Array(16)
    ;[b.thigh, b.calf, b.foot, b.ball].forEach((n, i) => turn.set(j.turn.subarray(n * 4, n * 4 + 4), i * 4))
    const line = new Float32Array(12)
    ;[[b.thigh, b.calf], [b.calf, b.foot]].forEach(([from, to], i) => {
      const [x, y, z] = [0, 1, 2].map((k) => j.pos[to * 3 + k] - j.pos[from * 3 + k])
      const l = Math.sqrt(x * x + y * y + z * z)
      line.set([x / l, y / l, z / l, ...square(x / l, y / l, z / l, 0, 0, 1)], i * 6)
    })
    return { turn, line }
  }
  const made = [one(0), one(1)] as const
  hangs.set(rest, made)
  return made
}
/** What of (px, py, pz) is square to the unit line (x, y, z), one long. */
function square(x: number, y: number, z: number, px: number, py: number, pz: number): number[] {
  const d = px * x + py * y + pz * z
  const [a, b, c] = [px - x * d, py - y * d, pz - z * d]
  const l = Math.sqrt(a * a + b * b + c * c) || 1
  return [a / l, b / l, c / l]
}

/** One boot, by its ankle (world). `p`: how far down or along its step it is, -1 = it stands. */
class Boot {
  /** as it was drawn last, and how fast it went (m/s) */
  readonly at = new Float64Array(3)
  readonly go = new Float64Array(3)
  readonly turn = new Float32Array(4)
  readonly toes = new Float32Array(4)
  p = -1
  time = 0.1
  high = 0
  /** where this step began, over the ground there, and the way it was going (m) */
  readonly from = new Float64Array(3)
  readonly gone = new Float64Array(2)
  readonly was = new Float32Array(4)
  readonly wasToes = new Float32Array(4)
  x = 0
  z = 0
  yaw = 0
  /** it was as good as down when the blow came: that is where it stands */
  stay = false
  /** ahead of the hips or behind them (m), and turned out by (radians) */
  ahead = 0
  out = 0
  /** where the library has it (ankle, then knee; world) and how it lies there */
  readonly theirs = new Float64Array(6)
  readonly lies = new Float32Array(4)
}

const Q = new Float32Array(48)
const V = new Float32Array(24)
const W = new Quaternion()
const AT = new Vector3()
const NAMES = ['thigh', 'calf', 'foot', 'ball'] as const

export class Catch {
  /** 0: the legs are the library's, 1: they are ours */
  hold = 0
  /** seconds since the blow */
  t = Infinity
  private leaving = 0
  private speed = 0
  private stunned = true
  private known = false
  private readonly boots = [new Boot(), new Boot()] as const
  private readonly hip = new Float64Array(3)
  private readonly rise: Spring = { x: 0, v: 0 }
  private readonly on: Spring = { x: 0, v: 0 }
  /** the way they ran (world, one long) */
  private wx = 0
  private wz = 1
  private readonly bones: Object3D[] = []
  private readonly pelvis: Object3D | undefined
  private readonly hang: readonly [Hang, Hang]
  private readonly long = new Float64Array(4)
  /** where the hips stand at rest over the ground (m), and what this figure is larger than its measurements */
  private readonly tall: number
  private size = 1

  constructor(private readonly drive: MotionDrive) {
    const { root, rest } = drive.body
    this.pelvis = root.getObjectByName('pelvis')
    for (const s of ['l', 'r']) for (const n of NAMES) {
      const b = root.getObjectByName(`${n}_${s}`)
      if (b) this.bones.push(b)
    }
    this.hang = hangOf(rest)
    this.tall = rest.hip
    for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) {
      const o = (k ? LEG_BONES[i].foot : LEG_BONES[i].calf) * 3
      const { offset } = rest
      this.long[i * 2 + k] = Math.sqrt(offset[o] * offset[o] + offset[o + 1] * offset[o + 1] + offset[o + 2] * offset[o + 2])
    }
  }

  get whole(): boolean {
    return !!this.pelvis && this.bones.length === 8
  }

  /** Put somewhere else, or not to be drawn like this now. */
  drop(): void {
    this.hold = this.leaving = this.speed = 0
    this.t = Infinity
    this.known = false
    this.stunned = true
  }

  /** After everything else. `may`: a blow that lands now is ours; `held`: the game still holds them, on their feet. */
  lay(dt: number, s: CaptainState, may: boolean, held: boolean): void {
    const { place } = this.drive
    this.size = this.drive.body.root.parent?.matrixWorld.elements[5] || 1
    const speed = Math.sqrt(place.vx * place.vx + place.vz * place.vz) * this.size
    // (what stops a runner is being held: a stagger does that, and so does a blow too light for one)
    const struck = s.stunned && !this.stunned
    this.stunned = s.stunned
    if (struck && may && this.known && this.speed > CAUGHT.run && !(this.hold > 0)) this.begin()
    else if (!(this.hold > 0)) {
      // (the pace of the tick before: the blow that stops them does so in the tick in which it is told)
      this.speed = speed
      if (speed > 0.1) {
        this.wx = (place.vx * this.size) / speed
        this.wz = (place.vz * this.size) / speed
      }
      if (speed > CAUGHT.run - 0.5) this.see(dt)
      else this.known = false
      return
    }
    this.t += dt
    // (whoever strikes, dodges or falls needs the legs at once)
    if (!may) this.leaving = CAUGHT.quick
    else if (!this.leaving && (!held || this.t > CAUGHT.most)) this.leaving = CAUGHT.back
    const x = place.x * this.size - this.boots[0].x
    const z = place.z * this.size - this.boots[0].z
    if (x * x + z * z > CAUGHT.away * CAUGHT.away) this.hold = 0
    if (this.leaving) this.hold = Math.max(0, this.hold - dt / this.leaving)
    if (this.hold > 0) return this.stand(dt)
    this.drop()
    this.stunned = s.stunned
  }

  /** Remember the body as it is drawn. */
  private see(dt: number): void {
    for (let i = 0; i < 2; i++) {
      const b = this.boots[i]
      const foot = this.bones[i * 4 + 2]
      const e = foot.matrixWorld.elements
      for (let k = 0; k < 3; k++) {
        b.go[k] = this.known && dt > 0 ? (e[12 + k] - b.at[k]) / dt : 0
        b.at[k] = e[12 + k]
      }
      foot.getWorldQuaternion(W)
      b.turn[0] = W.x
      b.turn[1] = W.y
      b.turn[2] = W.z
      b.turn[3] = W.w
      const { quaternion: q } = this.bones[i * 4 + 3]
      b.toes[0] = q.x
      b.toes[1] = q.y
      b.toes[2] = q.z
      b.toes[3] = q.w
    }
    const e = this.pelvis!.matrixWorld.elements
    this.hip[0] = e[12]
    this.hip[1] = e[13]
    this.hip[2] = e[14]
    this.known = true
  }

  /** The blow: which boot comes down first, and how. */
  private begin(): void {
    const { boots, drive, hip, wx, wz, size } = this
    const { place } = drive
    const { rest } = drive.body
    this.hold = 1
    this.t = this.leaving = 0
    const reach = (b: Boot): number => (b.at[0] + b.go[0] * 0.06) * wx + (b.at[2] + b.go[2] * 0.06) * wz
    const lead = reach(boots[0]) > reach(boots[1]) ? 0 : 1
    for (let i = 0; i < 2; i++) {
      const b = boots[i]
      const first = i === lead
      b.ahead = first ? CAUGHT.ahead : CAUGHT.behind
      b.out = first ? 0 : CAUGHT.out
      b.x = b.at[0]
      b.z = b.at[2]
      b.yaw = place.yaw
      const up = b.at[1] - this.ground(b.x, b.z) - rest.ankle * size
      b.stay = up < CAUGHT.low
      this.lift(b, Math.max(0, up), b.stay ? CAUGHT.flat : first ? CAUGHT.first : CAUGHT.second, 0)
      const k = Math.min(CAUGHT.swing * b.time, CAUGHT.far / (Math.sqrt(b.go[0] * b.go[0] + b.go[2] * b.go[2]) || 1))
      b.gone[0] = b.go[0] * k
      b.gone[1] = b.go[2] * k
    }
    this.rise.x = hip[1] - this.ground(place.x * size, place.z * size)
    this.rise.v = 0
    this.on.x = (hip[0] - place.x * size) * wx + (hip[2] - place.z * size) * wz
    this.on.v = this.speed * CAUGHT.carry
  }

  /** Where the library has this leg. */
  private read(i: number): void {
    const b = this.boots[i]
    const foot = this.bones[i * 4 + 2]
    const e = foot.matrixWorld.elements
    const g = this.bones[i * 4 + 1].matrixWorld.elements
    for (let k = 0; k < 3; k++) {
      b.theirs[k] = e[12 + k]
      b.theirs[k + 3] = g[12 + k]
    }
    foot.getWorldQuaternion(W)
    b.lies[0] = W.x
    b.lies[1] = W.y
    b.lies[2] = W.z
    b.lies[3] = W.w
  }

  /** The ground's height there (world; the drive counts in the figure's own metres). */
  private ground(x: number, z: number): number {
    return this.drive.place.ground(x / this.size, z / this.size) * this.size
  }

  private lift(b: Boot, up: number, time: number, high: number): void {
    b.p = 0
    b.time = time
    b.high = high
    b.from[0] = b.x
    b.from[1] = up
    b.from[2] = b.z
    b.gone[0] = b.gone[1] = 0
    b.was.set(b.turn)
    b.wasToes.set(b.toes)
  }

  private stand(dt: number): void {
    const { boots, bones, drive, wx, wz, size } = this
    const { place } = drive
    const { root, rest } = drive.body
    const pelvis = this.pelvis!
    const cs = Math.cos(place.yaw)
    const sn = Math.sin(place.yaw)
    // ---- the hips
    const base = this.ground(place.x * size, place.z * size)
    springTo(this.on, CAUGHT.lean, CAUGHT.settle, dt)
    springTo(this.rise, this.tall * size - give(this.speed), CAUGHT.sink, dt)
    const hx = place.x * size + wx * this.on.x
    const hz = place.z * size + wz * this.on.x
    root.getWorldQuaternion(W)
    Q[0] = W.x
    Q[1] = W.y
    Q[2] = W.z
    Q[3] = W.w
    // (what the layers before this one left on the bones need not be in the world yet)
    root.updateWorldMatrix(false, true)
    for (let i = 0; i < 2; i++) this.read(i)
    const k = ease(this.hold)
    const e = pelvis.matrixWorld.elements
    AT.set(e[12] + (hx - e[12]) * k, e[13] + (base + this.rise.x - e[13]) * k, e[14] + (hz - e[14]) * k)
    pelvis.position.copy(pelvis.parent!.worldToLocal(AT))
    pelvis.updateWorldMatrix(false, true)
    pelvis.getWorldQuaternion(W)
    Q[4] = W.x
    Q[5] = W.y
    Q[6] = W.z
    Q[7] = W.w
    const vx = place.vx * size
    const vz = place.vz * size
    const high = stepHeight(Math.sqrt(vx * vx + vz * vz))
    for (let i = 0; i < 2; i++) {
      const b = boots[i]
      const g = boots[1 - i]
      // ---- where this boot belongs by the time it is there
      const left = b.p < 0 ? CAUGHT.step : b.time * (1 - b.p)
      const side = (i ? -CAUGHT.side : CAUGHT.side) * size
      const ahead = b.ahead * size
      const ox = side * cs + ahead * sn
      const oz = ahead * cs - side * sn
      // (the boot on the side they are shoved to is out there already: a leg has no more to give)
      const brace = ox * vx + oz * vz > 0 ? CAUGHT.near : 1
      const tx = hx + shoved(vx, left) + braced(vx) * brace + ox
      const tz = hz + shoved(vz, left) + braced(vz) * brace + oz
      const yaw = place.yaw + (i ? -b.out : b.out)
      if (b.p < 0 && !this.leaving) {
        const x = tx - shoved(vx, left) - b.x
        const z = tz - shoved(vz, left) - b.z
        const off = Math.sqrt(x * x + z * z)
        if ((off > CAUGHT.off && g.p < 0) || (off > CAUGHT.lost && g.p > CAUGHT.turn)) {
          this.lift(b, 0, CAUGHT.step, high)
          b.stay = false
        }
      }
      let up = 0
      let u = 1
      if (b.p >= 0) {
        b.p = Math.min(1, b.p + dt / b.time)
        u = ease(b.p)
        b.x = down(b.from[0], b.gone[0], b.stay ? b.from[0] : tx, b.p)
        b.z = down(b.from[2], b.gone[1], b.stay ? b.from[2] : tz, b.p)
        b.yaw = yaw
        up = height(b.from[1], b.high, b.p)
      }
      // ---- the boot, flat on the ground as it comes down
      const { turn, line } = this.hang[i]
      quatAxis(Q, 8, 0, 1, 0, wrap(b.yaw - place.yaw))
      quatMul(Q, 8, Q, 0, Q, 8)
      quatMul(Q, 12, Q, 8, turn, 8)
      quatMix(b.turn, 0, b.was, 0, Q, 12, u)
      quatInvMul(Q, 16, turn, 8, turn, 12)
      quatMix(b.toes, 0, b.wasToes, 0, Q, 16, u)
      if (b.p >= 1) b.p = -1
      // ---- thigh and shin for it
      const h = bones[i * 4].matrixWorld.elements
      const l1 = this.long[i * 2] * size
      const l2 = this.long[i * 2 + 1] * size
      // (on the way back it goes from its spot to where the library has it, over the ground)
      const { theirs } = b
      const y0 = this.ground(b.x, b.z) + rest.ankle * size + up
      let x = theirs[0] + (b.x - theirs[0]) * k - h[12]
      const gx = b.x - theirs[0]
      const gz = b.z - theirs[2]
      const over = 4 * k * (1 - k) * Math.min(CAUGHT.over, Math.sqrt(gx * gx + gz * gz) * 0.4)
      let y = theirs[1] + (y0 - theirs[1]) * k + over - h[13]
      let z = theirs[2] + (b.z - theirs[2]) * k - h[14]
      // (a boot that comes down toes first stands on them, not in the ground)
      quatMix(Q, 36, b.lies, 0, b.turn, 0, k)
      const o = LEG_BONES[i].ball * 3
      quatTurn(V, 0, Q, 36, rest.offset[o], rest.offset[o + 1], rest.offset[o + 2])
      const sunk = this.ground(x + h[12] + V[0] * size, z + h[14] + V[2] * size) + (rest.ball - V[1]) * size - (y + h[13])
      if (sunk > 0) y += sunk * Math.min(1, k * 4)
      const d = Math.sqrt(x * x + y * y + z * z) || 1e-6
      const far = Math.max(Math.abs(l1 - l2) + 0.05, Math.min(d, (l1 + l2) * 0.992))
      x /= d
      y /= d
      z /= d
      // the knee points where the body and the boot do
      const mid = place.yaw + wrap(b.yaw - place.yaw) * 0.6 + (i ? -0.12 : 0.12)
      const px = Math.sin(mid) * k + (theirs[3] - h[12]) * (1 - k) * 2
      const py = (theirs[4] - h[13]) * (1 - k) * 2
      const pz = Math.cos(mid) * k + (theirs[5] - h[14]) * (1 - k) * 2
      const lie = px * x + py * y + pz * z
      let nx = px - x * lie
      let ny = py - y * lie
      let nz = pz - z * lie
      const n = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
      nx /= n
      ny /= n
      nz /= n
      const along = (l1 * l1 - l2 * l2 + far * far) / (2 * far)
      const out = Math.sqrt(Math.max(0, l1 * l1 - along * along))
      this.line(20, 0, line, turn, (x * along + nx * out) / l1, (y * along + ny * out) / l1, (z * along + nz * out) / l1, nx, ny, nz)
      this.line(24, 1, line, turn, (x * (far - along) - nx * out) / l2, (y * (far - along) - ny * out) / l2, (z * (far - along) - nz * out) / l2, nx, ny, nz)
      quatInvMul(Q, 28, Q, 4, Q, 20)
      quatInvMul(Q, 32, Q, 20, Q, 24)
      quatInvMul(Q, 36, Q, 24, Q, 36)
      for (let c = 0; c < 4; c++) {
        const { quaternion: q } = bones[i * 4 + c]
        if (c === 3) for (let o = 0; o < 4; o++) Q[40 + o] = b.toes[o]
        else for (let o = 0; o < 4; o++) Q[40 + o] = Q[28 + c * 4 + o]
        Q[44] = q.x
        Q[45] = q.y
        Q[46] = q.z
        Q[47] = q.w
        // (the leg is on its way back by now: what is left between the two is a twist, but for the toes)
        quatMix(Q, 40, Q, 44, Q, 40, c === 3 ? k : c === 2 ? 1 : Math.min(1, k * 4))
        q.set(Q[40], Q[41], Q[42], Q[43])
      }
      bones[i * 4].updateWorldMatrix(false, true)
    }
  }

  /** Q[at]: how a bone lies in the world whose line is (x, y, z), with the knee toward (px, py, pz). `c`: 0 thigh, 1 shin. */
  private line(at: number, c: number, line: Float32Array, turn: Float32Array, x: number, y: number, z: number, px: number, py: number, pz: number): void {
    // (its line and knee at rest, in the world)
    quatTurn(V, 3, Q, 0, line[c * 6], line[c * 6 + 1], line[c * 6 + 2])
    quatTurn(V, 6, Q, 0, line[c * 6 + 3], line[c * 6 + 4], line[c * 6 + 5])
    // the short way onto the new line ...
    const ax = V[4] * z - V[5] * y
    const ay = V[5] * x - V[3] * z
    const az = V[3] * y - V[4] * x
    Q[at] = ax
    Q[at + 1] = ay
    Q[at + 2] = az
    Q[at + 3] = 1 + V[3] * x + V[4] * y + V[5] * z
    quatNormalize(Q, at)
    quatTurn(V, 9, Q, at, V[6], V[7], V[8])
    // ... and about it until the knee is where it should be
    const lie = px * x + py * y + pz * z
    const nx = px - x * lie
    const ny = py - y * lie
    const nz = pz - z * lie
    const cx = V[10] * nz - V[11] * ny
    const cy = V[11] * nx - V[9] * nz
    const cz = V[9] * ny - V[10] * nx
    quatAxis(Q, 40, x, y, z, Math.atan2(cx * x + cy * y + cz * z, V[9] * nx + V[10] * ny + V[11] * nz))
    quatMul(Q, at, Q, 40, Q, at)
    quatMul(Q, at, Q, at, Q, 0)
    quatMul(Q, at, Q, at, turn, c * 4)
  }
}
