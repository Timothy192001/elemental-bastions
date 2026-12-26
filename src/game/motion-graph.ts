/**
 * What a body does now (100-clip motion library): takes the game's speeds, wishes, moves and blows, picks and blends the
 * library's clips, and gives one finished pose a tick.
 *
 *   legs:   idle - walk - jog - sprint by speed and heading on one stride clock, start / stop / pivot, jump and land,
 *           whole-body acts (evades, knock-downs)
 *   over:   a move on the game's clock, a guard, a blow while running: from the waist up over running legs, the whole
 *           body when it stands, anything between as it is carried along
 *   then:   every change of clip flows on (Inertia), light blows, a guard's shudder, lean, breath, the look, and the
 *           feet kept where they stand (motion-legs.ts)
 *
 * Pure, no allocation per tick, tested in motion-graph.test.ts.
 */
import { clipTime, FPS, framePose, mirrorClip, rootStep, samplePose, sampleRoot, travels, type PoseClip } from './motion-clip.ts'
import { AIR, CLIP, FEET_SIZE, footPath, GAIT, Legs, legsWant, phaseTime, sampleFeet, STAND, standPace, type FootPath } from './motion-legs.ts'
import { clamp, clamp01, quatApart, quatMul, quatMulInv, quatTurn, ramp, smooth, springTo, wrap, type Spring } from './motion-math.ts'
import { addPose, copyPose, diffPose, Inertia, layerPose, makePose, mixPose, parentTurn, ROOT_TURN, turnBone, type Pose } from './motion-pose.ts'
import { BONE, makeMask, MASK, PARENT, type Mask } from './motion-rig.ts'
import { landingDepth, landingTime, posture, slopeLean, softCap, BODY } from './body-physics.ts'
import { CALM_CLIP } from './calm-stance.ts'
import { carryStride, clearSleeves } from './motion-gait.ts'
import { FOLLOW, Follow, breathAt, weightAt } from './motion-follow.ts'
import { guardRole, idleRole, isRole, type Bend, type RoleId } from './motion-roles.ts'
import type { MotionClip, MotionEvent, MotionGraph, MotionInput, MotionLibrary, MotionPlace } from './motion-types.ts'

export const GRAPH = {
  /** a body never comes round quicker than this, however the game turns the figure (rad/s): on its own feet, and while a
   *  move or an evade that may spin has it; and how it eases onto the last of the way (s) */
  face: { turn: 14, move: 28, ease: 0.045 },
  /** seconds the old motion takes to flow into the new one, by what begins */
  blend: { idle: 0.26, go: 0.16, start: 0.2, stop: 0.24, move: 0.17, cut: 0.1, lean: 0.28, out: 0.28, guard: 0.15, act: 0.1, actOut: 0.2, hit: 0.07, jump: 0.09, fall: 0.2, land: 0.1 },
  gait: {
    /** slower than this the figure stands (m/s) */
    still: 0.10,
    /** ... and one that creeps on without getting quicker goes by single steps below this: a stride so slow would be dragged
     *  (a fighter, the hero at home) */
    creep: [0.27, 0.33],
    /** the blend follows the real speed this quickly (s) */
    ease: 0.09,
    /** the clips may play this much slower or faster than they were made (times) */
    slow: 0.75,
    fast: 1.4,
    /** ... and the feet's travel be stretched at most this much for the rest */
    stretch: 1.5,
    /** ... and follows a change of speed this quickly (s) */
    reach: 0.06,
    /** strides a second a person takes at v m/s: a v / (v + b); how far a clip's own stride gives way to that (0..1) */
    often: [1.85, 1.35, 0.65],
    /** Extra strides/s while the longer sprint clip takes over. Fade out as ground speed catches up. */
    sprintPace: 0.26,
    /** Fractional increase in turnover from a brisk walk to a full jog. */
    runBoost: 0.175,
    /** Stop adding strides above this rate (cycles/s) to leave time for contact at 30 Hz. */
    runLimit: 2.37,
    /** the share of a stride each foot of a runner stands for at v m/s: a - b v, no less than the last (a clip that
     *  stands longer keeps its own) */
    duty: [0.42, 0.028, 0.2],
    /** a leap that is cut short rises less: this times as much as it is shorter, no less than the second */
    bounce: [1.15, 0.4],
    /** how much of the fighting stance arms and chest keep while the legs run (0..1): straight ahead, sideways and
     *  back; nothing of it in a sprint */
    arms: [0, 0.7],
  },
  /** hips turned toward the way a figure runs while its chest stays on the foe: sideways this much (radians), running
   *  backward its back this much, changing over past these angles from straight ahead; how quickly. A cast that turns
   *  the chest further than `twist` against them takes them along, to `most` */
  hips: { side: 0.6, back: 0.42, swap: [1.75, 2], ease: 0.12, twist: 0.7, most: 0.95 },
  /** a figure carried faster than the second (m/s) gives its legs back wholly, slower than the first not at all */
  carried: { from: 0.35, to: 1.3, ease: 0.1 },
  /** lean into a change of speed and into a turn (how far: body-physics.ts): how quickly the push is felt and followed, how far it
   *  goes into a bend before the feet have pushed (radians),
   *  how far the hips go along, how quickly it lets go where something else takes the body over (s) */
  lean: { slow: 0.17, felt: 0.1, ease: 0.1, ahead: 0.1, hips: 0.35, over: 0.55, air: 0.3, swap: 0.16 },
  /** the knees bend before a jump: hips down (m), chest forward (radians), how quickly (s) */
  crouch: { down: 0.1, chest: 0.12, ease: 0.09 },
  /** the look: how much of the way the head is off is put right, how far head, neck and chest go (radians), how quickly */
  look: { keep: 0.8, neck: 0.4, turn: 1.15, up: 0.6, chest: 0.3, chestFrom: 0.55, ease: 0.16 },
  /** at rest: a breath (s, radians), the weight going from leg to leg (s, metres) */
  breath: { time: 3.7, chest: 0.027, shoulders: 0.034, sway: 8.3, hips: 0.02, roll: 0.018 },
  /** held up in the air, or gathering power: the seconds one sway takes from side to side and one up and down; hips (leg
   *  lengths: sideways, up), how the body rolls over them, how the legs tread and the arms balance (radians); how much of
   *  it is left on the ground; how soon it is there, and after how long in a fall (s) */
  hover: { side: 1.7, up: 1.15, hips: [0.03, 0.035], roll: 0.07, thigh: 0.13, knee: 0.2, arms: [0.13, 0.1], ground: 0.4, ease: 0.3, fall: 0.5 },
  /** a blow on a guard: how it gives way and shakes back (rad/s, damping, radians at full strength, metres) */
  shudder: { speed: 19, damp: 0.34, kick: 3.1, back: 0.03 },
  /** a guard that came as one raise-and-lower: seconds of its clip it takes to come up, how far and how slowly it sways
   *  while it is held (s of the clip, s a sway), how it comes back up after a blow (s) */
  guard: { raise: 0.17, sway: 0.03, every: 2.6, back: 0.3 },
  /** an evasion in the game's own time: how much of the clip's run-up is shown (s), how much quicker than made it may
   *  play, how soon it is at its own pace again when it is there (s) */
  evade: { runUp: 0.05, quick: 1.9, calm: 0.06 },
  /** a fall and the kip-up after it share the time the game has for them: at most this much quicker than made, with this
   *  share of the lying left */
  down: { quick: 1.7, lie: 0.4 },
  /** thrown into the air: the share of a fall's way to the ground at which the body hangs, how gently it comes to that and
   *  how slowly it goes on from there (s, clip seconds a second), how long before its lowest the landing begins (s) */
  flung: { hang: 0.44, ease: 0.1, drift: 0.12, low: 0.12 },
  /** blows stronger than this take the whole body (or, running, all of the chest) */
  strong: 0.55,
  /** a clip that ends in another stance than the body's own is left once it has come this share of the way back from its
   *  furthest (1 = all of it), and the stance takes over in so many seconds: no standing up only to sink down again */
  leave: { hit: 0.5, knockback: 0.7, roll: 0.6, other: 0.93, same: 0.1, ease: 0.32 },
  /** a start: how much quicker than made its clip may play, the speed from which the stride has caught up with it (m/s),
   *  how much lean the push adds and the longest a walk uses the sprint start (s) */
  start: { most: 1.7, until: 4.6, lean: 0.45, pushTime: 0.18 },
  /** a stop: how hard the game brakes (m/s2), how much quicker than made its clip may play, the least time on the way
   *  that is worth one (s). The stance takes over before the hips come up past its own height: so many seconds ahead of
   *  it. A body that stands never rises faster than `rise` (leg lengths a second) out of what it did before: no hop */
  stop: { brake: 28, most: 1.4, after: 0.35, ahead: 0.1, rise: 0.2 },
  /** a body at rest and at ease (`ready` under the first) catches its breath when it has worked harder than the second
   *  (motion-follow.ts `effort`), until that is under the third. Being at ease alone is no reason to double over */
  tired: [0.09, 0.6, 0.35],
  air: { /** falls without a jump count after this (s) */ late: 0.09, rise: 1.5, fall: -2.5, reach: 1.1, reachK: 0.55 },
  /** a landing on the run: how much of the full one the clip shows, and how much quicker it is over (times) */
  land: { moving: 0.62, quick: 0.62 },
} as const

/** Into a cast the arms are on time while the legs may take a little longer. */
const CAST_MASK: Mask = makeMask((n) => (/^(thigh|calf|foot|ball|skirt|hem)_|^pelvis/.test(n) ? 1 : /^spine|^neck|^Head/.test(n) ? 0.8 : 0.62))

const WALKS: readonly RoleId[] = ['walk.f', 'walk.l', 'walk.b', 'walk.r']
const JOGS: readonly RoleId[] = ['jog.f', 'jog.l', 'jog.b', 'jog.r']
const DIR_X = [0, 1, 0, -1]
const DIR_Z = [1, 0, -1, 0]
/** the gaits' places in the weight table: 0-3 walk f l b r, 4-7 jog, 8 sprint */
const GAITS = 9
const SPRINT = 8

interface Gait {
  m: MotionClip
  path: FootPath
  /** the lowest its hips come (leg lengths) */
  low: number
  /** metres one turn of it covers, and which way */
  step: number
  dx: number
  dz: number
  /** turns a second at its own pace */
  pace: number
}

/** A clip playing on the graph's own clock, or on the game's. */
class Playing {
  on = false
  m: MotionClip | null = null
  path: FootPath | null = null
  t = 0
  /** clip seconds a second */
  rate = 1
  /** clip seconds played last tick */
  gone = 0
  set(m: MotionClip, path: FootPath, t = 0, rate = 1): void {
    this.on = true
    this.m = m
    this.path = path
    this.t = t
    this.rate = rate
    this.gone = 0
  }
}

export interface FullGraph extends MotionGraph {
  /** for the lab and the tests: the feet */
  readonly legs: Legs
}

const SPINE = [BONE.spine1, BONE.spine2, BONE.spine3]
const X = new Float32Array(16)
/** the longest step the graph takes at once (s) */
const LONG = 0.1
const flat = (): number => 0
/** a vector of the figure's as a body turned `cs`, `sn` further to its left has it */
const turnX = (x: number, z: number, cs: number, sn: number): number => x * cs - z * sn
const turnZ = (x: number, z: number, cs: number, sn: number): number => x * sn + z * cs

class Graph implements FullGraph {
  readonly pose = makePose()
  readonly step = new Float32Array(4)
  readonly legs: Legs
  lift = 0
  state = 'idle'
  readonly shown: { clip: MotionClip | null; t: number } = { clip: null, t: 0 }

