// One body's second motion of its cloth and hair. Made once a body (that is when it allocates); `step` then reads the
// body as it was posed this frame, runs a handful of springs and turns about twenty loose bones a little further.
//
// What it turns: the coat's four panels and their hems (children of the thighs and calves: the legs themselves are only
// ever read, never moved), the sash's tails, the sleeves and cuffs, the hood and the hair's own bone. Everything is put on
// top of the pose the game and the robe's own solver gave, and taken off again before they pose the body anew (`lift`):
// they tell a new pose from their own by comparing numbers, and ours must never look like one of theirs.
import * as THREE from 'three'
import {
  CALM, CAST, LAG_S, PIECES, READ, SPRINGS, Spring, BLOW, castEnvelope, clamp, keep, pieceOf, placeOf, runHz, soft,
  type CastLook, type ElementName, type PieceKind, type PieceTune,
} from './rules.ts'

/** What a body is told this frame, as far as its cloth cares. */
export interface DrapeInput {
  dt: number
  element: ElementName
  /** a move is being cast (its clip is on) */
  casting: boolean
  /** a move is held and charging */
  holding: boolean
  /** the step of the combo under way, -1 for none */
  blow: number
  /** a number that changes with each new move the game times itself (the serial `CaptainState` gives such a move), -1 for none: a move
   *  that follows another at once throws the cloth again */
  serial: number
  /** reduce motion */
  calm: boolean
  /** finer quality: sleeves and hood move too */
  fine: boolean
}

interface Piece {
  bone: THREE.Object3D
  parent: THREE.Object3D
  kind: PieceKind
  tune: PieceTune
  /** rad from the front, + = to the body's left */
  place: number
  /** the leg it rides on: +1 left, -1 right, 0 none */
  side: number
  /** its own place in the flutter */
  phase: number
  /** another piece it hangs on, whose world matrix has to be fresh first */
  under: boolean
  /** the pose as it was given, what we made of it, and the turn we put on it (in its parent's space) */
  given: THREE.Quaternion
  shown: THREE.Quaternion
  turn: THREE.Quaternion
}

/** The body's own directions in the world this frame: left, up, front (3 numbers each). */
const WAYS = new Float64Array(9)

function wrap(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI
  while (a < -Math.PI) a += 2 * Math.PI
  return a
}

/** The pitch of a limb from joint `a` to joint `b`: 0 hanging straight down, + swung forward (rad). */
function pitchOf(a: THREE.Object3D, b: THREE.Object3D): number {
  const ea = a.matrixWorld.elements
  const eb = b.matrixWorld.elements
  const x = eb[12] - ea[12]
  const y = eb[13] - ea[13]
  const z = eb[14] - ea[14]
  const w = WAYS
  return Math.atan2(x * w[6] + y * w[7] + z * w[8], -(x * w[3] + y * w[4] + z * w[5]))
}

export class Drape {
  readonly root: THREE.Object3D
  readonly pieces: Piece[] = []
  /** seconds since it was last stepped */
  idle = 0
  private readonly figure: THREE.Object3D
  private readonly pelvis: THREE.Object3D | null
  private readonly legs: (THREE.Object3D | null)[]
  // the body as read
  private have = false
  private px = 0
  private pz = 0
  private vx = 0
  private vz = 0
  private ax = 0
  private az = 0
  private hipY = 0
  /** the hips' height a frame ago */
  private hipP = 0
  /** what the hips' rise and fall does to the cloth (their acceleration as the hanging cloth feels it), m/s² */
  private hipOpen = 0
  private hairOpen = 0
  /** each thigh's and shin's pitch now, and a frame ago (rad) */
  private readonly legA = new Float64Array(4)
  private readonly legP = new Float64Array(4)
  private speed = 0
  // the springs
  private readonly drag = new Spring(SPRINGS.drag)
  private readonly roll = new Spring(SPRINGS.roll)
  private readonly flare = new Spring(SPRINGS.flare)
  /** (these two hang on the hips: they follow the hips' height, and their lag is the swing) */
  private readonly bounce = new Spring(SPRINGS.flare)
  private readonly hair = new Spring(SPRINGS.hair)
  private readonly stride = [new Spring(SPRINGS.stride), new Spring(SPRINGS.stride)]
  private readonly hem = [new Spring(SPRINGS.hem), new Spring(SPRINGS.hem)]
  private readonly hairWhip = new Spring(SPRINGS.hair)
  // casts
  private castT = -1
  private look: CastLook = CAST.air
  private castTurn = 0
  private castRun = 0
  private runTurn = 0
  private wasCasting = false
  private lastBlow = -1
  private lastSerial = -1
  private hold = 0
  /** the strongest throw seen lately, for checks */
  peak = 0
  /** what every piece shares this frame: gain, shimmer, run flutter, cast flutter, swirl */
  private readonly mix = new Float64Array(5)
  /** how far each piece is turned now, rad */
  private readonly offs: Float64Array

