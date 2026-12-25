// One emote on one hero: when it may begin, how it comes and goes, and which way the hero turns for it. The clock and the
// weight are pure (`EmoteClock`); `Performer` puts them on the city's hero, between the library's pose and the boots' last
// touch of the ground, the way the ready stances do (src/character/stances/player.ts).
import * as THREE from 'three'
import type { MotionBody } from '../../game/motion-body.ts'
import { clamp, smooth, wrap } from '../../game/motion-math.ts'
import { makePose, mixPose } from '../../game/motion-pose.ts'
import { BONES, CLOTH_START, FINGER_START, canonBone } from '../../game/motion-rig.ts'
import { fingersOf, poseEmote, type Emote } from './emotes.ts'

export const EMOTE = {
  /** s to go into one, and to be let go when the hero walks off */
  ease: 0.3,
  cut: 0.24,
  /** faster than this (m/s) the hero is walking */
  walking: 0.35,
  /** turning to the camera: rad/s, how far off it they stay (rad), and the longest the emote waits for it (s) */
  turn: 7,
  off: 0.32,
  wait: 0.75,
  /** s a hand takes to close or to open flat */
  hand: 0.22,
} as const

/** Pure: seconds in, weight out. */
export class EmoteClock {
  emote: Emote | null = null
  /** seconds into the emote */
  t = 0
  weight = 0
  private next: Emote | null = null
  private leaving = false
  private from = 0
  private left = 0

  get active(): boolean {
    return this.emote !== null
  }

  /** Something is played, or about to be, and has not been told to end. */
  get playing(): Emote | null {
    return this.next ?? (this.leaving ? null : this.emote)
  }

  /** Begins it; another one that runs is let go first. The one that stays, asked for again, ends. */
  play(emote: Emote): void {
    if (this.playing === emote && emote.stay) return this.stop()
    if (this.emote) {
      this.stop()
      this.next = emote
    } else this.begin(emote)
  }

  /** Lets go of the body, at once but not with a jerk. */
  stop(): void {
    this.next = null
    if (!this.emote || this.leaving) return
    // (whoever sits gets up the way they went down, unless they walk off)
    this.leaving = true
    this.from = this.weight
    this.left = this.emote.stay ? Math.min(this.t, this.emote.seconds) : EMOTE.cut
  }

  /** `walking`: the legs are needed now. */
  step(dt: number, walking = false): void {
    const { emote } = this
    if (!(dt > 0) || !emote) return
    if (walking && !(this.leaving && this.left <= EMOTE.cut)) {
      this.next = null
      this.leaving = true
      this.from = this.weight
      this.left = EMOTE.cut
      this.rising = false
    }
    if (this.leaving) {
      this.left -= dt
      if (this.rising) {
        this.t = Math.max(0, Math.min(this.t, emote.seconds) - dt)
        this.weight = Math.min(this.from, smooth(this.left / EMOTE.ease))
      } else this.weight = this.from * smooth(this.left / EMOTE.cut)
      if (this.left <= 0) this.end()
      return
    }
    this.t += dt
    this.weight = Math.max(this.weight, smooth(this.t / EMOTE.ease))
    if (!emote.stay) {
      // its last keys are the arms at ease: over them the body is handed back
      this.weight = Math.min(this.weight, smooth((emote.seconds - this.t) / EMOTE.ease))
      if (this.t >= emote.seconds) this.end()
    }
  }

  private rising = false

  private begin(emote: Emote): void {
    this.emote = emote
    this.t = this.weight = 0
    this.leaving = false
    this.rising = !!emote.stay
  }

  private end(): void {
    const { next } = this
    this.next = this.emote = null
    this.t = this.weight = 0
    this.leaving = false
    if (next) this.begin(next)
  }
}

/** What is needed of a `BaseHero`. */
export interface Actor {
  readonly root: THREE.Object3D
  readonly captain: { readonly root: THREE.Object3D }
  readonly state: { speed: number; turnRate: number; lookYaw: number; height: number }
  readonly stance: { update(dt: number, body: MotionBody, busy: boolean): boolean }
}

const FIG = makePose()
const Q = new THREE.Quaternion()

export class Performer {
  readonly clock = new EmoteClock()
  private fingers: (THREE.Object3D | null)[] | null = null
  /** the stance's own `update`, and whether it was this very object's */
  private readonly was: boolean
  private readonly own: Actor['stance']['update']
  private readonly mine: Actor['stance']['update']
  /** how far the hero is turned away from where the walk has them, and where to (rad) */
  private turned = 0
  private want = 0
  private waiting: Emote | null = null
  private waited = 0
  private failed = false
  /** the hero's own height over the ground while it is not told as it is (`lay`) */
  private height: number | null = null