  private readonly lib: MotionLibrary
  // ---- the last poses before the finishing touches, for the flow from one clip into the next
  private now = makePose()
  private last = makePose()
  private last2 = makePose()
  private readonly inertia = new Inertia()
  // ---- where it stood at the last update, and on the way from there (a long update goes in several ticks)
  private readonly was: MotionPlace = { x: 0, y: 0, z: 0, yaw: 0, ground: flat }
  private readonly mid: MotionPlace = { x: 0, y: 0, z: 0, yaw: 0, ground: flat }
  private readonly own = new Float32Array(4)
  // ---- how far the body still has to come round to where the figure already faces (radians: + = it faces further left),
  // and the figure as that body sees it
  private behind = 0
  private faced = 0
  private readonly spot: MotionPlace = { x: 0, y: 0, z: 0, yaw: 0, ground: flat }
  private readonly told: MotionInput = { vx: 0, vz: 0, wishX: 0, wishZ: 0, sprint: false, grounded: true, y: 0, vy: 0, bend: 'earth', ready: 1, guard: false, crouch: false, calm: false, lookYaw: 0, lookPitch: 0, move: null }
  private first = true
  private lastDt = 1 / 60
  /** a change of clip this tick: the seconds it takes to settle (0 = none) */
  private cut = 0
  private cutMask: Mask | undefined
  // ---- scratch
  private readonly a = makePose()
  private readonly b = makePose()
  private readonly c = makePose()
  private readonly d = makePose()
  private readonly e = makePose()
  private readonly feetA = new Float32Array(FEET_SIZE)
  private readonly feetB = new Float32Array(FEET_SIZE)
  private readonly want = legsWant()
  // ---- the gaits
  private readonly gaits: Gait[] = []
  private readonly w = new Float32Array(GAITS)
  private still = 1
  private phase = 0
  /** turns a second now */
  private pace = 0
  /** the share of a stride each running foot stands for, and what is left of the clips' rise and fall */
  private duty = 0
  private bounce = 1
  private readonly sx: Spring = { x: 0, v: 0 }
  private readonly sz: Spring = { x: 0, v: 0 }
  private readonly sprintW: Spring = { x: 0, v: 0 }
  private readonly tx: Spring = { x: 0, v: 0 }
  private readonly tz: Spring = { x: 0, v: 0 }
  private readonly hip: Spring = { x: 0, v: 0 }
  private hipBack = false
  /** the way the chest of a clip over running legs faces; how much of the way goes straight ahead (0..1) */
  private chest = 0
  private ahead = 1
  private moving = false
  /** seconds on the way */
  private goT = 0
  private speed = 0
  private wasSpeed = 0
  private topSpeed = 0
  // ---- standing
  private bend: Bend = 'earth'
  private stance!: MotionClip
  private stancePath!: FootPath
  private calm = false
  private tiredClip: MotionClip | null = null
  private restT = 0
  private tired = 0
  // ---- a clip in place of the gaits: start, stop, pivot
  private readonly way = new Playing()
  private wayKind: 'start' | 'stop' | 'pivot' = 'start'
  private wayFar = 0
  private wayTurn = 0
  // ---- whole-body acts
  private readonly act = new Playing()
  private actKind: 'evade' | 'hit' | 'knockback' | 'flung' | 'fall' | 'lie' | 'kipup' | 'roll' | 'play' | 'die' = 'play'
  private actLie = 0
  /** the clip second from which an act goes on at its own pace, and how fast the kip-up after a fall plays */
  private actGo = Infinity
  private upRate = 1
  /** seconds since it was thrown into the air */
  private flungT = 0
  /** seconds from a fall's beginning to the kip-up, where the game asks for it */
  private actUp = Infinity
  private actFree = false
  // ---- in the air
  private air = false
  private airT = 0
  private readonly jump = new Playing()
  private readonly apex = new Playing()
  private readonly land = new Playing()
  private landK = 0
  private landTime = 0.4
  private lastVy = 0
  private offT = 0
  private height = 0
  private rising = 0
  // ---- over the legs
  private readonly over = new Playing()
  private overKind: 'none' | 'move' | 'guard' | 'play' | 'hit' = 'none'
  private overLegs = 1
  private serial = -1
  private clipName = ''
  private guard = false
  /** seconds a raised guard has been held (-1: still coming up); a blow on it plays the rest of its clip */
  private heldT = -1
  private caught = false
  private readonly carried: Spring = { x: 0, v: 0 }
  private share = 1
  // ---- laid on top
  private readonly knock = new Playing()
  private readonly timed = [this.knock, this.land, this.apex, this.jump]
  private knockK = 0
  private readonly shX: Spring = { x: 0, v: 0 }
  private readonly shZ: Spring = { x: 0, v: 0 }
  private readonly slowX: Spring = { x: 0, v: 0 }
  private readonly slowZ: Spring = { x: 0, v: 0 }
  /** how much the air, something over the legs and the going count now: eased, or the body would jump with each change */
  private airW = 0
  private overW = 0
  private goW = 0
  private startW = 0
  private readonly crouch: Spring = { x: 0, v: 0 }
  private readonly feltX: Spring = { x: 0, v: 0 }
  private readonly feltZ: Spring = { x: 0, v: 0 }
  private readonly slope: Spring = { x: 0, v: 0 }
  private readonly leanX: Spring = { x: 0, v: 0 }
  private readonly leanZ: Spring = { x: 0, v: 0 }
  private readonly lookY: Spring = { x: 0, v: 0 }
  private readonly lookP: Spring = { x: 0, v: 0 }
  /** how much of the finishing touches this body takes now: none while a planted move plays its own clip */
  private touch = 1
  private lookK = 1
  private breathT = 0
  private swayT = 0
  private hoverT = 0
  private hoverW = 0
  private yaw = 0
  private spin = 0
  private readonly names = new Map<string, string>()

  constructor(lib: MotionLibrary, seed: number) {
    this.lib = lib
    this.legs = new Legs(lib.rest)
    const r = Math.abs(Math.sin(seed * 12.9898 + 4.1) * 43758.5453) % 1
    this.breathT = r * GRAPH.breath.time
    this.swayT = r * 5 * GRAPH.breath.sway
    this.restT = r * 1.7
    this.refresh()
  }

  // ------------------------------------------------------------------------------------------ clips

  refresh(): void {
    this.gaits.length = 0
    for (let i = 0; i < 4; i++) this.gaits.push(this.gait(WALKS[i], i))
    for (let i = 0; i < 4; i++) this.gaits.push(this.gait(JOGS[i], i))
    this.gaits.push(this.gait('sprint', 0))
    this.setStance(this.bend)
    const { lib } = this
    this.jump.set(lib.get('jump'), this.path(lib.get('jump')))
    this.apex.set(lib.get('apex'), this.path(lib.get('apex')))
    this.land.set(lib.get('land.soft'), this.path(lib.get('land.soft')))
    this.land.on = false
    this.clipName = ''
    // whatever plays now goes on in the clip that took its place
    for (const p of [this.act, this.way, this.over, this.knock])
      if (p.on && p.m?.role) {
        const m = lib.get(p.m.role)
        if (m !== p.m) {
          p.t *= m.clip.duration / (p.m.clip.duration || 1)
          p.m = m
          p.path = this.path(m)
        }
      }
    // (a pack that comes in during a match: the body flows into its clips)
    if (!this.first) this.change(0.15)
  }

  private path(m: MotionClip, gait = false): FootPath {
    return footPath(m.clip, this.lib.rest, gait)
  }

  private gait(role: RoleId, dir: number): Gait {
    const m = this.lib.get(role)
    const path = this.path(m, true)
    const seconds = Math.max(0.2, path.seconds)
    // a clip that was made for one way and stands in for another still goes that way: its feet are turned (stride warping)
    const s = Math.max(0.4, path.speed)
    let low = Infinity
    for (let f = 0; f < m.clip.frames; f++) low = Math.min(low, m.clip.hips[f * 3 + 1] + path.sink[f] / this.lib.rest.leg)
    return { m, path, low, step: s * seconds, dx: path.speed > 0.2 ? path.vx / path.speed : DIR_X[dir], dz: path.speed > 0.2 ? path.vz / path.speed : DIR_Z[dir], pace: 1 / seconds }
  }

  private setStance(bend: Bend): void {
    this.bend = bend
    this.stance = (this.calm ? this.lib.named(CALM_CLIP) : null) ?? this.lib.get(idleRole(bend))
    this.stancePath = this.path(this.stance)
    this.tiredClip = this.lib.get('recover')
    this.leaves.clear()
  }

  /** The new clips begin now; the body gets there in about `seconds`. */
  private change(seconds: number, mask?: Mask): void {
    if (this.cut && this.cut <= seconds) return
    this.cut = seconds
    this.cutMask = mask
  }

  private readonly follow = new Follow()

  private name(prefix: string, id: string): string {
    const key = prefix + id
    let s = this.names.get(key)
    if (!s) this.names.set(key, (s = key))
    return s
  }

  // ------------------------------------------------------------------------------------------ events

  event(e: MotionEvent): void {
    const { lib } = this
    const B = GRAPH.blend
    switch (e.kind) {
      case 'hit': {
        const m = lib.get(`hit.${e.side}`)
        this.follow.blow(e.side, e.strength)
        const strong = e.strength >= GRAPH.strong
        if (strong && !this.busy()) {
          if (this.moving && !this.air) this.putOver('hit', m, 1)
          else this.begin('hit', m, 0, B.hit)
          this.change(B.hit)
        } else {
          this.knock.set(m, this.path(m), 0, 1)
          this.knockK = 0.35 + 0.65 * clamp01(e.strength)
          // (starts from nothing, so it needs no blend of its own; one that was still running does)
          this.change(B.hit)
        }
        break
      }
      case 'blocked': {
        this.catchBlow(!!e.parry)
        const x = e.side === 'left' ? -1 : e.side === 'right' ? 1 : 0
        const z = e.side === 'front' ? -1 : e.side === 'back' ? 1 : 0
        const k = GRAPH.shudder.kick * (0.35 + 0.65 * clamp01(e.strength))
        this.shX.v += x * k
        this.shZ.v += z * k
        break
      }
      case 'knockback':
        this.begin('knockback', lib.get('knockback'), e.seconds ?? 0, B.hit)
        break
      case 'knockdown': {
        const fall = lib.get('knockdown')
        const up = lib.get('kipup')
        this.begin('fall', fall, 0, B.hit)
        this.actLie = Math.max(0, e.lie)
        // up again when the game says so: the kip-up starts early enough for that
        this.upRate = 1
        this.actUp = e.seconds ? Math.max(0.3, e.seconds - up.clip.duration) : Infinity
        if (e.seconds && fall.go && up.go) {
          // both clips say how long they need: they share the time there is
          const D = GRAPH.down
          const k = clamp((fall.go[1] + up.go[1]) / Math.max(0.5, e.seconds - this.actLie * D.lie), 1, D.quick)
          this.act.rate = this.upRate = k
          this.actGo = fall.go[1]
          this.actUp = Math.max(fall.go[1], e.seconds * k - up.go[1]) / k
        }
        break
      }
      case 'flung':
        if (this.overKind === 'move' && this.over.on) break
        this.begin('flung', lib.get('knockdown'), 0, B.hit)
        break
      case 'die':
        this.begin('die', lib.get('knockdown'), 0, B.hit)
        break
      case 'evade':
        this.begin('evade', lib.get(e.role), e.seconds ?? 0, B.act)
        break
      case 'play': {
        const m = isRole(e.role) ? lib.get(e.role) : lib.extra(e.role)
        if (!m) break
        if (e.upper) {
          this.putOver('play', m, 1)
          this.over.rate = e.seconds ? m.clip.duration / e.seconds : 1
          this.change(0.14)
        } else this.begin('play', m, e.seconds ?? 0, e.role === 'match.intro' ? 0.5 : 0.16)
        break
      }
      case 'jump': {
        if (e.flip && this.air) {
          // the body turns over by itself (captain.ts, flip-arc.ts): begun again under it, the jump would only tug at the arms
          this.way.on = false
          if (this.act.on && this.actKind !== 'die') this.act.on = false
          break
        }
        // (a water bender's second jump rides up a column of water, where an export has that clip)
        const col = e.again && !e.flip && (this.bend === 'water' || this.bend === 'ice') ? lib.extra('water.column') : null
        const m = col ?? lib.get('jump')
        this.jump.set(m, this.path(m), e.again && !col ? m.clip.duration * 0.25 : 0, 1)
        this.air = true
        this.airT = e.again ? 0.1 : 0
        this.apex.t = 0
        this.land.on = false
        this.way.on = false
        if (this.act.on && this.actKind !== 'die') this.act.on = false
        this.change(B.jump)
        break
      }
      case 'land':
        this.touchDown(e.fall, !!e.roll)
        break
      case 'reset':
        this.act.on = this.over.on = this.knock.on = this.land.on = this.way.on = false
        this.overKind = 'none'
        this.air = this.guard = this.moving = false
        this.serial = -1
        this.shX.x = this.shX.v = this.shZ.x = this.shZ.v = 0
        this.inertia.clear()
        this.legs.reset()
        this.first = true
        break
    }
  }