  /** Null when nothing on this body hangs loose. */
  static find(root: THREE.Object3D): Drape | null {
    const d = new Drape(root)
    return d.pieces.length ? d : null
  }

  private constructor(root: THREE.Object3D) {
    this.root = root
    this.figure = root.parent ?? root
    let skin: THREE.Skeleton | null = null
    root.traverse((x) => {
      const m = x as THREE.SkinnedMesh
      if (m.isSkinnedMesh && m.skeleton.bones.length > (skin?.bones.length ?? 0)) skin = m.skeleton
    })
    const bones = (skin as THREE.Skeleton | null)?.bones ?? []
    const named = (n: string): THREE.Object3D | null => bones.find((b) => b.name === n) ?? null
    this.pelvis = named('pelvis')
    this.legs = ['thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r'].map(named)
    const mine = new Set<THREE.Object3D>()
    for (const bone of bones) {
      const hang = bone.userData.hang
      const twin = (bone.userData.cloth as { kind?: string } | undefined)?.kind ?? null
      const kind = hang ? null : pieceOf(bone.name, twin)
      if (!kind || !bone.parent) continue
      const { place, side } = placeOf(twin ? (bone.parent.name || bone.name) : bone.name)
      mine.add(bone)
      this.pieces.push({
        bone, parent: bone.parent, kind, tune: PIECES[kind], place, side,
        phase: place * 1.3 + this.pieces.length * 0.71, under: false,
        given: new THREE.Quaternion(), shown: new THREE.Quaternion(NaN, NaN, NaN, NaN), turn: new THREE.Quaternion(),
      })
    }
    for (const p of this.pieces) p.under = mine.has(p.parent)
    this.offs = new Float64Array(this.pieces.length)
  }