  constructor(readonly hero: Actor) {
    const { stance } = hero
    this.was = Object.hasOwn(stance, 'update')
    this.own = stance.update
    // (on this one hero's stance only: fights have theirs)
    stance.update = this.mine = (dt, body, busy) => {
      const changed = this.own.call(stance, dt, body, busy)
      return this.lay(body) || changed
    }
  }

  get playing(): Emote | null {
    return this.waiting ?? this.clock.playing
  }

  /** `camera`: turn to it first. */
  play(emote: Emote): void {
    if (this.failed || this.hero.state.speed > EMOTE.walking) return
    if (this.playing === emote && emote.stay) return this.stop()
    if (this.clock.active) return this.clock.play(emote)
    this.waiting = emote
    this.waited = 0
    // `lookYaw` is where the camera looks, from where the walk has the body; they turn to face it, a little to one side
    const to = wrap(this.hero.state.lookYaw + Math.PI)
    const side = wrap(to - this.turned) < 0 ? EMOTE.off : -EMOTE.off
    this.want = Math.abs(wrap(to - this.turned)) < EMOTE.off * 1.5 ? this.turned : this.turned + wrap(to - this.turned) + side
  }

  stop(): void {
    this.waiting = null
    this.clock.stop()
  }

  /** Before the hero is posed, each frame: the walk has just put them where they are. */
  before(dt: number): void {
    const { state, root } = this.hero
    const walking = state.speed > EMOTE.walking
    if (walking) {
      this.waiting = null
      this.want = 0
      this.turned = wrap(this.turned)
    }
    this.clock.step(dt, walking)
    if (this.turned === 0 && this.want === 0 && !this.waiting) return
    const was = this.turned
    const left = this.want - was
    // (quick at first, soft at the end)
    this.turned += clamp(left * Math.min(1, dt * 9), -EMOTE.turn * dt, EMOTE.turn * dt)
    if (Math.abs(this.want - this.turned) < 0.004) this.turned = this.want
    root.rotation.y += this.turned
    // the feet step round and the head keeps to the body's own front
    state.turnRate -= (this.turned - was) / dt
    state.lookYaw *= Math.max(0, 1 - Math.abs(this.turned) * 4)
    if (!this.waiting) return
    this.waited += dt
    if (Math.abs(this.want - this.turned) < 0.12 || this.waited > EMOTE.wait) {
      this.clock.play(this.waiting)
      this.waiting = null
    }
  }

  /** After the hero is posed, each frame. */
  after(): void {
    if (this.height !== null) this.hero.state.height = this.height
    this.height = null
  }

  /** Over the pose the library has just written. Never throws: this runs inside the city's own frame. */
  private lay(body: MotionBody): boolean {
    const { emote, t, weight } = this.clock
    if (!emote || weight <= 0 || this.failed) return false
    try {
      const { pose } = body.graph
      poseEmote(FIG, emote, t, pose, body.rest)
      this.close(body, emote, t, weight)
      body.write(mixPose(FIG, pose, FIG, weight))
      // the boots' last touch of the ground lowers a body until its soles stand on it: not one that kneels, soles up
      if (emote.sit) {
        this.height ??= this.hero.state.height
        this.hero.state.height = Math.max(this.height, 0.002)
      }
      return true
    } catch (e) {
      console.warn('The emote could not be played:', e)
      this.failed = true
      this.clock.stop()
      return false
    }
  }

  /** The fingers, over however the hands are held. */
  private close(body: MotionBody, emote: Emote, t: number, weight: number): void {
    if (!this.fingers) {
      const at = new Map<string, THREE.Object3D>()
      this.hero.captain.root.traverse((o) => {
        const n = canonBone(o.name)
        if (n && !at.has(n)) at.set(n, o)
      })
      this.fingers = BONES.slice(FINGER_START, CLOTH_START).map((n) => at.get(n) ?? null)
    }
    const k = weight * smooth(t / EMOTE.hand) * (emote.stay ? 1 : smooth((emote.seconds - t) / (EMOTE.hand + EMOTE.ease)))
    if (k < 0.002) return
    const shapes = fingersOf(body.rest)
    const half = this.fingers.length / 2
    for (let n = 0; n < this.fingers.length; n++) {
      const r = shapes[emote.shape[n < half ? 0 : 1]]
      const i = n * 4
      this.fingers[n]?.quaternion.slerp(Q.set(r[i], r[i + 1], r[i + 2], r[i + 3]), k)
    }
  }

  dispose(): void {
    const { stance } = this.hero
    // (somebody may have wrapped it after us: theirs stays, and ours only passes on)
    if (stance.update === this.mine) {
      if (this.was) stance.update = this.own
      else delete (stance as Partial<Actor['stance']>).update
    }
    this.failed = true
  }
}