  /** Something plays that a flinch may only shake, not replace. */
  private busy(): boolean {
    return (this.over.on && this.overKind === 'move') || (this.act.on && this.actKind !== 'hit' && this.actKind !== 'play')
  }

  private begin(kind: Graph['actKind'], m: MotionClip, seconds: number, blend: number): void {
    const { act } = this
    act.set(m, this.path(m), 0, seconds > 0 ? m.clip.duration / seconds : 1)
    this.actGo = Infinity
    this.flungT = 0
    if (seconds > 0 && m.go) {
      // the time is for getting there; how the clip comes to rest after that is its own affair
      const E = GRAPH.evade
      act.t = Math.max(0, m.go[0] - E.runUp)
      act.rate = Math.min(E.quick, (m.go[1] - act.t) / seconds)
      this.actGo = m.go[1]
    }
    this.actKind = kind
    // on the ground or tumbling: the feet are not to be held anywhere
    this.actFree = kind === 'fall' || kind === 'flung' || kind === 'die' || kind === 'lie' || kind === 'kipup' || kind === 'roll' || m.role === 'backflip'
    this.way.on = this.land.on = false
    if (this.overKind !== 'move') this.dropOver()
    this.change(blend)
  }

  private putOver(kind: 'guard' | 'play' | 'hit', m: MotionClip, legs: number): void {
    if (this.overKind === 'move') return
    this.over.set(m, this.path(m), kind === 'guard' && m.hold ? Math.max(0, m.hold[0] - GRAPH.guard.raise) : 0)
    this.overKind = kind
    this.overLegs = legs
    this.heldT = -1
    this.caught = false
  }

  /** A blow meets the guard. One that came as a whole gesture plays the rest of it: it gives, turns the blow away and
   *  comes up again. A parry has that gesture even when the guard is already down. */
  private catchBlow(parry: boolean): void {
    if (this.overKind === 'move') return
    const held = this.overKind === 'guard'
    const m = held ? this.over.m! : this.lib.get(guardRole(this.bend))
    if (m.hold && (held || (parry && !this.act.on))) {
      const near = held && !this.caught && Math.abs(this.over.t - m.hold[0]) < 0.05
      if (!held) this.putOver('play', m, 1)
      this.over.t = m.hold[0]
      this.over.rate = 1
      this.caught = held
      if (!near) this.change(0.08)
    } else if (parry) {
      this.putOver('play', this.lib.get('air.deflect'), 1)
      this.over.rate = this.over.m!.clip.duration / 0.4
      this.change(0.14)
    }
  }

  /** Where a guard of that kind is in its clip a tick later: coming up, held with a slow sway, or giving under a blow. */
  private heldAt(hold: readonly [number, number], t: number, h: number): number {
    const G = GRAPH.guard
    if (this.caught) {
      if (t + h < hold[1]) return t + h
      this.caught = false
      this.heldT = 0
      this.change(G.back)
      return hold[0]
    }
    if (this.heldT < 0) {
      if (t + h < hold[0]) return t + h
      this.heldT = 0
      return hold[0]
    }
    this.heldT += h
    return hold[0] + G.sway * Math.sin((this.heldT / G.every) * Math.PI * 2)
  }

  private dropOver(): void {
    this.over.on = false
    this.overKind = 'none'
  }

  private touchDown(fall: number, roll: boolean): void {
    if (!this.air && !roll && this.land.on) return
    this.air = false
    if (this.act.on && this.actKind === 'flung') return this.caughtItself()
    if (this.act.on && this.actKind !== 'evade') return
    if (roll) {
      this.begin('roll', this.lib.get('land.roll'), 0, GRAPH.blend.land)
      return
    }
    this.land.t = 0
    this.land.on = true
    this.landK = landingDepth(fall)
    this.landTime = landingTime(fall) * (this.moving ? GRAPH.land.quick : 1)
    // (the clip is the crouch; under it the knees give by themselves, on the run too)
    this.follow.give(FOLLOW.give.land * this.landK)
    this.change(GRAPH.blend.land)
  }

  /** Out of the air after a blow: down on a knee and a hand, as the knock-back has it at its lowest, and up from there. */
  private caughtItself(): void {
    const m = this.lib.get('knockback')
    this.begin('knockback', m, 0, GRAPH.blend.land)
    this.act.t = Math.max(0, deepest(m.clip) / FPS - GRAPH.flung.low)
  }

  // ------------------------------------------------------------------------------------------ one tick

  update(dt: number, input: MotionInput, place: MotionPlace): void {
    // a body out of view is posed a few times a second only: its time goes by whole all the same, in ticks of a usual length
    const { was, mid, own, step } = this
    const n = this.first ? 1 : Math.min(5, Math.max(1, Math.ceil(dt / LONG - 1e-3)))
    if (n === 1) this.tick(dt, input, place)
    else {
      const turn = wrap(place.yaw - was.yaw)
      mid.ground = place.ground
      own.fill(0)
      for (let i = 1; i <= n; i++) {
        const k = i / n
        mid.x = was.x + (place.x - was.x) * k
        mid.y = was.y + (place.y - was.y) * k
        mid.z = was.z + (place.z - was.z) * k
        mid.yaw = was.yaw + turn * k
        this.tick(dt / n, input, i < n ? mid : place)
        const s = Math.sin(own[3])
        const c = Math.cos(own[3])
        own[0] += step[0] * c + step[2] * s
        own[1] += step[1]
        own[2] += step[2] * c - step[0] * s
        own[3] += step[3]
      }
      step.set(own)
    }
    was.x = place.x
    was.y = place.y
    was.z = place.z
    was.yaw = place.yaw
  }

  private tick(dt: number, input: MotionInput, place: MotionPlace): void {
    const h = clamp(dt, 1e-4, LONG)
    if (this.comeRound(h, place.yaw) === 0) {
      this.play(h, input, place)
      return
    }
    // the whole body is moved in its own facing, feet and all, and then put into the figure's
    const { spot, told, behind } = this
    const cs = Math.cos(behind)
    const sn = Math.sin(behind)
    spot.x = place.x
    spot.y = place.y
    spot.z = place.z
    spot.ground = place.ground
    spot.yaw = place.yaw + behind
    told.vx = turnX(input.vx, input.vz, cs, sn)
    told.vz = turnZ(input.vx, input.vz, cs, sn)
    told.wishX = turnX(input.wishX, input.wishZ, cs, sn)
    told.wishZ = turnZ(input.wishX, input.wishZ, cs, sn)
    told.sprint = input.sprint
    told.grounded = input.grounded
    told.y = input.y
    told.vy = input.vy
    told.bend = input.bend
    told.ready = input.ready
    told.guard = input.guard
    told.crouch = input.crouch
    told.calm = input.calm
    told.lookYaw = wrap(input.lookYaw - behind)
    told.lookPitch = input.lookPitch
    told.move = input.move
    this.play(h, told, spot)
    const { pose, step } = this
    const { rest } = this.lib
    const at = BONE.pelvis * 3
    const ox = rest.offset[at] / rest.leg
    const oz = -rest.offset[at + 1] / rest.leg
    const x = pose.hips[0] + ox
    const z = pose.hips[2] + oz
    pose.hips[0] = turnX(x, z, cs, -sn) - ox
    pose.hips[2] = turnZ(x, z, cs, -sn) - oz
    turnBone(pose, BONE.pelvis, 0, 1, 0, behind)
    const sx = step[0]
    step[0] = turnX(sx, step[2], cs, -sn)
    step[2] = turnZ(sx, step[2], cs, -sn)
  }

  /** The game may face a figure another way from one frame to the next; a body has to turn there. As long as the figure
   *  turns no quicker than a body can, it is right with it. Returns how far it is behind. */
  private comeRound(h: number, yaw: number): number {
    const F = GRAPH.face
    if (this.first) this.behind = 0
    else {
      const turned = wrap(yaw - this.faced)
      const left = wrap(this.behind - turned)
      const far = Math.abs(left)
      const free = (this.over.on && this.overKind === 'move') || this.act.on
      const most = (free ? F.move : F.turn) * h
      const by = Math.min(most, Math.max(Math.abs(turned), far * (1 - Math.exp(-h / F.ease))))
      this.behind = far - by < 1e-3 ? 0 : Math.sign(left) * (far - by)
    }
    this.faced = yaw
    return this.behind
  }

  private play(h: number, input: MotionInput, place: MotionPlace): void {
    this.step.fill(0)
    this.read(h, input, place)
    this.decide(h, input)
    this.gaitClock(h, input)
    this.clocks(h)

    // ---- the clips of this tick, and what is left of the last ones flowing into them
    const spare = this.last2
    this.last2 = this.last
    this.last = this.now
    this.now = spare
    this.compose(this.now, 0, h)
    if (this.first) {
      copyPose(this.last, this.now)
      copyPose(this.last2, this.now)
      this.inertia.clear()
    } else if (this.cut > 0) {
      this.compose(this.d, h, h)
      this.compose(this.e, h + this.lastDt, h)
      if (!this.moving && !this.air && !this.act.on) {
        // to stand: what was on its way up does not fly on past it
        const rise = GRAPH.stop.rise * this.lastDt
        const own = this.d.hips[1] - this.e.hips[1]
        const past = this.last.hips[1] - this.d.hips[1]
        if (past > -0.02 && this.last.hips[1] - this.last2.hips[1] - own > rise) this.last2.hips[1] = this.last.hips[1] - own - rise
      }
      this.inertia.start(this.last, this.last2, this.d, this.e, this.lastDt, this.cut, this.cutMask)
    }
    this.cut = 0
    this.cutMask = undefined
    this.inertia.apply(this.now, h)
    this.first = false
    this.lastDt = h

    // ---- the finishing touches
    const p = copyPose(this.pose, this.now)
    this.finish(p, h, input, place)
    this.footing(h, input)
    this.legs.update(p, h, place, this.want)
    if (this.calm && !this.air && !this.act.on && !this.over.on && !input.guard && !input.crouch)
      clearSleeves(p, this.lib.rest, this.goW)
    this.lead()
  }

