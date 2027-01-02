import { MathUtils, Matrix4, Quaternion, type Object3D, type SkinnedMesh } from 'three'
import { makeRng } from '../../bases/core/index.ts'
import type { CaptainState } from '../../game/captain.ts'
import { closure } from '../astra-face-realism/motion.ts'
import type { Weights } from '../hero-facial-expressions/face-shape.ts'
import type { FaceClock } from '../hero-facial-expressions/mood.ts'

const { clamp, smoothstep } = MathUtils

// The face clock sees the same state as the animator. lookYaw already
// selects lock-on, nearest foe or camera, relative to the twisted chest.
type Aim = Pick<CaptainState, 'foeDist'> & Partial<Pick<CaptainState, 'lookYaw' | 'twist' | 'speed'>>

export class Gaze {
  private readonly chain: Quaternion[] = []
  private yaw = 0
  private pitch = 0
  private count = 0
  private since = 1
  private repeat = false
  private lastDouble = -3
  private skipRepeat = false
  private upper = 0.1
  private lower = 0
  private readonly doubles = new Uint8Array(64)
  // A private numeric output keeps the clock's source channels intact.
  // Writing the fractional lids back to its keyed record boxes both on V8.
  readonly output: Weights = {
    lid: 0.1, lower: 0.2, yaw: 0, pitch: 0, knit: 0, inner: 0,
    smileL: 0, smileR: 0, press: 0, jaw: 0, stretch: 0,
  }

  constructor(root: Object3D, mesh: SkinnedMesh, seed = 1) {
    // Match the fitted lids' sequence so both layers schedule the same
    // second sweep, even when only the plain face clock is running.
    const random = makeRng(seed)
    for (let i = 0; i < this.doubles.length; i++) this.doubles[i] = random() < 0.15 ? 1 : 0
    const skeleton = mesh.skeleton
    const head = skeleton.getBoneByName('Head')
    if (!head) return
    // Cache references, never a previous frame's world matrices. The final
    // rotation takes the target from bone space into the eye's bind space.
    const bind = new Matrix4().multiplyMatrices(skeleton.boneInverses[skeleton.bones.indexOf(head)], mesh.bindMatrix)
    bind.extractRotation(bind)
    this.chain.push(new Quaternion().setFromRotationMatrix(bind))
    for (let joint: Object3D | null = head; joint && joint !== root; joint = joint.parent) {
      this.chain.push(joint.quaternion)
    }
  }

  step(clock: FaceClock, dt: number, state: Aim, quiet: boolean): void {
    const w = clock.weights
    const out = this.output
    if (dt <= 0) return
    out.knit = w.knit
    out.inner = w.inner
    out.smileL = w.smileL
    out.smileR = w.smileR
    out.press = w.press
    out.jaw = w.jaw
    out.stretch = w.stretch
    if (quiet || clock.mood === 'out') {
      this.pitch = this.yaw = out.pitch = out.yaw = 0
      out.lid = w.lid
      out.lower = w.lower
      this.count = clock.blinks
      this.repeat = false
      this.since = 1
      return
    }

    // Behind the shoulder the camera heading wraps through +/- pi. Ease
    // back to travel instead of flipping the pupils between the corners.
    // Previews pass only foeDist. Test for a field before loading it: a
    // `?? 0` read mixes undefined with the doubles from a live state, and
    // V8 then boxes the double on every frame (about 16 bytes a tick).
    const look = 'lookYaw' in state ? state.lookYaw as number || 0 : 0
    const twist = 'twist' in state ? state.twist as number || 0 : 0
    const heading = twist + look * (1 - smoothstep(Math.abs(look), 1.1, 1.95))
    let x = Math.sin(heading), y = 0, z = Math.cos(heading)
    for (let i = this.chain.length - 1; i >= 0; i--) {
      const q = this.chain[i]
      // Rotate the sight line by the inverse local quaternion.
      const a = 2 * (q.z * y - q.y * z)
      const b = 2 * (q.x * z - q.z * x)
      const c = 2 * (q.y * x - q.x * y)
      x += q.w * a + q.z * b - q.y * c
      y += q.w * b + q.x * c - q.z * a
      z += q.w * c + q.y * a - q.x * b
    }
    const follow = smoothstep(z, -0.38, 0.18)
    const focus = state.foeDist < 15
    const k = 1 - Math.exp(-dt * (focus ? 30 : 21))
    this.yaw += (clamp(Math.atan2(x, z), -0.22, 0.22) * follow - this.yaw) * k
    this.pitch += (clamp(y, -0.095, 0.085) * follow - this.pitch) * k
    // Retain the face clock's seeded saccades, smallest during a sprint.
    const drift = focus ? 0.7 : 1 - 0.65 * smoothstep('speed' in state ? state.speed as number || 0 : 0, 1, 6)
    out.yaw = clamp(this.yaw + drift * w.yaw, -0.24, 0.24)
    out.pitch = clamp(this.pitch + drift * w.pitch, -0.11, 0.1)

    // Share the seeded starts, startles and occasional second sweep with
    // the fitted lids. Catch a dropped frame over the closed part of the
    // sweep. Let the upper lid release more slowly than it descends.
    if (this.count !== clock.blinks) {
      this.count = clock.blinks
      this.since = 0
      // Leave two ordinary blinks between pairs, even for clustered seeds.
      const pair = clock.mood !== 'flinch' && !!this.doubles[this.count % this.doubles.length]
      this.skipRepeat = pair && this.count - this.lastDouble < 3
      this.repeat = pair && !this.skipRepeat
      if (this.repeat) this.lastDouble = this.count
    } else this.since += dt
    const t = this.repeat && this.since >= 0.25 ? this.since - 0.25 : this.since
    const shut = t >= 0.045 && t - dt < 0.045
    // During a suppressed repeat, keep the aperture just before the
    // fitted lids' second sweep. Always let a new hit through.
    if (!this.skipRepeat || this.since <= 0.25 || this.since >= 0.39 || clock.mood === 'flinch') {
      this.upper = w.lid
      this.lower = w.lower
    }
    const rest = clamp(this.upper + (0.048 - this.pitch * 0.76) * (1 - this.upper), 0, 1)
    out.lid = shut ? 1 : Math.max(rest, closure(t), rest + (out.lid - rest) * Math.exp(-dt * 21))
    out.lower = this.lower * (1 - out.lid) / Math.max(0.001, 1 - this.upper)
  }
}