  /** Our turn off the bones again, where nobody has posed them since. Before the game poses the body anew. */
  lift(): void {
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i]
      if (p.bone.quaternion.equals(p.shown)) p.bone.quaternion.copy(p.given)
    }
  }

  /** Back to rest: a teleport, a new outfit, a new match. */
  reset(): void {
    this.have = false
    this.drag.reset()
    this.roll.reset()
    this.flare.reset()
    this.bounce.reset()
    this.hair.reset()
    this.hipOpen = this.hairOpen = 0
    this.hairWhip.reset()
    for (let i = 0; i < 2; i++) {
      this.stride[i].reset()
      this.hem[i].reset()
    }
    this.castT = -1
    this.hold = 0
    for (let i = 0; i < this.pieces.length; i++) this.pieces[i].turn.identity()
  }

  /** Given back for good: every bone as the game left it. */
  release(): void {
    this.lift()
    for (let i = 0; i < this.pieces.length; i++) {
      const p = this.pieces[i]
      p.shown.set(NaN, NaN, NaN, NaN)
      p.turn.identity()
    }
  }

  /** Once a frame, right after the body has been posed (and its cloth hung). */
  step(o: DrapeInput): void {
    const dt = o.dt
    this.idle = 0
    if (!(dt > 0)) return
    this.root.updateMatrixWorld(true)
    this.frame()
    this.read(dt)
    this.casts(o, dt)
    this.spring(dt)
    this.turnAll(o, dt)
  }

  /** The body's own directions: left, up, front (in the world). */
  private frame(): void {
    const e = this.root.matrixWorld.elements
    const w = WAYS
    for (let c = 0; c < 3; c++) {
      const x = e[c * 4]
      const y = e[c * 4 + 1]
      const z = e[c * 4 + 2]
      const n = Math.sqrt(x * x + y * y + z * z) || 1
      w[c * 3] = x / n
      w[c * 3 + 1] = y / n
      w[c * 3 + 2] = z / n
    }
  }

  private read(dt: number): void {
    const fe = this.figure.matrixWorld.elements
    const x = fe[12]
    const z = fe[14]
    const hipY = this.pelvis ? this.pelvis.matrixWorld.elements[13] : fe[13]
    const dx = x - this.px
    const dz = z - this.pz
    const far = dx * dx + dz * dz > READ.jump * READ.jump * dt * dt + 0.0025
    if (!this.have || far || dt > 0.25) {
      if (this.have) this.reset()
      this.have = true
      this.px = x
      this.pz = z
      this.hipY = this.hipP = hipY
      this.bounce.reset(hipY)
      this.hair.reset(hipY)
      this.hipOpen = this.hairOpen = 0
      this.vx = this.vz = this.ax = this.az = 0
      for (let i = 0; i < 2; i++) this.readLeg(i, false)
      return
    }
    const ks = keep(dt, READ.speedT)
    const ka = keep(dt, READ.accelT)
    const nvx = this.vx * ks + (dx / dt) * (1 - ks)
    const nvz = this.vz * ks + (dz / dt) * (1 - ks)
    // (smoothed first and only then held to what is believed: a clamp before would cut a different share of a sudden
    // change at every frame rate)
    this.ax = this.ax * ka + ((nvx - this.vx) / dt) * (1 - ka)
    this.az = this.az * ka + ((nvz - this.vz) / dt) * (1 - ka)
    this.vx = nvx
    this.vz = nvz
    this.hipP = this.hipY
    this.hipY = hipY
    this.px = x
    this.pz = z
    this.speed = Math.sqrt(this.vx * this.vx + this.vz * this.vz)
    for (let i = 0; i < 2; i++) this.readLeg(i, true)
  }

  /** The pitch of the thigh (and the shin under it) of side `i` (0 left, 1 right), now and a frame ago, rad. Their swing
   *  rate is what moved between the two over the frame: no smoothing of our own (the springs smooth it), so the panels
   *  are given the same push however the time is cut into frames. */
  private readLeg(i: number, keepOld: boolean): void {
    const thigh = this.legs[i * 3]
    const calf = this.legs[i * 3 + 1]
    const foot = this.legs[i * 3 + 2]
    if (!thigh || !calf || !foot) return
    const a = pitchOf(thigh, calf)
    const b = pitchOf(calf, foot)
    this.legP[i * 2] = keepOld ? this.legA[i * 2] : a
    this.legP[i * 2 + 1] = keepOld ? this.legA[i * 2 + 1] : b
    this.legA[i * 2] = a
    this.legA[i * 2 + 1] = b
  }

  /** A cast's start throws the cloth open; a held move keeps it open; each blow of a combo flicks it. */
  private casts(o: DrapeInput, dt: number): void {
    const look = CAST[o.element]
    const gain = o.calm ? CALM.gain : 1
    const fresh = o.casting && (!this.wasCasting || (o.serial >= 0 && o.serial !== this.lastSerial))
    if (o.serial >= 0) this.lastSerial = o.serial
    if (fresh) {
      this.look = look
      this.castT = 0
      this.flare.v += look.throw * gain
      this.hairWhip.v += look.whip * gain
      this.peak = Math.max(this.peak, look.throw)
    } else if (o.blow >= 0 && o.blow !== this.lastBlow) {
      this.flare.v += look.throw * BLOW * gain
      this.hairWhip.v += look.whip * BLOW * gain
    }
    this.wasCasting = o.casting
    this.lastBlow = o.blow
    const k = keep(dt, 0.18)
    this.hold = this.hold * k + (o.holding ? look.hold : 0) * (1 - k)
    if (this.castT >= 0) {
      this.castT += dt
      this.castTurn += 2 * Math.PI * this.look.hz * dt
      this.castRun += this.look.run * dt
      if (this.castT >= this.look.time) this.castT = -1
    }
    this.runTurn += 2 * Math.PI * runHz(clamp(this.speed / READ.sprint, 0, READ.sprintMost)) * dt
    // (kept small, so the sines stay exact)
    if (this.runTurn > 1e4) this.runTurn -= 2e3 * Math.PI
    if (this.castTurn > 1e4) this.castTurn -= 2e3 * Math.PI
  }

  private spring(dt: number): void {
    // the body's speed and acceleration in its own directions
    const most = READ.accelMost
    const u = this.vx * WAYS[6] + this.vz * WAYS[8]
    const af = clamp(this.ax * WAYS[6] + this.az * WAYS[8], -most, most)
    const al = clamp(this.ax * WAYS[0] + this.az * WAYS[2], -most, most)
    const strideMost = READ.legMost * READ.stride
    const n = Math.min(14, Math.max(1, Math.ceil(dt / READ.step)))
    const h = dt / n
    const toDrag = soft(u + af * LAG_S, READ.carry)
    const toRoll = -al
    // the hips move from where they were to where they are over the frame, at an even pace; the legs swing at theirs
    const y0 = this.hipP
    const hipV = (this.hipY - y0) / dt
    const v0 = wrap(this.legA[0] - this.legP[0]) / dt
    const v1 = wrap(this.legA[1] - this.legP[1]) / dt
    const v2 = wrap(this.legA[2] - this.legP[2]) / dt
    const v3 = wrap(this.legA[3] - this.legP[3]) / dt
    for (let s = 0; s < n; s++) {
      const y = y0 + hipV * h * (s + 1)
      this.drag.step(toDrag, h)
      this.roll.step(toRoll, h)
      this.flare.step(this.hold, h)
      this.bounce.follow(y, hipV, h)
      this.hair.follow(y, hipV, h)
      this.hairWhip.step(this.hold * 0.5, h)
      this.stride[0].step(v0 * READ.stride, h)
      this.stride[1].step(v2 * READ.stride, h)
      this.hem[0].step(clamp(this.stride[0].x, -strideMost, strideMost) + v1 * READ.shin, h)
      this.hem[1].step(clamp(this.stride[1].x, -strideMost, strideMost) + v3 * READ.shin, h)
    }
    // the hips drop and the cloth stays up: it opens. Hips that rise lift it and it hangs. (Its lag behind them, times
    // the spring's stiffness, is the acceleration it feels.)
    this.hipOpen = clamp((this.bounce.x - this.hipY) * this.bounce.stiff, -most, most)
    this.hairOpen = clamp((this.hair.x - this.hipY) * this.hair.stiff, -most, most)
  }

  private turnAll(o: DrapeInput, dt: number): void {
    // (what every piece shares, kept in numbers: a double handed to a call that is not inlined is boxed)
    const m = this.mix
    const run = clamp(this.speed / READ.sprint, 0, READ.sprintMost)
    m[0] = o.calm ? CALM.gain : 1
    m[1] = o.calm ? CALM.flutter : 1
    m[2] = run * run
    m[3] = this.castT >= 0 ? castEnvelope(this.castT, this.look) * (this.look.flutter / 0.06) : 0
    m[4] = this.look.swirl
    for (let i = 0; i < this.pieces.length; i++) {
      const p = this.pieces[i]
      p.given.copy(p.bone.quaternion)
      if (!o.fine && (p.kind === 'sleeve' || p.kind === 'hood')) {
        p.turn.identity()
        this.offs[i] = 0
        p.shown.copy(p.bone.quaternion)
      } else this.turnOne(p, i)
    }
    // (the strongest throw fades from the checks' view)
    this.peak *= keep(dt, 2)
  }

  /** One piece: the turn that takes its loose end where the body's motion throws it, put on its bone. */
  private turnOne(p: Piece, i: number): void {
    const m = this.mix
    const w = WAYS
    const t = p.tune
    if (p.under) p.parent.updateWorldMatrix(false, false)
    // its ways: out from the body where it hangs (O), round the body (T), and the turns that take its loose end there:
    // open (FL = down × O) and round (SW = down × T)
    const sa = Math.sin(p.place)
    const ca = Math.cos(p.place)
    const ox = w[0] * sa + w[6] * ca
    const oy = w[1] * sa + w[7] * ca
    const oz = w[2] * sa + w[8] * ca
    const tx = w[0] * ca - w[6] * sa
    const ty = w[1] * ca - w[7] * sa
    const tz = w[2] * ca - w[8] * sa
    const dx = -w[3]
    const dy = -w[4]
    const dz = -w[5]
    const fx = dy * oz - dz * oy
    const fy = dz * ox - dx * oz
    const fz = dx * oy - dy * ox
    const sx = dy * tz - dz * ty
    const sy = dz * tx - dx * tz
    const sz = dx * ty - dy * tx

    const leg = p.side > 0 ? 0 : p.side < 0 ? 1 : -1
    let pitch = this.drag.x * t.drag
    if (leg >= 0) pitch += soft((p.kind === 'skirt' ? this.stride[leg].x : this.hem[leg].x) * t.stride, t.swing)
    const roll = this.roll.x * t.roll
    let flare = this.flare.x * t.cast + this.hipOpen * t.bounce
    if (p.kind === 'hair' || p.kind === 'hood') flare = this.hairOpen * t.bounce + this.hairWhip.x * t.cast
    // flutter: the air going past at a run, and the shimmer a cast leaves
    const a1 = this.runTurn + p.phase
    const a2 = this.castTurn + p.phase - this.castRun
    const wave1 = 0.62 * Math.sin(a1) + 0.38 * Math.sin(a1 * 1.618 + 1.7 + p.phase * 0.6)
    const wave2 = 0.62 * Math.sin(a2) + 0.38 * Math.sin(a2 * 1.618 + 1.7 + (p.phase - this.castRun) * 0.6)
    const fr = t.flutter * (m[2] * wave1 + m[3] * wave2) * m[1]
    flare += fr * (1 - m[4] * 0.5)
    const sw = fr * m[4]

    const g = m[0]
    let rx = (w[0] * pitch + w[6] * roll + fx * flare + sx * sw) * g
    let ry = (w[1] * pitch + w[7] * roll + fy * flare + sy * sw) * g
    let rz = (w[2] * pitch + w[8] * roll + fz * flare + sz * sw) * g
    // never in towards the legs or the head by more than a touch
    const inward = rx * fx + ry * fy + rz * fz
    if (inward < -t.inward) {
      const k = -t.inward - inward
      rx += fx * k
      ry += fy * k
      rz += fz * k
    }
    const raw = Math.sqrt(rx * rx + ry * ry + rz * rz)
    // (held softly: a piece driven past its most eases into it, and out again, without a corner)
    const angle = soft(raw, t.most)
    if (raw > 1e-9) {
      const k = angle / raw
      rx *= k
      ry *= k
      rz *= k
    }
    this.offs[i] = angle
    if (angle < 1e-5) {
      p.turn.identity()
      p.shown.copy(p.bone.quaternion)
      return
    }
    // the same turn about the same line, seen from the bone it hangs on (its scale left out)
    const e = p.parent.matrixWorld.elements
    const c0 = Math.sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2]) || 1
    const c1 = Math.sqrt(e[4] * e[4] + e[5] * e[5] + e[6] * e[6]) || 1
    const c2 = Math.sqrt(e[8] * e[8] + e[9] * e[9] + e[10] * e[10]) || 1
    const bx = (e[0] * rx + e[1] * ry + e[2] * rz) / c0
    const by = (e[4] * rx + e[5] * ry + e[6] * rz) / c1
    const bz = (e[8] * rx + e[9] * ry + e[10] * rz) / c2
    const s = Math.sin(angle * 0.5) / (Math.sqrt(bx * bx + by * by + bz * bz) || 1)
    p.turn.set(bx * s, by * s, bz * s, Math.cos(angle * 0.5))
    p.bone.quaternion.premultiply(p.turn)
    p.shown.copy(p.bone.quaternion)
    p.bone.updateWorldMatrix(false, false)
  }

  /** For checks: how far the piece on the bone of this name is turned now, rad (NaN: none). */
  offOf(name: string): number {
    const i = this.pieces.findIndex((p) => p.bone.name === name)
    return i < 0 ? NaN : this.offs[i]
  }

  /** For checks: how far each piece is turned now, rad. */
  offsets(out: { name: string; kind: PieceKind; off: number }[]): void {
    out.length = 0
    this.pieces.forEach((p, i) => out.push({ name: p.bone.name, kind: p.kind, off: this.offs[i] }))
  }

  /** For checks: the springs as they are. */
  get state(): { speed: number; drag: number; roll: number; flare: number; open: number; hair: number; stride: number[]; hem: number[]; casting: boolean } {
    return {
      speed: this.speed, drag: this.drag.x, roll: this.roll.x, flare: this.flare.x, open: this.hipOpen, hair: this.hairOpen,
      stride: [this.stride[0].x, this.stride[1].x], hem: [this.hem[0].x, this.hem[1].x], casting: this.castT >= 0,
    }
  }
}