  /** Which clip leads the upper body, for the effects that go off on its marks. */
  private lead(): void {
    const { shown } = this
    const one =
      this.over.on && this.overKind === 'move' ? this.over
      : this.act.on ? this.act
      : this.over.on ? this.over
      : this.air ? (this.airT > 8 || this.jump.t >= this.jump.m!.clip.duration ? this.apex : this.jump)
      : this.land.on && !this.moving ? this.land
      : this.way.on ? this.way
      : null
    if (one) {
      shown.clip = one.m
      shown.t = clipTime(one.m!.clip, one.t)
      return
    }
    let g = -1
    if (this.moving && this.still < 0.5) for (let i = 0; i < GAITS; i++) if (g < 0 || this.w[i] > this.w[g]) g = i
    if (g >= 0) {
      shown.clip = this.gaits[g].m
      shown.t = phaseTime(this.gaits[g].path, this.phase, this.duty)
    } else {
      shown.clip = this.stance
      shown.t = clipTime(this.stance.clip, this.restT)
    }
  }

  /** What the figure does by the game's numbers. */
  private read(h: number, input: MotionInput, place: MotionPlace): void {
    this.speed = Math.hypot(input.vx, input.vz)
    this.spin = this.first ? 0 : wrap(place.yaw - this.yaw) / h
    this.yaw = place.yaw
    if (input.bend !== this.bend || !!input.calm !== this.calm) {
      this.calm = !!input.calm
      this.setStance(input.bend)
      if (this.guard && this.overKind === 'guard') this.putOver('guard', this.lib.get(guardRole(input.bend)), 1)
      this.change(GRAPH.blend.idle)
    }
    const C = GRAPH.carried
    if (this.first) {
      this.sx.x = this.slowX.x = this.feltX.x = input.vx
      this.sz.x = this.slowZ.x = this.feltZ.x = input.vz
      this.carried.x = ramp(this.speed, C.from, C.to)
    }
    springTo(this.carried, ramp(this.speed, C.from, C.to), C.ease, h)
  }

  /** Which clips play from now on. */
  private decide(h: number, input: MotionInput): void {
    const B = GRAPH.blend
    const G = GRAPH.gait
    const wish = Math.hypot(input.wishX, input.wishZ)
    const m = input.move

    // ---- a move on the game's clock
    if (m) {
      const fresh = m.serial !== this.serial || this.overKind !== 'move'
      if (fresh || m.clip !== this.clipName) {
        const clip = isRole(m.clip) ? this.lib.get(m.clip) : (this.lib.named(m.clip) ?? this.lib.get(idleRole(input.bend)))
        const was = this.overKind === 'move'
        // riding a slab into a bend and out of it is no cut
        const rides = was && !fresh && !!clip.role?.startsWith('stone.ride.') && !!this.over.m?.role?.startsWith('stone.ride.')
        this.serial = m.serial
        this.clipName = m.clip
        this.over.set(clip, this.path(clip), m.t, 1)
        this.overKind = 'move'
        if (this.act.on && this.actKind !== 'die') this.act.on = false
        this.way.on = false
        this.change(rides ? B.lean : was ? B.cut : B.move, was ? undefined : CAST_MASK)
        this.over.gone = 0
      } else {
        const d = m.t - this.over.t
        if (d < -1e-6 || d > 0.2) {
          // the game jumped inside the clip
          this.change(B.cut)
          this.over.rate = 1
          this.over.gone = 0
        } else {
          this.over.rate = d / h
          this.over.gone = d
        }
        this.over.t = m.t
      }
      this.overLegs = clamp01(m.legs)
    } else if (this.overKind === 'move') {
      this.dropOver()
      this.serial = -1
      this.change(B.out)
      if (!this.air) this.follow.give(FOLLOW.give.end)
      // the legs take up the stride where the move leaves the feet
      if (this.speed > G.still && this.share < 0.5) this.meetStride(input)
    }

    // ---- a guard held up
    if (input.guard !== this.guard) {
      this.guard = input.guard
      if (this.guard && !this.over.on) {
        this.putOver('guard', this.lib.get(guardRole(input.bend)), 1)
        this.change(B.guard)
      } else if (!this.guard && this.overKind === 'guard') {
        this.dropOver()
        this.change(B.guard * 1.3)
      }
    } else if (this.guard && !this.over.on && !this.act.on) {
      this.putOver('guard', this.lib.get(guardRole(input.bend)), 1)
      this.change(B.guard)
    }

    // ---- off the ground
    const held = !!m && m.lift > 0.02
    this.offT = input.grounded || held ? 0 : this.offT + h
    if (!this.air && this.offT > GRAPH.air.late && !this.act.on) {
      this.air = true
      this.airT = 9
      this.apex.t = 0
      this.way.on = false
      this.change(B.fall)
    }
    if (this.air) {
      this.airT += h
      // the game forgot to say it has landed
      if (input.grounded && this.airT > 0.12 && this.lastVy < 1) this.touchDown(Math.max(0, -this.lastVy), false)
    }
    this.lastVy = input.vy
    this.height = input.y
    this.rising = input.vy

    // ---- standing or going
    const least = this.speed > this.wasSpeed + h * 0.6 ? G.still : G.creep[this.calm ? 1 : 0]
    const steadyWalk = this.speed <= 0.6 && Math.abs(this.speed - this.wasSpeed) < 0.001
    const go = this.speed > least && (this.speed > 0.6 || wish > 0.1 || steadyWalk)
    if (this.moving) {
      // (a body on its way round passes through standing still)
      const round = this.way.on && this.wayKind === 'pivot' && wish > 0.5
      const braking = !steadyWalk && wish < 0.15 && this.speed < this.topSpeed * 0.96 && this.speed < this.wasSpeed + 0.01
      if ((this.speed < least && !round) || braking) {
        this.moving = false
        if (!this.air && !this.act.on) this.follow.give(FOLLOW.give.stop)
        const fast = this.topSpeed > 3 && this.goT > GRAPH.stop.after && Math.abs(Math.atan2(input.vx, input.vz)) < 0.9
        if (braking && fast && !this.air && !this.calm && this.good('stop')) this.setOff('stop')
        else this.change(this.speed < 1 ? B.idle : B.stop)
        this.topSpeed = 0
      }
    } else if (go && (steadyWalk || wish >= 0.15 || this.speed > this.wasSpeed + 0.01)) {
      this.moving = true
      if (!this.air && !this.act.on) this.follow.give(FOLLOW.give.go)
      this.topSpeed = 0
      this.sx.x = input.vx
      this.sz.x = input.vz
      this.sx.v = this.sz.v = 0
      this.meetStride(input)
      if (!this.air && !this.act.on && !this.calm && wish > 0.3 && this.speed < 2.5 && Math.abs(Math.atan2(input.wishX, input.wishZ)) < 0.7 && this.good('start')) this.setOff('start')
      else {
        this.way.on = false
        this.change(B.go)
      }
    }
    this.topSpeed = this.moving ? Math.max(this.topSpeed - h * 2, this.speed) : 0
    this.goT = this.moving ? this.goT + h : 0

    // ---- start, stop, pivot: a clip in the gaits' place, given up as soon as it no longer fits
    if (this.moving && !this.way.on && !this.air && !this.act.on && this.speed > 1.5 && wish > 0.5 && Math.abs(this.spin) > 3) {
      // (a quarter turn at a run keeps its speed: the stride just leans into it. Only a figure that comes to a halt on
      // the way round has a foot to turn on)
      const off = Math.abs(wrap(Math.atan2(input.wishX, input.wishZ) - Math.atan2(input.vx, input.vz)))
      const role: RoleId = off > 2.2 ? 'pivot.180' : 'pivot.90'
      if (off > (this.speed > 3 ? 2.2 : 1.2) && this.good(role)) {
        this.wayTurn = role === 'pivot.180' ? Math.PI : Math.PI / 2
        this.setOff('pivot', role)
        this.follow.give(FOLLOW.give.plant)
      }
    }
    if (this.way.on) this.wayOn(h, input, wish)

    // ---- acts run out
    if (this.act.on) this.actOn(input, wish)
    if (this.over.on && this.overKind !== 'move' && this.overKind !== 'guard' && this.over.t >= this.over.m!.clip.duration - (this.overKind === 'hit' ? 0.08 : 0.02)) {
      this.dropOver()
      this.change(B.actOut)
    }
    if (this.knock.on && this.knock.t >= this.knock.m!.clip.duration) this.knock.on = false
    this.wasSpeed = this.speed
    this.name0(m ? m.clip : '')
  }

  private name0(clip: string): void {
    if (this.overKind === 'move') this.state = this.name('move:', clip)
    else if (this.act.on) this.state = this.actKind === 'evade' || this.actKind === 'play' ? this.name(`${this.actKind}:`, this.act.m!.role ?? this.act.m!.clip.name) : this.actKind
    else if (this.air) this.state = 'air'
    else if (this.overKind === 'guard') this.state = this.moving ? 'guard:loco' : 'guard'
    else if (this.way.on) this.state = this.wayKind
    else if (this.land.on && !this.moving) this.state = 'land'
    else this.state = this.moving ? 'loco' : 'idle'
  }

  /** Worth playing: an exported clip, or a stand-in that really goes somewhere. */
  private good(role: RoleId): boolean {
    return this.lib.real(role) || travels(this.lib.get(role).clip)
  }

  // ---- start, stop, pivot ----------------------------------------------------------------------

  private readonly flips = new Map<MotionClip, MotionClip>()
  private flipped(m: MotionClip): MotionClip {
    let f = this.flips.get(m)
    if (!f) this.flips.set(m, (f = { ...m, clip: mirrorClip(m.clip, `${m.clip.name}~flip`) }))
    return f
  }

  private setOff(kind: 'start' | 'stop' | 'pivot', role: RoleId = kind === 'start' ? 'start' : 'stop'): void {
    const m = this.lib.get(role)
    this.wayKind = kind
    this.wayFar = 0
    let use = m
    let at = 0
    if (kind === 'pivot') {
      if (this.spin < 0) use = this.flipped(m)
    } else {
      // whichever side fits the feet as they are now; a stop is taken up where it has as far to go as the figure
      const left = kind === 'stop' ? (this.speed * this.speed) / (2 * GRAPH.stop.brake) : 0
      let best = Infinity
      for (const one of [m, this.flipped(m)]) {
        const c = one.clip
        const p = this.path(one, true)
        const from = Math.max(0, this.along(c, c.duration) - left)
        const last = kind === 'stop' ? deepest(c) : 0
        for (let f = 0; f <= last; f++) {
          const off = kind === 'stop' && travels(c) ? this.along(c, f / FPS) - from : 0
          const cost = this.fit(p, f / FPS) + off * off * 0.5
          if (cost >= best) continue
          best = cost
          use = one
          at = f / FPS
        }
      }
    }
    this.way.set(use, this.path(use, true), at)
    this.change(kind === 'stop' ? GRAPH.blend.stop : kind === 'start' ? GRAPH.blend.start : 0.14)
  }

  /** How far the feet are from where a clip has them at `t` (m2). */
  private fit(p: FootPath, t: number): number {
    sampleFeet(this.feetB, p, t)
    const b = this.legs.balls
    let d = 0
    for (let i = 0; i < 2; i++) for (let k = 0; k < 3; k++) d += (this.feetB[i * 6 + 3 + k] - b[i * 3 + k]) ** 2
    return d
  }

  private wayOn(h: number, input: MotionInput, wish: number): void {
    const { way } = this
    const c = way.m!.clip
    const far = travels(c)
    this.wayFar += this.wayKind === 'pivot' ? Math.abs(this.spin) * h : this.speed * h
    let t = way.t + h
    if (this.wayKind === 'pivot') {
      const all = Math.abs(c.root[(c.frames - 1) * 4 + 3]) || this.wayTurn
      t = this.timeAt(c, 3, Math.min(all, this.wayFar), way.t, h)
    } else if (far && this.wayKind === 'start') t = this.timeAt(c, 2, this.wayFar, way.t, h, GRAPH.start.most)
    else if (far) {
      // what is left to the standstill, judged by how hard the figure brakes
      const brake = Math.max(12, (this.wasSpeed - this.speed) / h)
      const left = (this.speed * this.speed) / (2 * brake)
      const total = this.along(c, c.duration)
      t = this.timeAt(c, 2, Math.max(0, total - left), way.t, h, GRAPH.stop.most)
    }
    // braking on into the stance: held at its deepest while the figure still slides, then straight on down or up
    let soon = false
    if (this.wayKind === 'stop') {
      const at = this.sunkAt(way.m!)
      if (this.speed > 0.6) t = Math.min(t, Math.max(at, way.t))
      else soon = t >= at - 1e-4
    }
    way.gone = t - way.t
    way.rate = way.gone / h
    way.t = t
    const over = soon || t >= c.duration - 1e-3
    const quit =
      this.wayKind === 'start' ? (!input.sprint && this.goT >= GRAPH.start.pushTime) || !this.moving || wish < 0.15 || this.speed > GRAPH.start.until || Math.abs(Math.atan2(input.vx, input.vz)) > 1
      : this.wayKind === 'stop' ? this.moving || wish > 0.3
      : !this.moving || wish < 0.15 || Math.abs(this.spin) < 0.5 || (this.speed > 2.6 && input.vx * input.wishX + input.vz * input.wishZ > 0.7 * this.speed * wish)
    if (over || quit) {
      way.on = false
      if (this.moving) this.meetStride(input)
      this.change(this.moving ? 0.16 : soon ? GRAPH.leave.ease : GRAPH.blend.idle)
    }
  }

  /** Metres along the ground a clip has gone by `t` (its own way forward). */
  private along(c: PoseClip, t: number): number {
    sampleRoot(X, c, t)
    return Math.hypot(X[0], X[2])
  }

  /** The second of a clip at which its travel (2 = metres, 3 = yaw) has come to `x`: from `t` on, at 0.5 to `most` times its pace. */
  private timeAt(c: PoseClip, what: 2 | 3, x: number, t: number, h: number, most = 2.5): number {
    let lo = t
    let hi = c.duration
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2
      sampleRoot(X, c, mid)
      const v = what === 3 ? Math.abs(X[3]) : Math.hypot(X[0], X[2])
      if (v < x) lo = mid
      else hi = mid
    }
    return Math.min(c.duration, clamp((lo + hi) / 2, t + h * 0.5, t + h * most))
  }

  // ---- acts ------------------------------------------------------------------------------------

  private actOn(input: MotionInput, wish: number): void {
    const { act } = this
    const end = act.m!.clip.duration
    const B = GRAPH.blend
    if (this.actKind === 'lie' || this.actKind === 'fall') {
      this.actUp -= this.lastDt
      if (this.actKind === 'lie') this.actLie -= this.lastDt
      else if (act.t >= end) this.actKind = 'lie'
      if (this.actUp <= 0 || (this.actUp === Infinity && this.actKind === 'lie' && this.actLie <= 0)) {
        const up = this.lib.get('kipup')
        this.begin('kipup', up, 0, 0.12)
        if (this.upRate !== 1 && up.go) {
          act.rate = this.upRate
          this.actGo = up.go[1]
        }
      }
      return
    }
    if (this.actKind === 'die') return
    if (this.actKind === 'flung') {
      const F = GRAPH.flung
      const m = act.m!
      const hang = (m.go ? m.go[1] : m.strike > 0.1 ? m.strike : end * 0.4) * F.hang
      act.rate = clamp((hang - act.t) / F.ease, F.drift, 1)
      this.flungT += this.lastDt
      // (it was told of the ground some other way, or never left it)
      if (input.grounded && this.flungT > 0.12) this.caughtItself()
      return
    }
    // the last bit of a clip only settles: give it up sooner when the figure is on its way, or stands another way itself
    const L = GRAPH.leave
    const going = wish > 0.3 || this.speed > 1
    // (somebody who runs on out of a dodge has no use for its way back into the stance)
    if (going && this.actKind === 'evade' && act.t >= this.actGo) {
      act.on = false
      this.follow.give(FOLLOW.give.evade)
      if (this.speed > GRAPH.gait.still) this.meetStride(input)
      this.change(B.actOut * 0.8)
      return
    }
    const at = this.leaveAt(act.m!, this.actKind === 'hit' ? L.hit : this.actKind === 'knockback' ? L.knockback : this.actKind === 'roll' ? L.roll : L.other)
    if (act.t >= (going ? Math.min(at, end - 0.24 * Math.min(1, end)) : at)) {
      const soon = act.t < end - L.same - 0.02
      act.on = false
      if (this.actKind === 'evade' || this.actKind === 'roll') this.follow.give(FOLLOW.give.evade)
      if (this.speed > GRAPH.gait.still) this.meetStride(input)
      this.change(this.moving ? B.actOut * 0.8 : soon ? L.ease : B.actOut)
    }
  }

  private readonly leaves = new Map<MotionClip, number>()
  /** The second of a clip from which the body's own stance may take over: near its end, or, when it ends in quite another
   *  stance, once it has come `back` that share of the way there from its furthest. */
  private leaveAt(m: MotionClip, back: number): number {
    let at = this.leaves.get(m)
    if (at !== undefined) return at
    const c = m.clip
    at = c.duration - GRAPH.leave.same * Math.min(1, c.duration)
    samplePose(this.a, this.stance.clip, 0)
    samplePose(this.b, c, c.duration)
    if (unlike(this.a, this.b) > 0.14) {
      const d = new Float32Array(c.frames)
      let f = 0
      for (let i = 0; i < c.frames; i++) {
        d[i] = unlike(framePose(this.a, c, i), this.b)
        if (d[i] > d[f]) f = i
      }
      const most = d[f]
      while (f < c.frames - 1 && d[f] > most * (1 - back)) f++
      at = Math.min(at, f / FPS)
    }
    this.leaves.set(m, at)
    return at
  }

  /** The second of a stop from which the stance takes over: past its deepest, when its hips are about to come up to the
   *  stance's own height. (Later they would rise past it, only to sink again.) */
  private sunkAt(m: MotionClip): number {
    let at = this.leaves.get(m)
    if (at !== undefined) return at
    const c = m.clip
    at = c.duration - GRAPH.leave.same * Math.min(1, c.duration)
    samplePose(this.a, this.stance.clip, 0)
    samplePose(this.b, c, c.duration)
    if (unlike(this.a, this.b) > 0.14) {
      let f = deepest(c)
      const up = (i: number): number => c.hips[i * 3 + 1]
      while (f < c.frames - 1 && up(f) + (up(f + 1) - up(f)) * FPS * GRAPH.stop.ahead < this.a.hips[1]) f++
      at = Math.min(at, f / FPS)
    }
    this.leaves.set(m, at)
    return at
  }

  // ---- the gaits -------------------------------------------------------------------------------

  /** Pick the stride's phase so that the feet begin near where they are now. */
  private meetStride(input: MotionInput): void {
    const wish = Math.hypot(input.wishX, input.wishZ)
    const v = Math.max(this.speed, wish > 0.3 ? 3.5 : 0)
    const far = this.speed > 0.5
    const x = far ? input.vx / this.speed : wish > 0 ? input.wishX / wish : 0
    const z = far ? input.vz / this.speed : wish > 0 ? input.wishZ / wish : 1
    const hc = Math.cos(this.hip.x)
    const hs = Math.sin(this.hip.x)
    this.weigh((x * hc - z * hs) * v, (x * hs + z * hc) * v, input.sprint ? 1 : 0, false)
    const { legs, feetA, feetB, w } = this
    let best = Infinity
    let at = 0
    for (let n = 0; n < 24; n++) {
      const u = n / 24
      feetA.fill(0)
      for (let i = 0; i < GAITS; i++) {
        if (w[i] < 0.02) continue
        const g = this.gaits[i]
        sampleFeet(feetB, g.path, phaseTime(g.path, u, this.duty))
        for (let k = 0; k < FEET_SIZE; k++) feetA[k] += feetB[k] * w[i]
      }
      let cost = 0
      for (let i = 0; i < 2; i++) {
        const fx = feetA[i * 6 + 3]
        const fz = feetA[i * 6 + 5]
        const dx = fx * hc + fz * hs - legs.balls[i * 3]
        const dy = feetA[i * 6 + 4] - legs.balls[i * 3 + 1]
        const dz = fz * hc - fx * hs - legs.balls[i * 3 + 2]
        const down = feetA[12 + i]
        cost += (dx * dx + dz * dz) * (0.35 + 0.65 * down) + dy * dy * 0.6
      }
      // pushing off needs a foot on the ground
      if (!this.air) cost += 0.12 * (1 - Math.min(1, feetA[12] + feetA[13]))
      if (cost < best) {
        best = cost
        at = u
      }
    }
    this.phase = at
  }

  /** The gaits' weights for a speed in the figure's space. */
  private weigh(vx: number, vz: number, sprint: number, rest = true): void {
    const { w, gaits } = this
    const v = Math.sqrt(vx * vx + vz * vz)
    w.fill(0)
    this.still = rest ? 1 - ramp(v, 0.025, 0.22) : 0
    const a = ((Math.atan2(vx, vz) / (Math.PI / 2)) % 4 + 4) % 4
    const i0 = Math.floor(a) % 4
    const i1 = (i0 + 1) % 4
    const s = Math.sin((a - Math.floor(a)) * (Math.PI / 2))
    const k1 = s * s
    const k0 = 1 - k1
    // how far between walk and jog: where stride times pace comes out at this speed
    const sw = gaits[i0].step * k0 + gaits[i1].step * k1
    const sj = gaits[4 + i0].step * k0 + gaits[4 + i1].step * k1
    const pw = gaits[i0].pace * k0 + gaits[i1].pace * k1
    const pj = gaits[4 + i0].pace * k0 + gaits[4 + i1].pace * k1
    const A = (sj - sw) * (pj - pw)
    const Bq = sw * (pj - pw) + pw * (sj - sw)
    const Cq = sw * pw - v
    let u = Math.abs(A) > 1e-3 ? (-Bq + Math.sqrt(Math.max(0, Bq * Bq - 4 * A * Cq))) / (2 * A) : Math.abs(Bq) > 1e-6 ? -Cq / Bq : 1
    u = Number.isFinite(u) ? clamp01(u) : 1
    const f = sprint * clamp01((vz / (v || 1) - 0.45) * 2.5)
    w[i0] += (1 - u) * k0 * (1 - f)
    w[i1] += (1 - u) * k1 * (1 - f)
    w[4 + i0] += u * k0 * (1 - f)
    w[4 + i1] += u * k1 * (1 - f)
    w[SPRINT] = f
  }

  private gaitClock(h: number, input: MotionInput): void {
    const G = GRAPH.gait
    springTo(this.sx, input.vx, G.ease, h)
    springTo(this.sz, input.vz, G.ease, h)
    // Same effort across rigs. A short source stride used to put some
    // fighters into a full sprint at the city's ordinary jogging speed.
    const fast = ramp(this.speed, 3.9, 5.15)
    springTo(this.sprintW, fast, 0.22, h)
    const v = this.speed
    this.turnHips(h, v)
    // (the gaits hang on the hips: the way they go is told from there)
    const hc = Math.cos(this.hip.x)
    const hs = Math.sin(this.hip.x)
    this.weigh(this.sx.x * hc - this.sz.x * hs, this.sx.x * hs + this.sz.x * hc, clamp01(this.sprintW.x))
    // the stride all of them make together, and how often
    const { w, gaits } = this
    this.duty = Math.max(G.duty[2], G.duty[0] - G.duty[1] * v)
    let x = 0
    let z = 0
    let pace = 0
    let fx = 0
    let fz = 0
    let air = 0
    let less = 0
    for (let i = 0; i < GAITS; i++) {
      if (w[i] <= 0) continue
      const g = gaits[i]
      const k = w[i] * g.step
      x += k * g.dx
      z += k * g.dz
      pace += w[i] * g.pace
      // what its standing feet cover in one stride at the pace they play at
      const s = standPace(g.path, this.duty)
      fx += k * s * g.dx
      fz += k * s * g.dz
      const own = 1 - g.path.stands[0] - g.path.stands[1]
      if (own > 0) {
        air += w[i] * own * g.path.seconds
        less += w[i] * Math.max(0, 1 - Math.max(own < 1 ? 1 - own : 0, this.duty * 2))
      }
    }
    const stride = Math.sqrt(x * x + z * z)
    const foot = Math.sqrt(fx * fx + fz * fz)
    if (stride < 0.05 || foot < 0.05 || pace <= 0) {
      this.pace = 0
      return
    }
    // turning over as often as the real speed and a person's legs ask for; the feet's reach makes up the rest
    const slow = Math.max(G.slow * pace * ramp(v, 0, 0.8), 0.85 * Math.sqrt(Math.min(v, 1)))
    // A slightly quicker cadence keeps the city stride shorter at the same ground speed.
    const often = (G.often[0] * (this.calm ? 1.1 : 1) * v) / (v + G.often[1])
      + G.sprintPace * w[SPRINT] * ramp(v, 7.25, 5)
    this.pace = v < 0.02 ? 0 : clamp(v / stride + (often - v / stride) * G.often[2], slow, G.fast * pace)
    // Advance the shared arm and leg cycle before computing inverse reach so stance still tracks ground speed.
    this.pace += Math.min(this.pace * G.runBoost * ramp(v, 2.2, 3.9), Math.max(0, G.runLimit - this.pace))
    // (what is mixed in of the stance makes no way: a creeping figure takes the more steps for it, or its feet fall behind)
    const goes = Math.max(0.35, 1 - this.still)
    this.pace /= goes
    this.phase += this.pace * h
    this.phase -= Math.floor(this.phase)
    this.bounce = air > 0.01 && this.pace > 0 ? clamp((G.bounce[0] * less) / (this.pace * air), G.bounce[1], 1) : 1
    const per = this.pace > 1e-3 ? 1 / (this.pace * foot * goes) : 0
    let tx = input.vx * per
    let tz = input.vz * per
    const l = Math.sqrt(tx * tx + tz * tz)
    if (l > G.stretch) {
      tx *= G.stretch / l
      tz *= G.stretch / l
    }
    springTo(this.tx, tx, G.reach, h)
    springTo(this.tz, tz, G.reach, h)
    this.want.ux = (x * hc + z * hs) / stride
    this.want.uz = (z * hc - x * hs) / stride
  }

  /** Nobody runs sideways with square hips: they turn into the run, or their back does, and the waist makes up for it. */
  private turnHips(h: number, v: number): void {
    const H = GRAPH.hips
    const way = Math.atan2(this.sx.x, this.sz.x)
    const off = Math.abs(way)
    if (this.hipBack ? off < H.swap[0] : off > H.swap[1]) this.hipBack = !this.hipBack
    const side = way < 0 ? -1 : 1
    let to = this.hipBack ? -side * H.back * Math.sin(Math.min(Math.PI - off, Math.PI / 2)) : side * H.side * Math.sin(Math.min(off, Math.PI / 2))
    to *= this.moving ? ramp(v, 0.2, 2.5) : 0
    if (this.moving && !this.over.on) to += 0.08 * Math.tanh(this.spin / 5) * ramp(v, 0, 1)
    const z = this.sz.x / (Math.sqrt(this.sx.x * this.sx.x + this.sz.x * this.sz.x) || 1)
    this.ahead = z > 0 ? z * z : 0
    if (this.over.on && this.moving) {
      // counted from where the hips are now: a chest that swings right round must not send them the other way about
      const twist = wrap(this.chest - this.hip.x) + this.hip.x - to
      if (Math.abs(twist) > H.twist) to = clamp(to + Math.sign(twist) * (Math.abs(twist) - H.twist), -H.most, H.most)
    }
    // (a strike is short: hips that come after it too late leave the chest off its line)
    springTo(this.hip, to, this.over.on ? H.ease * 0.6 : H.ease, h)
  }

  /** Everything the graph times itself moves on. */
  private clocks(h: number): void {
    this.restT += h
    if (this.act.on) {
      const { act } = this
      const t0 = act.t
      if (act.t >= this.actGo) act.rate += (1 - act.rate) * (1 - Math.exp(-h / GRAPH.evade.calm))
      act.t = this.actKind === 'lie' ? act.m!.clip.duration : Math.min(act.m!.clip.duration, act.t + act.rate * h)
      act.gone = act.t - t0
      if (act.gone > 0) rootStep(this.step, act.m!.clip, t0, act.t)
      sampleRoot(X, act.m!.clip, act.t)
      // (a body the game throws into the air has its height from there)
      this.lift = this.actKind === 'flung' ? 0 : X[1]
    } else this.lift = 0
    for (const p of this.timed)
      if (p.on) {
        p.t += p.rate * h
        p.gone = p.rate * h
      }
    if (this.over.on && this.overKind !== 'move') {
      const { over } = this
      const hold = this.overKind === 'guard' ? over.m!.hold : null
      const t0 = over.t
      over.t = hold ? this.heldAt(hold, t0, h) : t0 + over.rate * h
      over.gone = hold ? Math.max(0, over.t - t0) : over.t - t0
      // (coming up again after a blow it was never anywhere between)
      if (hold) over.rate = over.t < t0 - 0.05 ? 0 : (over.t - t0) / h
    }
    if (this.land.on) {
      this.land.rate = this.land.m!.clip.duration / this.landTime
      if (this.land.t >= this.land.m!.clip.duration) this.land.on = false
    }
  }

  // ------------------------------------------------------------------------------------------ the clips, layered

  /** The pose the clips make together, `back` seconds ago (their weights as they are now). */
  private compose(o: Pose, back: number, h: number): void {
    const { leg } = this.lib.rest
    if (this.act.on) {
      const { act } = this
      const t = this.actKind === 'lie' ? act.t : act.t - act.rate * back
      samplePose(o, act.m!.clip, t)
      sampleFeet(this.feetA, act.path!, t)
      o.hips[1] += this.feetA[14] / leg
    } else if (this.air) this.airPose(o, back)
    else if (this.way.on) {
      const t = this.way.t - this.way.rate * back
      samplePose(o, this.way.m!.clip, t)
      carryStride(o, this.lib.rest, this.speed, this.wayKind === 'start' ? 1 : 0)
      sampleFeet(this.feetA, this.way.path!, t)
      o.hips[1] += this.feetA[14] / leg
    } else {
      this.standPose(o, back)
      if (this.land.on) this.landPose(o, back)
    }
    if (this.over.on) {
      const { over } = this
      const t = over.t - over.rate * back
      const s = this.a
      samplePose(s, over.m!.clip, t)
      sampleFeet(this.feetA, over.path!, t)
      s.hips[1] += this.feetA[14] / leg
      // Load the back leg, drive onto the lead foot and sit into the catch.
      // Do this before layering so running legs and airborne moves stay free.
      const strike = over.m!.strike
      if (this.overKind === 'move' && !this.air && strike > 0 && !over.m!.hold && over.m!.hit) {
        const load = ramp(t, 0, strike * 0.6)
        const drive = ramp(t, strike * 0.6, strike)
        const settle = 1 - ramp(t, strike + 0.04, strike + 0.24)
        s.hips[2] += (0.032 * drive - 0.012 * load) * settle / leg
        s.hips[1] -= (0.024 * (load - drive) + 0.018 * ramp(t, strike, strike + 0.06)) * settle / leg
      }
      if (back === 0) {
        facing(s, BONE.spine3, this.lib.rest.turn, X, 0)
        this.chest = Math.atan2(X[0], X[2])
      }
      const g = this.legsShare()
      if (g < 0.001) copyPose(o, s)
      else {
        layerPose(this.b, o, s, 1)
        if (g > 0.999) copyPose(o, this.b)
        else mixPose(o, s, this.b, g)
      }
    }
    if (this.knock.on) {
      const { knock } = this
      const c = knock.m!.clip
      const t = knock.t - knock.rate * back
      samplePose(this.a, c, t)
      samplePose(this.b, c, 0)
      diffPose(this.c, this.a, this.b)
      const out = 1 - smooth((t / (c.duration || 1) - 0.55) / 0.45)
      addPose(o, this.c, this.knockK * out, MASK.upper)
    }
    void h
  }

  /** How much of the legs run on under what plays over them. */
  private legsShare(): number {
    if (!this.over.on) return 1
    if (this.air || this.act.on) return this.overKind === 'move' ? this.overLegs : 1
    return this.overLegs * smooth(clamp01(this.carried.x))
  }

  /** Standing, walking, running. */
  private standPose(o: Pose, back: number): void {
    const { leg } = this.lib.rest
    const { w, gaits } = this
    const rest = this.moving ? this.still : 1
    const t = this.restT - back
    let sum = 0
    if (rest < 0.999) {
      const u = this.phase - this.pace * back
      const speed = Math.sqrt(this.sx.x * this.sx.x + this.sz.x * this.sz.x)
      // (a fighter's belt travels a little less than the base hero's; before the legs are solved, so standing feet stay put)
      const sway = this.calm ? 1 : 1 - 0.14 * ramp(speed, 0.85, 1.5)
      const rise = this.calm ? 1 : 1 - 0.45 * ramp(speed, 0.85, 1.5) + 0.25 * ramp(speed, 3, 5)
      for (let i = 0; i < GAITS; i++) {
        if (w[i] < 0.004) continue
        const g = gaits[i]
        const at = phaseTime(g.path, u, this.duty)
        const s = sum > 0 ? this.b : o
        samplePose(s, g.m.clip, at)
        sampleFeet(this.feetA, g.path, at)
        s.hips[1] += this.feetA[14] / leg
        // a leap cut short does not go as high
        s.hips[1] = g.low + (s.hips[1] - g.low) * this.bounce * rise
        s.hips[0] *= sway
        sum += w[i]
        if (s !== o) mixPose(o, o, s, w[i] / sum)
      }
      carryStride(o, this.lib.rest, speed, this.ahead, this.calm, w[SPRINT])
      this.swivel(o, this.hip.x - this.hip.v * back)
      // the arms and chest keep some of the fighting stance: a guard kept up sideways and backward
      const A = GRAPH.gait.arms
      const k = (A[0] + (A[1] - A[0]) * (1 - this.ahead)) * this.readyK * (1 - clamp01(this.sprintW.x)) * (1 - rest)
      if (k > 0.01 || rest > 0.001) {
        this.restPose(this.b, t)
        if (k > 0.01) layerPose(o, o, this.b, k)
        if (rest > 0.001) mixPose(o, o, this.b, rest)
      }
    } else this.restPose(o, t)
  }

  /** The hips and the legs on them turned to the left by `a`, the chest left as it was. */
  private swivel(o: Pose, a: number): void {
    if (Math.abs(a) < 1e-3) return
    turnBone(o, BONE.pelvis, 0, 1, 0, a)
    for (const b of SPINE) turnBone(o, b, 0, 1, 0, -a / 3)
    const c = Math.cos(a)
    const s = Math.sin(a)
    const x = o.hips[0]
    const z = o.hips[2]
    o.hips[0] = x * c + z * s
    o.hips[2] = z * c - x * s
  }

  private readyK = 1
  private restPose(o: Pose, t: number): void {
    samplePose(o, this.stance.clip, t)
    sampleFeet(this.feetA, this.stancePath, t)
    o.hips[1] += this.feetA[14] / this.lib.rest.leg
    if (this.tired > 0.001 && this.tiredClip) {
      const { hold, clip } = this.tiredClip
      // (an exported one sinks down and gets up again: between them its breaths go round)
      samplePose(this.c, clip, hold ? hold[0] + (t % Math.max(0.1, hold[1] - hold[0])) : t)
      mixPose(o, o, this.c, smooth(this.tired))
    }
  }

  private airPose(o: Pose, back: number): void {
    const A = GRAPH.air
    const c = this.jump.m!.clip
    const t = Math.min(c.duration, this.jump.t - back)
    const over = this.airT > 8 ? 1 : Math.max(ramp(t, c.duration * 0.6, c.duration), ramp(-this.rising, -A.rise, -A.fall))
    const { leg } = this.lib.rest
    const low = 1 - ramp(this.height, 0.02, 0.25)
    if (over < 0.999) {
      samplePose(o, c, t)
      sampleFeet(this.feetA, this.jump.path!, t)
      o.hips[1] += (this.feetA[14] * low) / leg
    }
    if (over > 0.001) {
      const s = over < 0.999 ? this.b : o
      samplePose(s, this.apex.m!.clip, this.apex.t - back)
      sampleFeet(this.feetA, this.apex.path!, this.apex.t - back)
      s.hips[1] += (this.feetA[14] * low) / leg
      if (s !== o) mixPose(o, o, s, over)
    }
    // the legs reach for the ground before they are there
    const near = this.rising < -1 ? (1 - ramp(this.height, 0.1, A.reach)) * A.reachK : 0
    if (near > 0.01) {
      samplePose(this.b, this.land.m!.clip, 0)
      mixPose(o, o, this.b, near)
    }
  }

  private landPose(o: Pose, back: number): void {
    const { land } = this
    const c = land.m!.clip
    const t = Math.max(0, land.t - land.rate * back)
    const u = t / (c.duration || 1)
    const k = this.landK * (1 - smooth((u - 0.35) / 0.65)) * (1 - (1 - GRAPH.land.moving) * this.goW)
    if (k < 0.004) return
    samplePose(this.b, c, t)
    sampleFeet(this.feetA, land.path!, t)
    this.b.hips[1] += this.feetA[14] / this.lib.rest.leg
    mixPose(o, o, this.b, k)
  }

  // ------------------------------------------------------------------------------------------ finishing touches

  private finish(p: Pose, h: number, input: MotionInput, place: MotionPlace): void {
    const { moving } = this
    const planted = this.over.on && this.overKind === 'move' ? 1 - this.legsShare() : 0
    const wild = this.act.on && this.actKind !== 'hit' && this.actKind !== 'play'
    // a planted move is the clip and nothing else
    const touch = wild ? 0 : 1 - planted
    this.touch = near(this.touch, touch, h / 0.16)
    this.lookK = near(this.lookK, wild || this.air ? 0 : this.overKind === 'move' ? 0.7 * (1 - planted) : 1, h / 0.18)
    this.readyK = near(this.readyK, ramp(input.ready, 0.05, 0.6), h / 0.4)
    this.tired = near(this.tired, input.ready < GRAPH.tired[0] && !this.calm && this.follow.effort > GRAPH.tired[this.tired > 0 ? 2 : 1] && !moving && !this.over.on ? 1 : 0, h / 0.5)

    // ---- lean: into the push, back against the brake, into a turn: against whatever its feet push it by
    const L = GRAPH.lean
    this.airW = near(this.airW, this.air ? 1 : 0, h / L.swap)
    this.overW = near(this.overW, this.over.on ? 1 : 0, h / L.swap)
    this.goW = near(this.goW, moving ? 1 : 0, h / L.swap)
    const airW = smooth(this.airW)
    const overW = smooth(this.overW)
    // (the speed it had is remembered as the world has it: a body that only turns round is not pushed by anything)
    const d = this.first ? 0 : this.spin * h
    const cs = Math.cos(d)
    const sn = Math.sin(d)
    const { slowX, slowZ, feltX, feltZ } = this
    roundBy(slowX, slowZ, cs, sn)
    roundBy(feltX, feltZ, cs, sn)
    springTo(slowX, input.vx, L.slow, h)
    springTo(slowZ, input.vz, L.slow, h)
    springTo(feltX, input.vx, L.felt, h)
    springTo(feltZ, input.vz, L.felt, h)
    const ax = input.vx - slowX.x
    const az = input.vz - slowZ.x
    // along the run and across it (m/s2)
    const v = Math.hypot(feltX.x, feltZ.x)
    const ux = v > 0.3 ? feltX.x / v : 0
    const uz = v > 0.3 ? feltZ.x / v : 1
    const along = feltX.v * ux + feltZ.v * uz
    const across = feltX.v * uz - feltZ.v * ux
    const A = BODY.lean
    this.startW = near(this.startW, this.way.on && this.wayKind === 'start' ? 1 : 0, h / L.swap)
    let to = (1 - (1 - GRAPH.start.lean) * smooth(this.startW)) * softCap(along * (along > 0 ? A.push : A.brake), A.most)
    // (somebody who means to go round lies into the bend before it begins; how far round: + = to the left)
    const wide = v > 0.3 && Math.hypot(input.wishX, input.wishZ) > 0.3 ? wrap(Math.atan2(input.wishX, input.wishZ) - Math.atan2(ux, uz)) : 0
    const soon = Math.abs(wide) < 2 ? L.ahead * Math.sin(clamp(wide * 1.6, -Math.PI / 2, Math.PI / 2)) : 0
    const side = softCap((across * A.side + soon) * ramp(v, 0.5, 3), A.sideMost)
    // a jog sits up, a sprint lies into it (forward only), and a slope is leaned against
    to += (posture(this.speed, clamp01(this.sprintW.x)) + 0.026 * ramp(this.speed, 1.5, 3.9)) * Math.max(0, uz) * this.goW
    const e = 0.45
    const c = Math.cos(place.yaw)
    const n = Math.sin(place.yaw)
    const gx = (ux * c + uz * n) * e
    const gz = (uz * c - ux * n) * e
    const rise = this.air ? 0 : (place.ground(place.x + gx, place.z + gz) - place.ground(place.x - gx, place.z - gz)) / (2 * e)
    to += springTo(this.slope, slopeLean(rise) * ramp(v, 0.5, 3), 0.3, h)
    // A push and an incline can coincide. Limit their combined pitch, retaining the bank.
    to = softCap(to, 0.055)
    const grounded = 1 - (1 - L.air) * airW
    springTo(this.leanX, (to * ux + side * uz) * grounded, L.ease, h)
    springTo(this.leanZ, (to * uz - side * ux) * grounded, L.ease, h)
    const k = smooth(this.touch) * (1 - (1 - L.over) * overW)
    this.tilt(p, this.leanX.x * k, this.leanZ.x * k)

    // ---- the weight of the body: it gives under a blow, swings on when the feet stop, comes late into a turn
    const F = this.follow
    F.update(h, ax, az, this.air ? 0 : this.spin, this.over.on || this.act.on ? 0.8 : clamp01(Math.hypot(input.vx, input.vz) / 7))
    const f = smooth(this.touch) * (1 - 0.6 * airW)
    const C = GRAPH.crouch
    const low = springTo(this.crouch, input.crouch ? 1 : 0, C.ease, h) * smooth(this.touch)
    if (low > 0.002) {
      p.hips[1] -= (C.down * low) / this.lib.rest.leg
      this.tip(p, BONE.spine1, 0, C.chest * low, 0.5)
      this.tip(p, BONE.spine2, 0, C.chest * low, 0.5)
    }
    if (f > 0.01) {
      this.tip(p, BONE.spine1, F.chestX, F.chestZ, 0.3 * f)
      this.tip(p, BONE.spine2, F.chestX, F.chestZ, 0.35 * f)
      this.tip(p, BONE.spine3, F.chestX, F.chestZ, 0.35 * f)
      this.tip(p, BONE.neck, F.headTipX - F.chestX * 0.3, F.headTipZ - F.chestZ * 0.3, 0.45 * f)
      this.tip(p, BONE.head, F.headTipX - F.chestX * 0.3, F.headTipZ - F.chestZ * 0.3, 0.55 * f)
      // (arms hang: they stay behind the chest that tips, by as much as they swing)
      this.tip(p, BONE.armL, -F.armsX, -F.armsZ, 0.8 * f)
      this.tip(p, BONE.armR, -F.armsX, -F.armsZ, 0.8 * f)
      if (Math.abs(F.twist) > 1e-4) {
        turnBone(p, BONE.spine2, 0, 1, 0, F.twist * 0.5 * f)
        turnBone(p, BONE.spine3, 0, 1, 0, F.twist * 0.5 * f)
      }
      p.hips[1] -= (F.down * f * (1 - airW)) / this.lib.rest.leg
    }

    // ---- a guard shaken by a blow
    const S = GRAPH.shudder
    shake(this.shX, S.speed, S.damp, h)
    shake(this.shZ, S.speed, S.damp, h)
    const qx = this.shX.x
    const qz = this.shZ.x
    if (Math.abs(qx) + Math.abs(qz) > 1e-4) {
      const a = Math.hypot(qx, qz)
      for (const b of SPINE) turnBone(p, b, qz / a, 0, -qx / a, a * 0.42)
      turnBone(p, BONE.armL, qz / a, 0, -qx / a, -a * 0.8)
      turnBone(p, BONE.armR, qz / a, 0, -qx / a, -a * 0.8)
      const { leg } = this.lib.rest
      p.hips[0] += clamp(qx * 0.2, -S.back, S.back) / leg
      p.hips[2] += clamp(qz * 0.2, -S.back, S.back) / leg
    }

    // ---- breath, and the weight going from leg to leg
    const R = GRAPH.breath
    const worn = Math.max(F.effort, this.tired)
    this.breathT += h * (1 + FOLLOW.effort.quick * worn)
    this.swayT += h
    const calm = smooth(this.touch) * (1 - 0.65 * Math.max(smooth(this.goW), airW))
    if (calm > 0.01) {
      const b = breathAt(this.breathT / R.time) * calm * (1 + FOLLOW.effort.deep * worn)
      turnBone(p, BONE.spine3, 1, 0, 0, -b * R.chest)
      // the chest fills under a head that stays level
      turnBone(p, BONE.neck, 1, 0, 0, b * R.chest * 0.8)
      turnBone(p, BONE.clavL, 0, 0, 1, b * R.shoulders)
      turnBone(p, BONE.clavR, 0, 0, 1, -b * R.shoulders)
      const own = (1 - smooth(this.goW)) * (1 - airW) * (1 - overW)
      if (own > 0.01) {
        const s = weightAt(this.swayT / R.sway) * own
        p.hips[0] += (s * R.hips * calm) / this.lib.rest.leg
        turnBone(p, BONE.pelvis, 0, 0, 1, -s * R.roll * calm)
        turnBone(p, BONE.spine1, 0, 0, 1, s * R.roll * calm)
      }
    }
    this.hover(p, h)
    this.look(p, h, input)
  }

  /** What holds somebody up in the air, or what they gather, moves: they ride it and keep their balance. */
  private hover(p: Pose, h: number): void {
    const H = GRAPH.hover
    const { over } = this
    const held = over.on && this.overKind === 'move' && over.m!.clip.loop && this.overLegs < 0.5
    // (somebody who fell and did not jump counts from 9)
    const falls = this.air && !over.on && !this.act.on && this.airT - (this.airT < 9 ? 0 : 9) > H.fall
    const on = held ? (this.air ? 1 : H.ground) : falls ? 0.6 : 0
    this.hoverW = near(this.hoverW, on, h / H.ease)
    if (this.hoverW < 0.005) {
      this.hoverT = 0
      return
    }
    this.hoverT += h
    const k = smooth(this.hoverW)
    const a = Math.sin((this.hoverT / H.side) * Math.PI * 2) * k
    const b = Math.sin((this.hoverT / H.up) * Math.PI * 2) * k
    p.hips[0] += a * H.hips[0]
    p.hips[1] += b * H.hips[1]
    turnBone(p, BONE.pelvis, 0, 0, 1, -a * H.roll)
    turnBone(p, BONE.spine2, 0, 0, 1, a * H.roll * 1.4)
    turnBone(p, BONE.armL, 0, 0, 1, (b * 0.6 - a) * H.arms[0])
    turnBone(p, BONE.armR, 0, 0, 1, (-b * 0.6 - a) * H.arms[0])
    turnBone(p, BONE.foreL, 1, 0, 0, b * H.arms[1])
    turnBone(p, BONE.foreR, 1, 0, 0, -b * H.arms[1])
    if (!this.air) return
    turnBone(p, BONE.thighL, 1, 0, 0, a * H.thigh)
    turnBone(p, BONE.thighR, 1, 0, 0, -a * H.thigh)
    turnBone(p, BONE.calfL, 1, 0, 0, Math.max(0, -a) * H.knee)
    turnBone(p, BONE.calfR, 1, 0, 0, Math.max(0, a) * H.knee)
  }

  /** The arms of somebody at ease hang, standing and at a walk; everybody else's are held. */
  get loose(): number {
    if (this.over.on || this.act.on || this.air || this.way.on) return 0
    // A held elbow pushes the shoulder back as it closes. Let the forward walk swing freely.
    if (!this.calm) {
      const speed = Math.sqrt(this.sx.x * this.sx.x + this.sz.x * this.sz.x)
      return this.goW * ramp(this.ahead, 0.6, 1) * ramp(speed, 3, 1.5)
    }
    const rest = this.moving ? this.still : 1
    return (this.w[0] + this.w[1] + this.w[2] + this.w[3]) * (1 - rest) + rest
  }

  /** Tip the whole body over its feet: the hips go along, the chest goes further. */
  private tilt(p: Pose, x: number, z: number): void {
    const a = Math.sqrt(x * x + z * z)
    if (a < 1e-4) return
    turnBone(p, BONE.pelvis, z / a, 0, -x / a, a * 0.5)
    turnBone(p, BONE.spine1, z / a, 0, -x / a, a * 0.25)
    turnBone(p, BONE.spine2, z / a, 0, -x / a, a * 0.25)
    p.hips[0] += x * GRAPH.lean.hips
    p.hips[2] += z * GRAPH.lean.hips
  }

  /** Tip one bone toward the body's left (x) and forward (z). */
  private tip(p: Pose, bone: number, x: number, z: number, k: number): void {
    const a = Math.sqrt(x * x + z * z)
    if (a * k > 1e-5) turnBone(p, bone, z / a, 0, -x / a, a * k)
  }

  /** The head keeps its eyes on what the game wants looked at, whatever the clip does with the shoulders. */
  private look(p: Pose, h: number, input: MotionInput): void {
    const L = GRAPH.look
    springTo(this.lookY, input.lookYaw, L.ease, h)
    springTo(this.lookP, input.lookPitch, L.ease, h)
    const k = smooth(this.lookK) * L.keep
    if (k < 0.005) return
    const { rest } = this.lib
    // where chest and head face now
    facing(p, BONE.spine3, rest.turn, X, 0)
    const chest = Math.atan2(X[0], X[2])
    facing(p, BONE.head, rest.turn, X, 0)
    const yaw = Math.atan2(X[0], X[2])
    const pitch = Math.asin(clamp(X[1], -1, 1))
    const want = chest + clamp(wrap(this.lookY.x - chest), -L.turn, L.turn)
    let dy = wrap(want - yaw) * k
    const dp = clamp(this.lookP.x - pitch, -L.up, L.up) * k
    // a long way round takes the chest along
    const far = wrap(this.lookY.x - chest)
    const more = Math.sign(far) * clamp(Math.abs(far) - L.chestFrom, 0, L.chest / 0.4) * 0.4 * k * (1 - smooth(this.overW))
    if (Math.abs(more) > 0.002) {
      turnBone(p, BONE.spine2, 0, 1, 0, more * 0.5)
      turnBone(p, BONE.spine3, 0, 1, 0, more * 0.5)
      dy = wrap(want - yaw - more) * k
    }
    turnBone(p, BONE.neck, 0, 1, 0, dy * L.neck)
    turnBone(p, BONE.head, 0, 1, 0, dy * (1 - L.neck))
    const at = yaw + dy
    turnBone(p, BONE.neck, Math.cos(at), 0, -Math.sin(at), -dp * L.neck)
    turnBone(p, BONE.head, Math.cos(at), 0, -Math.sin(at), -dp * (1 - L.neck))
  }

  // ------------------------------------------------------------------------------------------ what the feet are to do

  private footing(h: number, input: MotionInput): void {
    const { want, feetA, feetB, over } = this
    const m = input.move
    want.own.fill(0)
    want.spin.fill(0)
    want.ownX = want.ownZ = 0
    let l = 1
    let r = 1
    let kind: 0 | 1 | 2 | 3 = STAND
    let warp = 0
    const single = this.act.on ? this.act : this.way.on ? this.way : null
    if (single) {
      sampleFeet(feetA, single.path!, single.t)
      l = feetA[12]
      r = feetA[13]
      this.aimAt(single.path!, single.t)
      if (this.act.on) {
        kind = this.actFree ? AIR : CLIP
        this.ownSteps(single, h, 1)
      } else kind = this.wayKind === 'stop' && this.speed < 0.3 ? STAND : GAIT
    } else if (this.air) kind = AIR
    else if (!this.moving) this.aimAt(this.stancePath, this.restT)
    else if (this.moving) {
      kind = GAIT
      warp = 1
      // Shorter running strides need the same heel contact and release at home as in a match.
      this.want.firm = !this.calm || this.speed > 3.2
      // (told by the gait alone, however much of the stance is still mixed in: a foot that swings is not on the ground)
      l = r = 0
      for (let i = 0; i < GAITS; i++) {
        const w = this.w[i]
        if (w < 0.004) continue
        const g = this.gaits[i]
        sampleFeet(feetB, g.path, phaseTime(g.path, this.phase, this.duty))
        l += feetB[12] * w
        r += feetB[13] * w
      }
    }
    if (over.on && !this.act.on) {
      const g = this.legsShare()
      if (g < 0.999) {
        sampleFeet(feetA, over.path!, over.t)
        l = feetA[12] + (l - feetA[12]) * g
        r = feetA[13] + (r - feetA[13]) * g
        warp *= g
        if (g < 0.5) {
          // a guard or a flinch only stands there: its feet are free to step; a move's own footing counts
          // (not one that flies: its legs would be drawn out straight after the ground far below)
          kind = this.overKind !== 'move' ? STAND : this.air ? AIR : CLIP
          this.aimAt(over.path!, over.t)
          if (kind === CLIP) this.ownSteps(over, h, 1 - g)
        }
      }
    }
    if ((m && m.lift > 0.02) || (!input.grounded && kind !== CLIP)) kind = AIR
    if (m) this.lift = m.lift
    want.kind = kind
    want.down[0] = l
    want.down[1] = r
    // the feet's way along the clips' stride becomes the figure's real one
    want.tx = want.ux + (this.tx.x - want.ux) * warp
    want.tz = want.uz + (this.tz.x - want.uz) * warp
  }

  /** Where a clip itself has its feet, for a body that stands on them. */
  private aimAt(path: FootPath, t: number): void {
    const { feetB, want } = this
    sampleFeet(feetB, path, t)
    for (let i = 0; i < 2; i++) {
      want.goal[i * 3] = feetB[i * 6 + 3]
      want.goal[i * 3 + 1] = feetB[i * 6 + 5]
      want.goal[i * 3 + 2] = feetB[15 + i]
    }
  }

  /** How a clip moves its own standing feet over the ground, and how fast it carries the figure. */
  private ownSteps(p: Playing, h: number, k: number): void {
    if (p.gone <= 0) return
    const { want, feetA, feetB } = this
    const c = p.m!.clip
    sampleFeet(feetA, p.path!, p.t)
    sampleFeet(feetB, p.path!, p.t - p.gone)
    rootStep(X, c, p.t - p.gone, p.t)
    // both places in the facing the figure had a tick ago, then turned into today's
    const s = Math.sin(X[3])
    const cs = Math.cos(X[3])
    for (let i = 0; i < 2; i++) {
      const x = feetA[i * 6 + 3]
      const z = feetA[i * 6 + 5]
      const dx = x * cs + z * s + X[0] - feetB[i * 6 + 3]
      const dz = -x * s + z * cs + X[2] - feetB[i * 6 + 5]
      want.own[i * 2] = (dx * cs - dz * s) * k
      want.own[i * 2 + 1] = (dx * s + dz * cs) * k
      want.spin[i] = wrap(feetA[15 + i] - feetB[15 + i] + X[3]) * k
    }
    want.ownX = (X[0] / h) * k
    want.ownZ = (X[2] / h) * k
  }
}

const FRAME_BONES = [BONE.pelvis, BONE.spine1, BONE.spine3, BONE.thighL, BONE.thighR, BONE.calfL, BONE.calfR, BONE.armL, BONE.armR]
/** How unlike two stances are: the mean turn between their big bones (radians), and how much higher one stands. */
function unlike(a: Pose, b: Pose): number {
  let sum = 0
  for (const k of FRAME_BONES) sum += quatApart(a.rot, k * 4, b.rot, k * 4)
  return sum / FRAME_BONES.length + Math.abs(a.hips[1] - b.hips[1])
}

/** The frame at which a clip's hips are lowest. */
function deepest(c: PoseClip): number {
  let f = 0
  for (let i = 1; i < c.frames; i++) if (c.hips[i * 3 + 1] < c.hips[f * 3 + 1]) f = i
  return f
}

/** A pair of springs along the figure's own left and forward, told anew after the figure has turned. */
function roundBy(x: Spring, z: Spring, cs: number, sn: number): void {
  const a = x.x
  const b = x.v
  x.x = a * cs - z.x * sn
  z.x = a * sn + z.x * cs
  x.v = b * cs - z.v * sn
  z.v = b * sn + z.v * cs
}

/** Go straight toward `to` by at most `by`. */
const near = (x: number, to: number, by: number): number => (x < to ? Math.min(to, x + by) : Math.max(to, x - by))

/** An underdamped spring toward 0 (small steps, so it holds at any frame rate). */
function shake(s: Spring, w: number, damp: number, dt: number): void {
  if (s.x === 0 && s.v === 0) return
  let left = dt
  while (left > 1e-6) {
    const h = Math.min(left, 1 / 120)
    s.v += (-w * w * s.x - 2 * damp * w * s.v) * h
    s.x += s.v * h
    left -= h
  }
  if (Math.abs(s.x) < 1e-5 && Math.abs(s.v) < 1e-3) s.x = s.v = 0
}

const REST_TURN = new WeakMap<Float32Array, Float32Array>()
/** The way a bone faces (figure space, o[i..i+2]): its turn now against its turn at rest, applied to straight ahead. */
function facing(p: Pose, bone: number, rest: Float32Array, o: Float32Array, i: number): void {
  let r = REST_TURN.get(rest)
  if (!r) {
    // every bone's turn in the figure's space at rest
    r = new Float32Array(rest.length)
    r.set(ROOT_TURN, 0)
    for (let b = 1; b < rest.length / 4; b++) quatMul(r, b * 4, r, PARENT[b] * 4, rest, b * 4)
    REST_TURN.set(rest, r)
  }
  parentTurn(F, 0, p, bone)
  quatMul(F, 0, F, 0, p.rot, bone * 4)
  quatMulInv(F, 4, F, 0, r, bone * 4)
  quatTurn(o, i, F, 4, 0, 0, 1)
}
const F = new Float32Array(8)

export function makeGraph(lib: MotionLibrary, opts: { seed?: number } = {}): FullGraph {
  return new Graph(lib, opts.seed ?? 1)
}
