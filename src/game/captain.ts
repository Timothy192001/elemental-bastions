// Rigged captains: the four samurai with a real 65-bone skeleton and motion-captured animation.
//
// Models: public/models/rigged/<Element>.glb (made by tools/rigging/rig_samurai.py from the original
// GLBs by weight transfer onto the Quaternius Universal Animation Library skeleton). Clips: one shared
// public/models/rigged/captain_anims.glb (CC0, Quaternius UAL 1 + 2). Every model is 1.85 tall, feet at
// y = 0, facing +z, so it drops straight into a Figure's body group.
//
// CaptainAnimator turns the game's own state (move.ts, guard.ts, combo.ts) into animation: a
// speed-blended idle / walk / jog / sprint base, and one full-body action on top (jump, roll, block,
// combo hit, hit reaction, death) that fades in and out. The rules stay where they are; this only
// decides what the body looks like doing them.
import { strideArms, strideLift } from './motion-gait.ts'
import { soleShift } from './grounding.ts'
import { WORN_EDGE, edgeVertices } from './worn-edges.ts'
import { KATA_HIT, LEG_CLIPS, castOnTheMove, castPace } from './move-anim.ts'
import { HIT_SWAY, headExtra, kickSway, makeSway, stepSway, swayResting } from './hit-sway.ts'
import { ABSORB, absorbNow, landOn, makeAbsorb, stepAbsorb } from './land-absorb.ts'
import { BLEND, CARRY, FLOW, carryStep, cutHit, handOver, settleAt, springTo, strikeWarp } from './attack-flow.ts'
import * as THREE from 'three'
import { ClothRig, type ClothFlip } from './cloth-bones.ts'
import { REACT, downPhase, flinch, type HitSide } from './react.ts'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import type { MotionDrive } from './motion-drive.ts'
import type { ElementId } from './elements.ts'
import { FLIP, FLIP_END, FLIP_ENDS, FLIP_LIMBS, flipHold, flipLegs, flipPose, flipRate, flipSpin, makeFlipPose, type FlipPose } from './flip-arc.ts'
import { POUND, poundPose } from './pound-pose.ts'
import { MOVE, type FlightKind, type FlipDir } from './move.ts'
import { STORM, WIND, WIND_CLOCK, gustAt } from './wind.ts'
import { addArenaLight, surfacesOf } from './arena-light.ts'
import { DITHER_GLSL, pickLod, simplifyTo, wantsCrowd, type ClusterInput } from './lod.ts'
import { dashLean } from './punch-fx.ts'
import { LANDING, type LandKind, heavyPose } from './landing.ts'
import { spring } from './bending-cam.ts'
import { GLIDE, GLIDE_BACK, GLIDE_BACK_ENDS, GLIDE_BACK_WAYS, GLIDE_ENDS, GLIDE_LIMBS, glideBank, glideFlare, glideLimbs, glidePitch } from './glide-pose.ts'
import { FLIGHT_FEEL, bankFor, glideBob, launchWeight, pitchFor, tumbleAngle } from './flight-feel.ts'
import { EXPRESSIONS, pickExpression, type ExprShape, type FaceExpr } from './face-expr.ts'
import { makeIdle, stepIdle, glanceLead } from './idle.ts'
import { LIFE, blinkGap, breathDepth, breathRate, headLead, persona, postureSway, stepExertion, tiredRun, windedHunch } from './life-motion.ts'
import { elementGait } from './element-gait.ts'
import { RUN_FEEL, chestLift, followMean, gaitWeight, hipShift, maxRise, strideSpeed, toeLift, unroll, untwist } from './run-feel.ts'
import { FINGERS, SHAPES, blendCurls, copyCurls, pickHandShapes, type HandCurls, type HandShape } from './hand-pose.ts'

const FILE: Record<ElementId, string> = { fire: 'Fire', water: 'Water', earth: 'Earth', air: 'Wind' }

// One combo hit's look: a clip, the part of it to play (seconds), all squeezed into the hit's time.
// MASTER_PLAN 8.1: bare-handed bending, no sword. Each window is cut so the strike lands at the same
// share of the window as the hit lands in the combo (combo.ts hitAt / dur): jab 0.23 s, cross 0.27 s,
// hook 0.27 s, palm 0.27 s into their clips (measured from the hand bones), kicks from KATA_HIT.
interface Cut {
  clip: string
  from: number
  to: number
}
// The stagger flinch (8.4) plays Hit_Head at this speed (0.43 s clip → about 0.6 s).
const STAGGER_PLAY = 0.72

// Without character-forge's clips: the same five blows from the game's own (fists and kicks where combo.ts has them, the
// kicks motion captured).
export const CUTS: Record<ElementId, Cut[]> = {
  // heavy, rooted: hook, cross, side kick, axe kick, then the stomp-and-punch that slams the ground
  earth: [
    { clip: 'Melee_Hook', from: 0, to: 0.47 },
    { clip: 'Punch_Cross', from: 0, to: 0.58 },
    { clip: 'Kata_Gust', from: 0, to: 0.54 },
    { clip: 'Kata_AxeKick', from: 0, to: 0.7 },
    { clip: 'Kata_StompPunch', from: 0, to: 0.85 },
  ],
  // quick and aggressive: jab, cross, front kick, axe kick, roundhouse
  fire: [
    { clip: 'Kata_Punch', from: 0, to: 0.57 },
    { clip: 'Punch_Cross', from: 0, to: 0.64 },
    { clip: 'Kata_FrontKick', from: 0, to: 0.6 },
    { clip: 'Kata_AxeKick', from: 0, to: 0.74 },
    { clip: 'Kata_SpinKick', from: 0, to: 0.67 },
  ],
  // light and fast: open palm, side kick, jab, front kick, the flying kick that rises
  air: [
    { clip: 'Kata_Palm', from: 0, to: 0.57 },
    { clip: 'Kata_Gust', from: 0, to: 0.5 },
    { clip: 'Kata_Punch', from: 0, to: 0.49 },
    { clip: 'Kata_FrontKick', from: 0, to: 0.46 },
    { clip: 'Kata_FlyKick', from: 0, to: 0.37 },
  ],
  // flowing: open palm, hook, front kick, roundhouse, then both hands driving the wave
  water: [
    { clip: 'Kata_Palm', from: 0, to: 0.62 },
    { clip: 'Melee_Hook', from: 0, to: 0.47 },
    { clip: 'Kata_FrontKick', from: 0, to: 0.5 },
    { clip: 'Kata_SpinKick', from: 0, to: 0.7 },
    { clip: 'Kata_Cannon', from: 0, to: 0.82 },
  ],
}
// The katana is no longer drawn (8.1): kept behind this switch in case a weapon class comes back.
const KATANA = false
const KICK_A = new THREE.Vector3()
const KICK_B = new THREE.Vector3()

// Speeds (m/s) at which each locomotion clip looks right at normal playback.
// Standing still is a karate fighting stance (Kata_Kamae_Loop), if the file has it.
// phase: where in each loop the left foot is furthest forward (measured from the clips), so walk,
// jog and sprint can share one stride clock and blend without the legs scissoring.
// `speed`: where each clip has full weight in the blend. `ground`: how fast the planted foot moves back in
// the clip itself (measured in the hand-lab, MASTER_PLAN 2.1): the stride clock runs at
// speed / ground, so the feet keep pace with the body. The walk clip is a slow walk (0.8 m/s).
const LOCO: { clip: string; speed: number; ground: number; phase: number }[] = [
  { clip: 'Kata_Kamae_Loop', speed: 0, ground: 1, phase: 0 },
  { clip: 'Walk_Loop', speed: 1.4, ground: 0.8, phase: 0 },
  { clip: 'Jog_Fwd_Loop', speed: 4.6, ground: 5.5, phase: 0 },
  { clip: 'Sprint_Loop', speed: 7.6, ground: 5.8, phase: 0.875 },
]
// Casting on the move (Tim 11 Dec, the moves pass): above this speed a cast plays on the upper body only and the
// legs keep their run, so the feet no longer skate under a standing kata. The cast outweighs the run's own upper
// body this many times (the arms still carry a little of the run's swing).
const MOVE_CAST_SPEED = 1.2
const UPPER_W = 5
const UPPER_BONE = /^(spine_0[123]|neck_01|Head|clavicle_|upperarm_|lowerarm_|hand_|thumb_|index_|middle_|ring_|pinky_)/
const GAIT_RATE = [0.6, 1.85] // slowest and fastest the clips may play
const LEAN_MAX = 0.14 // body tilt into acceleration and turns (about 8 degrees)
// the stop: spring stiffness, damping (under-damped: forward, then a little back) and push per m/s2 of braking
const SETTLE_K = 70
const SETTLE_C = 7
const SETTLE_GAIN = 0.45
// Idle (MASTER_PLAN 2.3): how far the relaxed guard goes toward the plain standing clip, breathing
// (chest lift, shoulder rise, radians) and the hip roll over the loaded foot (radians per metre).
const RELAX_DEPTH = 0.65
const BREATH_CHEST = 0.03
const BREATH_SHOULDER = 0.06
const SHIFT_ROLL = 1.2
const LEAN_BONES: [string, number][] = [
  ['spine_01', 0.4],
  ['spine_02', 0.3],
  ['spine_03', 0.3],
]
const ARM_BONES = ['upperarm_l', 'lowerarm_l', 'upperarm_r', 'lowerarm_r']
const ARM_ENDS = ['lowerarm_l', 'hand_l', 'lowerarm_r', 'hand_r']
const _strideArms = new Float64Array(12)

// Head and upper body turn toward where the player looks; shares of the turn per bone.
const LOOK_BONES: [string, number][] = [
  ['spine_02', 0.15],
  ['spine_03', 0.25],
  ['neck_01', 0.25],
  ['Head', 0.35],
]
const LOOK_MAX = 1.25 // radians either way
// Look plan Step 44: the slide's pose: lean back about the hips (rad, negative = back) and sink (m)
export const SLIDE_POSE = { lean: -0.62, drop: 0.32 }
const UP = new THREE.Vector3(0, 1, 0)
const _q = new THREE.Quaternion()
const _q2 = new THREE.Quaternion()
const _flipQ = new THREE.Quaternion()
const _glideQ = new THREE.Quaternion()
const _poundQ = new THREE.Quaternion()
const _glideWas = new THREE.Quaternion()
const _glideBody = new THREE.Quaternion()
const _glideLeft = new THREE.Vector3()
const _flipP = new THREE.Quaternion()
const _flipV = new THREE.Vector3()
const _flipW = new THREE.Vector3()
const _v = new THREE.Vector3()
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()
const _d = new THREE.Vector3()
const _e = new THREE.Vector3()
const _e2q = new THREE.Quaternion()
const _eul = new THREE.Euler()

// Karate kata (baked by tools/rigging/kata.py): `KATA_HIT` (seconds into each clip where the strike lands) and
// `castPace` (how fast a cast clip plays) live in move-anim.ts.
// Bend-flight body (MASTER_PLAN 2.7): how far the body pitches forward into the flight at full
// speed (radians), and how much the hanging armour, hair and robes stream back in the airflow.
// (the glide lies flat instead: glide-pose.ts)
export const FLY_TILT: Record<FlightKind, number> = { jet: 0.55, glide: 0, spout: 0.12, surf: 0.2 }
const FLY_TILT_SPEED = 10 // m/s at which the tilt is full
const FLY_EASE_IN = 5 // per second: how fast the flight body comes in ...
const FLY_EASE_OUT = 3 // ... and goes when the flight ends (a smooth drop-out)
const STREAM_PER_MS = 0.075 // radians of trailing per m/s of airflow ...
const STREAM_MAX = 1.05 // ... up to this
/** Look plan Step 23: air past the hanging armour and hair on the ground. `run` share of the body's own speed
 *  (they lag back when running and dashing), the world wind (m/s of air at a full gust, more in a storm), and
 *  how much harder the Air captain's parts flutter. */
export const HANG_AIR = { run: 0.35, wind: 7, calm: 1.5, storm: 0.6, airFlutter: 1.4 }
const FLY_CLIP: Record<FlightKind, string> = {
  jet: 'Kata_Fly_Jet_Loop',
  glide: 'Kata_Fly_Glide_Loop',
  spout: 'Kata_Fly_Spout_Loop',
  surf: 'Kata_Fly_Surf_Loop',
}
// How long the drawn katana stays in hand after the last sword move (then it is sheathed).
const SWORD_HOLD = 2.5

/** `CaptainAnimator.touching`. */
export interface Touching {
  boots: { foot: THREE.Object3D; ball: THREE.Object3D }[]
  parts: { bone: THREE.Object3D; r: number }[]
}

export interface CaptainState {
  alive: boolean
  speed: number
  grounded: boolean
  vy: number
  dodging: boolean
  dodgeAir: boolean
  dodgeDur: number
  // MASTER_PLAN 2.5: a ground dodge is a roll (or a short sidestep), and a sidestep just became a roll.
  dodgeRoll: boolean
  dodgeRolled: boolean
  // MASTER_PLAN 2.6: counters of hits taken on the guard and of parries made
  guardHits: number
  parries: number
  dodgeX: number // the dodge's direction in the world (unit)
  dodgeZ: number
  blocking: boolean
  stunned: boolean
  hurt: boolean
  comboStep: number
  comboT: number
  comboDur: number
  jumped: boolean
  /** the second press in the air is the boost, the third the flip */
  doubleJumped: boolean
  flipped: boolean
  /** the way the second jump turns over */
  flipDir: FlipDir
  /** diving into the ground (Punch after a second jump) */
  pounding: boolean
  landed: boolean
  heavyLanding: boolean
  // MASTER_PLAN 2.4: in a ground jump's crouch, and how hard the last landing was (0..1).
  crouching: boolean
  landImpact: number
  /** Step 48: the landing's kind (landing.ts): a run-out keeps running with a dip, heavy is the three-point landing */
  landKind: LandKind
  /** ... and how fast the body came down (m/s) */
  landFall: number
  dodged: boolean
  // Where the player looks relative to the body (radians, + = to the figure's left), and terrain
  // height under a world point for planting the feet (both optional: bots skip them).
  lookYaw: number
  /** at home, nobody to fight: stands and walks at ease (the motion library's bodies) */
  calm?: boolean
  groundAt: ((x: number, z: number) => number) | null
  baseY: number
  // Bending: holding a charge, a one-tick cast (a kata clip name, '' = none) and the seconds until
  // the bend fires (the kata's strike is timed to land then).
  charging: boolean
  /** combat-depth 26: Awakening: the medallion glows the whole time */
  awakened?: boolean
  cast: string
  castLead: number
  // Bend-flight: flying now, and how ('' = not flying).
  flying: FlightKind | ''
  // Metres to the nearest enemy (Infinity = none near): keeps the idle guard up (MASTER_PLAN 2.3).
  foeDist: number
  // An air hit's gust (m/s, world) blowing the hair and hanging armour (MASTER_PLAN 6.4); 0 = none.
  gustX: number
  gustZ: number
  // Hit reactions (MASTER_PLAN 6.6): a counter that goes up on each clean hit and the side it came from;
  // seconds since a knockdown (-1 = standing); a counter for the blade bouncing off a block.
  hits: number
  hitSide: HitSide
  /** how hard the last one was (hurt.ts `hitWeight`: 0 = a tap, 1 = as hard as they come) */
  hitWeight: number
  downT: number
  recoils: number
  // Getting hit (8.4): a counter that goes up on each stagger, and how long that stagger stops them.
  staggers: number
  staggerLen: number
  staggered: boolean
  // The bending dash (8.1): seconds into it (-1 = not dashing), and whether it goes backward.
  dashT: number
  dashBack: boolean
  // Look plan Step 38: in the fight stance the legs turn toward the move and the upper body turns back
  // by `twist` (radians, about up); `backpedal` runs the stride backward.
  twist: number
  /** Step 47: seconds since this flight began (-1 not flying), turning rate (rad/s, + right), seconds since the
   *  flight meter ran out (-1 none: the tumble) */
  flightT: number
  /** the feet above the ground (m): a glider stands up before it lands (glide-pose.ts) */
  height: number
  turnRate: number
  tumble: number
  backpedal: boolean
  // Step 44: sliding along the ground (the body leans back about the hips, feet first, and sinks)
  sliding: boolean
  /** Trial 2 (bending-body.ts `bendPose`): the move under way, drawn from the game's own clock: which clip, how many
   *  seconds into it, and a number that changes with each new move. Null: none, the body does as ever. */
  bend: BendShow | null
}

/** A move the game times itself: the body shows this clip at this second. */
export interface BendShow {
  clip: string
  t: number
  serial: number
  /** how high over its own floor the whole body is held (m): a leap, where the game carries it further than it steps */
  lift: number
  /** how much of the legs the move leaves to the walk (0 = none; only bodies of the motion library can, motion-drive.ts) */
  legs?: number
  /** how hard a ridden slab turns (-1..1, + = to the rider's left): the body leans into it */
  lean?: number
}

export function makeCaptainState(): CaptainState {
  return {
    alive: true,
    speed: 0,
    grounded: true,
    vy: 0,
    dodging: false,
    dodgeAir: false,
    dodgeDur: 0.38,
    dodgeRoll: true,
    dodgeRolled: false,
    dodgeX: 0,
    dodgeZ: 1,
    guardHits: 0,
    parries: 0,
    blocking: false,
    stunned: false,
    hurt: false,
    comboStep: -1,
    comboT: 0,
    comboDur: 0.5,
    jumped: false,
    doubleJumped: false,
    flipped: false,
    flipDir: 'front',
    pounding: false,
    landed: false,
    heavyLanding: false,
    crouching: false,
    landImpact: 0,
    landKind: 'soft',
    landFall: 0,
    dodged: false,
    charging: false,
    cast: '',
    castLead: 0.1,
    flying: '',
    lookYaw: 0,
    foeDist: Infinity,
    gustX: 0,
    gustZ: 0,
    hits: 0,
    hitSide: 'front',
    hitWeight: 0.3,
    downT: -1,
    recoils: 0,
    staggers: 0,
    staggerLen: 0,
    staggered: false,
    dashT: -1,
    dashBack: false,
    twist: 0,
    flightT: -1,
    height: 0,
    turnRate: 0,
    tumble: -1,
    backpedal: false,
    sliding: false,
    bend: null,
    groundAt: null,
    baseY: 0,
  }
}

// Medallion glow colour per element (ember, sea-light, jade, sky).
const EMBLEM_GLOW: Record<ElementId, number> = { fire: 0xff5a14, water: 0x3cc8ff, earth: 0x8fe05a, air: 0xdff2ff }

/** A flip's turn, `ang` radians into it, in the figure's space (left +X, up +Y, ahead +Z): over the hips' own axis to the
 *  front or the back, or over the way they face to a side. */
export function flipTurn(dir: FlipDir, ang: number, out: THREE.Quaternion): THREE.Quaternion {
  const side = dir === 'left' || dir === 'right'
  const k = dir === 'back' || dir === 'left' ? -1 : 1
  return out.set(side ? 0 : Math.sin((ang * k) / 2), 0, side ? Math.sin((ang * k) / 2) : 0, Math.cos(ang / 2))
}
const CROUCH_DEPTH = 0.13 // metres the hips drop in the jump's crouch
const HARD_LANDING = 0.9 // landImpact from which a landing is a hard crouch (a double jump's fall)
// the soft landing's knee bend: a spring on the hips' drop, kicked by the landing
const DIP_K = 130
const DIP_C = 17
// Seconds for one full-body action to cross-fade into the next.
const CROSS = 0.16
// Trial 2: how fast a bending move comes in and lets go (springs, attack-flow.ts `springTo`: 95% there in about 0.08 s
// and 0.2 s) and the seconds one takes over from another.
const BEND_BLEND = { inRate: 58, outRate: 24, cross: 0.1 }
// bending clips whose feet are off the ground: no foot planting at all
const BEND_FLOATS = /StoneRide|Kata_Fly|Charge_Air/
// how fast a body comes down when its leap is broken off (m/s), and how high a boot is lifted on its way from where it
// stood to where the move wants it (a share of the way, at most so many metres)
const BEND_FALL = 3
const BEND_STEP = { share: 0.3, most: 0.045 }
const FINGER_BONE = /^(thumb|index|middle|ring|pinky)_0[123]_[lr]$/

export class CaptainAnimator {
  readonly mixer: THREE.AnimationMixer
  private clips = new Map<string, THREE.AnimationClip>()
  private base: THREE.AnimationAction[] = []
  private cache = new Map<string, THREE.AnimationAction>()
  private over: THREE.AnimationAction | null = null
  private overKey = ''
  /** Take the state's hit / guard counters as already seen (a pooled captain joining a soldier, 8.3). */
  sync(s: CaptainState): void {
    this.lastHits = s.hits
    this.lastRecoils = s.recoils
    this.lastStaggers = s.staggers
    this.lastGuardHits = s.guardHits
    this.lastParries = s.parries
  }
  /** The full-body action playing (for test hooks). */
  get actionKey(): string {
    return this.overKey
  }
  /** The clip of the full-body action playing now (test hook: a stun must never play a fall). */
  get playingClip(): string {
    return this.overUntil > 0 && this.over ? this.over.getClip().name : ''
  }
  /** The full-body action playing now (test hook: which kata a technique started). */
  get playing(): string {
    return this.overUntil > 0 ? this.overKey : ''
  }
  private overW = 0
  private overUntil = 0 // seconds of the current one-shot left (Infinity = until state changes)
  // fluid strikes (attack-flow.ts): the strike clip being re-timed, its even-paced clock, pace, length and strike time
  private warpA: THREE.AnimationAction | null = null
  // the move being handed over from (attack-flow.ts `handOver`), its weight share and upper-body flag then
  private prevAct: THREE.AnimationAction | null = null
  private prevT = 0
  private prevUpper = 1
  private overWV = 0
  private sway = makeSway()
  private absorb = makeAbsorb()
  private spine02: THREE.Object3D | null = null
  private strideV = 0
  private inShare = 1
  // the forward step carried into the next move (attack-flow.ts `carryStep`), in the body's frame: applied as
  // carryG * (carryBase + carryD * share), share being the new move's hand-over (or the fade back to the stance)
  private carryBase = new THREE.Vector2()
  private carryD = new THREE.Vector2()
  private carryG = 0
  private carryGV = 0
  private carryOut = false
  private carryNow = new THREE.Vector2()
  private pelvisTracks = new Map<THREE.AnimationClip, THREE.Interpolant | null>()
  private warpT = 0
  private warpRate = 1
  private warpLen = 0
  private warpHit = 0
  private warpLeg = false
  private struck = true
  /** seconds since the last strike landed (-1: none lately), for the chest's follow-through */
  private settleT = -1
  private landT = 0
  private hurtT = 0
  // hit reactions (6.6): the flinch spring's time and side, the block recoil's time
  private lastHits = 0
  private flinchT = -1
  private flinchSide: HitSide = 'front'
  private lastRecoils = 0
  private lastStaggers = 0
  private recoilT = -1
  private downNow = false
  private lastStep = -1
  private swordT = 0
  private gait = 0
  private look = 0
  private twist = 0
  private plantW = 0
  private hipDrop = 0
  // 2.1 locomotion layer: lean, steady head, arm pump, foot locks
  private leanF = 0
  private leanS = 0
  private prevSpeed = -1
  private prevYaw: number | null = null
  private accel = 0
  private settle = 0
  leanTotal = 0 // forward lean shown this frame (rad), read by the dev viewer
  private settleV = 0
  private turnRate = 0
  private leanBones: { bone: THREE.Object3D; share: number }[] = []
  private head: THREE.Object3D | null = null
  private headSmooth = new THREE.Quaternion()
  private headInit = false
  private arms: THREE.Object3D[] = []
  private armEnds: (THREE.Object3D | null)[] = []
  private locks: FootLock[] = [0, 1].map(() => ({
    on: false, standing: false, w: 0, j: 0, p: new THREE.Vector3(), ankle: new THREE.Vector3(),
    yaw: 0, yawOff: 0, stepT: -1, from: new THREE.Vector3(),
  }))
  private clipAnkle = new THREE.Vector3()
  private stepGap = 0 // seconds until the other foot may start a step
  private lockTarget = new THREE.Vector3()
  // 2.3 idle: breathing, weight shift, hand drift, glances, relaxed guard (rules in idle.ts)
  readonly idle = makeIdle()
  private relaxAct: THREE.AnimationAction | null = null
  private standW = 0
  /** Trial look: the element's own carriage (element-gait.ts) */
  private readonly trialGait = TRIAL_LOOK
  private elGaitW = 0
  private gaitClock = 0
  // lifelike details (life-motion.ts): exertion, the winded breath on the move, the head's lead, sway
  private exert = 0
  private windW = 0
  private leadNow = 0
  private readonly swaySeed = Math.random() * 6.28
  private readonly me = persona(this.swaySeed)
  private mannerW = 0
  private idleBones: Record<'pelvis' | 'spine_01' | 'spine_03' | 'clavicle_l' | 'clavicle_r' | 'neck_01' | 'Head' | 'hand_l' | 'hand_r', THREE.Object3D | null> = {
    pelvis: null, spine_01: null, spine_03: null, clavicle_l: null, clavicle_r: null, neck_01: null, Head: null, hand_l: null, hand_r: null,
  }
  private pelvisSaved = new THREE.Vector3()
  // 2.5 sidestep
  private sideT = -1 // seconds into a sidestep, -1 = none
  // 2.6 guard: recoil spring on blocked hits, skid time (the boots slide with the body), parry flick
  private lastGuardHits = 0
  private lastParries = 0
  private recoil = 0
  private recoilV = 0
  private skidT = 0
  private parryT = -1
  private sideInit = [false, false]
  private sideDir = new THREE.Vector3()
  private sideFrom = [new THREE.Vector3(), new THREE.Vector3()] // where each boot was when it began
  // 2.4 jumps and landings
  private crouchK = 0
  private dip = 0
  private dipV = 0
  private armT = -1 // seconds since push-off (arms swing up), -1 = none
  private spinT = -1 // seconds into a double jump's flip or twist, -1 = none
  private flipDir: FlipDir = 'front'
  private flipK = 1 // how much of the limbs the flip may have (a blow takes them back)
  private readonly flipShape = makeFlipPose()
  private poundT = -1 // seconds into the Ground Pound (-1: none), and how much of the body and the legs it has
  private poundOn = false
  private readonly poundShape = makeFlipPose()
  private poundW = 0
  private poundLegs = 0
  private flipBones: { from: (THREE.Object3D | null)[]; to: (THREE.Object3D | null)[]; back: (THREE.Object3D | null)[]; fold: (THREE.Vector3 | null)[] } | null = null
  /** what the loose cloth feels of the flip: the axis it goes round (world), how fast (rad/s), how upright the body is */
  private readonly flipCloth: ClothFlip = { axis: new THREE.Vector3(), rate: 0, up: 1 }
  private flyW = 0 // 0..1: eased in when a flight starts, out when it ends
  private flyTilt = 0 // current forward pitch from flying (radians)
  private slideW = 0 // Step 44: how far into the slide pose (0..1)
  private bank = 0 // Step 47: current roll into a turn in flight
  private heavyT = -1 // Step 48: seconds into the three-point landing (-1 none)
  private flyClock = 0
  private flyKind: FlightKind = 'jet'
  private air = new THREE.Vector3() // airflow past the body in the world (m/s), for the hanging parts
  private windT = Math.random() * 20 // the wind's clock (WIND_CLOCK) where one runs, else its own (the lab, the designer)
  private windAt = 0
  private spun = false // the flip / twist turned the root last frame (undone at the start of the next)
  private rootQ0 = new THREE.Quaternion()
  private rootP0 = new THREE.Vector3()
  private pivot = new THREE.Vector3() // the hips in the root's own space: flips and twists turn about it
  spinAngle = 0 // read by the dev viewer
  private lookBones: { bone: THREE.Object3D; share: number }[] = []
  // Bones we turn by hand after the animation (look, foot planting). three.js only rewrites a bone when
  // its animated value changes, so in a held pose (the standing stance) our turns would pile up frame
  // after frame and the torso would spin. Each frame we put these bones back to the animated pose first.
  private procBones: THREE.Object3D[] = []
  private procSaved: THREE.Quaternion[] = []
  private procDirty = false
  private legs: { thigh: THREE.Object3D; calf: THREE.Object3D; foot: THREE.Object3D }[] = []
  private soles: SolePoint[][] = []
  /** The drawn katana (hidden when sheathed); set by loadCaptain. */
  sword: THREE.Object3D | null = null
  /** Finger posing for both hands (grip / fist / open palm ...); set by loadCaptain. */
  hands: HandRig[] = []
  private hang: HangSpring[] = []
  /** the swinging robe and sash of a dropped-in character (cloth-bones.ts) */
  private cloth: ClothRig | null = null
  private face: FaceRig | null = null
  // The clan medallion on the belt: its engraving glows while gathering a bend.
  private emblems: THREE.MeshStandardMaterial[] = []
  private glow = 0
  private glowT = 0
  // Trial 2, a move drawn from the game's clock (`CaptainState.bend`): the actions that are such moves, the one
  // playing, its serial and place (s), how fast the game's clock runs it, whether one is under way this frame, how
  // much of the body bending moves own now (0..1) and the share of what stood in the way that is left this frame
  private readonly clipList: THREE.AnimationClip[]
  private bendActs = new Set<THREE.AnimationAction>()
  private bendA: THREE.AnimationAction | null = null
  private bendSerial = -1
  private bendT = 0
  private bendPace = 1
  private bendOn = false
  private bendW = 0
  private bendFeet = false
  private bendLift = 0 // how high a leap holds the body now (m)
  private bendStance = false // standing in the bending guard (`stand`)
  private standK = 0 // the standing clip's share of the body this frame
  private fingers = new Map<THREE.AnimationClip, { bone: THREE.Object3D; at: THREE.Interpolant }[]>()
  // where each boot was last drawn (only kept for fighters who bend), for letting go of it when a move begins
  private shown = [0, 1].map(() => ({ ankle: new THREE.Vector3(), yaw: 0, ok: false }))

  constructor(
    private root: THREE.Object3D,
    clips: THREE.AnimationClip[],
    public element: ElementId,
    /** a pooled captain's previous animator (restartCaptain): its mixer, clip bindings and sole points are kept */
    from?: CaptainAnimator,
  ) {
    this.mixer = from ? from.mixer : new THREE.AnimationMixer(root)
    // the cut sub-clips' actions live in that mixer: keep them too (stopped), or every lend cut the clips again
    if (from) this.cache = from.cache
    for (const [name, share] of LOOK_BONES) {
      const bone = root.getObjectByName(name)
      if (bone) this.lookBones.push({ bone, share })
    }
    for (const side of ['l', 'r']) {
      const thigh = root.getObjectByName(`thigh_${side}`)
      const calf = root.getObjectByName(`calf_${side}`)
      const foot = root.getObjectByName(`foot_${side}`)
      if (thigh && calf && foot) this.legs.push({ thigh, calf, foot })
    }
    for (const [name, share] of LEAN_BONES) {
      const bone = root.getObjectByName(name)
      if (bone) this.leanBones.push({ bone, share })
    }
    this.head = root.getObjectByName('Head') ?? null
    for (const name of ARM_BONES) {
      const bone = root.getObjectByName(name)
      if (bone) this.arms.push(bone)
    }
    this.armEnds = ARM_ENDS.map((name) => root.getObjectByName(name) ?? null)
    for (const bone of [
      ...this.lookBones.map((l) => l.bone),
      ...this.legs.flatMap((l) => [l.thigh, l.calf, l.foot]),
      ...this.leanBones.map((l) => l.bone),
      ...this.arms,
      ...this.findIdleBones(root),
    ]) {
      if (this.procBones.includes(bone)) continue
      this.procBones.push(bone)
      this.procSaved.push(bone.quaternion.clone())
    }
    this.soles = from ? from.soles : solePoints(root)
    const pelvisBone = root.getObjectByName('pelvis')
    if (pelvisBone) {
      root.updateMatrixWorld(true)
      root.worldToLocal(pelvisBone.getWorldPosition(this.pivot))
    } else this.pivot.set(0, 0.95, 0)
    this.hang = HangSpring.all(root)
    this.cloth = ClothRig.find(root)
    this.face = FaceRig.find(root)
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const mat = m.material as THREE.MeshStandardMaterial
      if (!mat.name?.includes('emblem')) return
      // glow follows the engraving's light parts
      if (mat.map && !mat.emissiveMap) mat.emissiveMap = mat.map
      mat.needsUpdate = true
      this.emblems.push(mat)
    })
    for (const c of clips) this.clips.set(c.name, c)
    this.clipList = clips
    for (const l of LOCO) {
      // Older animation files have no kata: stand with the plain idle instead.
      const clip = this.clips.get(l.clip) ?? (l.speed === 0 ? this.clips.get('Idle_Loop') : undefined)
      if (!clip) continue
      const a = this.mixer.clipAction(clip)
      a.play()
      a.setEffectiveWeight(l.speed === 0 ? 1 : 0)
      this.base.push(a)
    }
    // the relaxed guard: the stance blended toward the plain standing clip
    const plain = this.clips.get('Idle_Loop')
    if (plain && this.clips.has(LOCO[0].clip)) {
      this.relaxAct = this.mixer.clipAction(plain)
      this.relaxAct.play()
      this.relaxAct.setEffectiveWeight(0)
    }
  }

  // A one-shot or held action, cached by key (clips can be cut into parts).
  private action(key: string, clipName: string, from = 0, to = -1, loop = false): THREE.AnimationAction | null {
    const hit = this.cache.get(key)
    if (hit) return hit
    const src = this.clips.get(clipName)
    if (!src) return null
    const clip = to > 0 ? THREE.AnimationUtils.subclip(src, key, Math.round(from * 30), Math.round(to * 30), 30) : src
    const a = this.mixer.clipAction(clip)
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1)
    a.clampWhenFinished = !loop
    this.cache.set(key, a)
    return a
  }

  /**
   * Trial 2: stand in this clip instead of the karate stance, so every bending move starts from and comes back to the
   * guard it was made for. False when the body has no such clip. A captain given to someone else gets a fresh animator
   * (`restartCaptain`) and with it the old stance.
   */
  stand(name: string): boolean {
    const clip = this.findClip(name)
    const was = this.base[0]
    if (!clip || !was) return false
    if (was.getClip() === clip) return true
    const a = this.mixer.clipAction(clip)
    a.reset().play()
    a.setEffectiveWeight(was.getEffectiveWeight())
    was.stop()
    this.base[0] = a
    this.bendStance = true
    return true
  }

  /** A clip by name, looking again in the shared list: the bending pack's clips may have come after this captain. */
  private findClip(name: string): THREE.AnimationClip | undefined {
    const hit = this.clips.get(name) ?? this.clipList.find((c) => c.name === name)
    if (hit) this.clips.set(name, hit)
    return hit
  }

  /** Trial 2: show the move the game says is under way at the second it says. False: this body has no such clip. */
  private playBend(b: BendShow, dt: number): boolean {
    const src = this.findClip(b.clip)
    if (!src) return false
    const key = `bend-${b.clip}`
    let a = this.bendA
    if (!a || a !== this.over || this.overKey !== key || b.serial !== this.bendSerial) {
      a = this.action(key, b.clip)
      if (a && a === this.over) {
        // the same move twice in a row: its twin (the same curves) plays, so the first can hand over to it
        const twin = `${key}|2`
        if (!this.cache.has(twin)) this.clips.set(twin, new THREE.AnimationClip(twin, src.duration, src.tracks))
        a = this.action(twin, twin)
      }
      if (!a) return false
      // the move it takes over from runs on at its own pace while it lets go
      if (this.bendA && this.bendA !== a) this.bendA.timeScale = this.bendPace
      this.start(key, a, Infinity, 0)
      this.sideT = -1
      this.bendActs.add(a)
      this.bendA = a
      this.bendSerial = b.serial
      this.bendPace = 1
    } else if (dt > 0) this.bendPace = Math.max(0, Math.min(3, (b.t - this.bendT) / dt))
    this.bendT = b.t
    // the game owns the clock: the mixer samples the clip exactly here
    a.timeScale = 0
    a.time = Math.max(0, Math.min(a.getClip().duration, b.t))
    this.bendOn = true
    return true
  }

  /** The action is a bending move drawn from the game's clock. */
  private isBend(a: THREE.AnimationAction | null): boolean {
    return a !== null && this.bendActs.has(a)
  }

  /** the action playing is a cast on the upper body only (the legs keep running) */
  private upperCast = false

  /** The upper-body part of a clip (made once): its spine, neck, head, arm and finger tracks. */
  private upperClip(name: string): string {
    const key = `${name}|up`
    if (this.clips.has(key)) return key
    const src = this.clips.get(name)
    if (!src) return name
    this.clips.set(key, new THREE.AnimationClip(key, src.duration, src.tracks.filter((t) => UPPER_BONE.test(t.name))))
    return key
  }

  private start(key: string, a: THREE.AnimationAction | null, seconds: number, timeScale = 1): void {
    if (!a) return
    this.upperCast = false
    this.unwarp()
    // Cross-fade: the old action fades out on its own while the new one takes its weight, so one
    // move flows into the next instead of snapping through the base pose.
    this.beginCarry(this.over, a)
    if (this.over && this.over !== a) {
      // hand over: the old move eases out as this one eases in (both by `handOver`), so nothing jumps.
      // A third move during a hand-over: the oldest, already mostly gone, fades out by itself.
      if (this.prevAct && this.prevAct !== a) this.prevAct.fadeOut(CROSS)
      if (this.prevAct === a) this.prevAct = null
      if (this.overW > 0.02) {
        this.prevUpper = this.over.getEffectiveWeight() / Math.max(1e-3, this.overW)
        this.prevAct = this.over
        this.prevT = 0
      } else this.over.stop()
    }
    a.reset()
    a.timeScale = timeScale
    a.setEffectiveWeight(1)
    a.play()
    this.over = a
    this.overKey = key
    this.overUntil = seconds
  }

  /** Drawn at the crowd level (set each frame by game.ts): skip feet, hands, face and hanging-armour springs. */
  lite = false

  /** The 100-clip motion library's body (motion-drive.ts), or null: the mixer and the layers below, as ever. Set, it poses
   *  every bone and this class only adds what hangs, glows and looks. Take it off with `restartCaptain`. */
  motion: MotionDrive | null = null
  /** The body is going over in a flip now. */
  get flipping(): boolean {
    return this.spinT >= 0 && this.spinT < FLIP.time
  }

  /** A flip turned the whole model last frame: put it back first. */
  private unspin(): void {
    if (!this.spun) return
    this.root.quaternion.copy(this.rootQ0)
    this.root.position.copy(this.rootP0)
    this.spun = false
  }

  /** The flip (the third jump), the same on every body, over whatever plays (flip-arc.ts), the way the stick was pushed;
   *  once round, the legs go on reaching for the ground until it is there. Gives how far round it is (radians), or -1 when
   *  there is none; `_e2q` is then the turn. */
  private stepFlip(dt: number, s: CaptainState): number {
    if (s.flipped) {
      this.spinT = 0
      this.flipDir = s.flipDir
      this.flipK = 1
    }
    this.flipCloth.rate = 0
    if (this.spinT < 0) return -1
    // a flip that meets the ground (or a dive, a ride, a dash) first finishes its turn quickly instead of snapping upright
    const hurry = s.grounded || s.pounding || !!s.flying || s.dodging || s.dashT >= 0
    const round = this.spinT >= FLIP.time
    this.spinT += hurry && !round ? dt * FLIP.hurry : dt
    const u = this.spinT / FLIP.time
    // (a blow, given or taken, or a cast has the arms and legs to itself)
    const busyHands = s.staggered || s.stunned || s.downT >= 0 || s.comboStep >= 0 || !!s.cast || !!s.bend || s.charging || s.blocking
    const busy = hurry || busyHands
    this.flipK += ((busy ? 0 : 1) - this.flipK) * (1 - Math.exp(-(round && s.grounded ? (s.speed > 1.5 || busyHands ? FLIP.give : FLIP.guard) : 14) * dt))
    if (u >= FLIP_END || (u >= 1 && this.flipK < 0.01) || !s.alive) {
      this.spinT = -1
      return -1
    }
    const w = flipHold(u) * this.flipK
    this.root.getWorldPosition(_flipV)
    const height = s.grounded ? 0 : _flipV.y - (s.groundAt ? s.groundAt(_flipV.x, _flipV.z) : s.baseY)
    // (only once it is round: a flip cut short by the ground keeps its shape while it turns upright)
    this.openBody(u, w, round ? w * flipLegs(height, s.vy) : w)
    const ang = Math.PI * 2 * flipSpin(u, this.flipDir)
    flipTurn(this.flipDir, ang, _e2q)
    this.flipCloth.up = Math.cos(ang)
    this.flipCloth.rate = ((Math.PI * 2 * flipRate(u, this.flipDir)) / FLIP.time) * (hurry ? FLIP.hurry : 1)
    flipTurn(this.flipDir, Math.PI, _flipQ)
    this.flipCloth.axis.set(_flipQ.x, 0, _flipQ.z).applyQuaternion(this.root.getWorldQuaternion(_flipP))
    // (off the axis a little over the top: nobody turns like a wheel on an axle)
    const off = flipTurn(this.flipDir === 'left' || this.flipDir === 'right' ? 'front' : 'left', this.flipShape.tilt * w, _flipQ)
    _e2q.multiply(off)
    return ang
  }

  /** The Ground Pound in the air, the same on every body, over whatever plays (pound-pose.ts): coiled for a beat, then down
   *  as one piece; the landing takes the body over. A flip it cuts short finishes its turn under it. True while it has any of the body; `_poundQ` is then the lean. */
  private stepPound(dt: number, s: CaptainState): boolean {
    const on = s.pounding && s.alive
    if (on && !this.poundOn) this.poundT = 0
    this.poundOn = on
    if (this.poundT < 0) return false
    if (on) this.poundT += dt
    const ease = (w: number, rate: number): number => w + ((on ? 1 : 0) - w) * (1 - Math.exp(-(on ? POUND.take : rate) * dt))
    this.poundW = ease(this.poundW, POUND.give[1])
    this.poundLegs = ease(this.poundLegs, POUND.give[0])
    if (!on && this.poundW < 0.01) {
      this.poundT = -1
      this.poundW = this.poundLegs = 0
      return false
    }
    this.shapeBody(poundPose(this.poundT, this.poundShape), this.poundW, this.poundLegs)
    _poundQ.setFromAxisAngle(_a.set(1, 0, 0), this.poundShape.tilt * POUND.lean * this.poundLegs)
    return true
  }

  /** The limbs and the back a flip poses (found on first use). */
  private openBones(): NonNullable<CaptainAnimator['flipBones']> {
    const bone = (n: string): THREE.Object3D | null => this.root.getObjectByName(n) ?? null
    this.flipBones ??= { from: FLIP_LIMBS.map(bone), to: FLIP_ENDS.map(bone), back: ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'].map(bone), fold: FLIP_LIMBS.map(() => null) }
    return this.flipBones
  }

  /** Turn the body toward the flip's shape, by a share `w`, and the legs by a share `legs`. */
  private openBody(u: number, w: number, legs: number): void {
    if (w >= 0.002) this.shapeBody(flipPose(this.flipDir, u, this.flipShape), w, legs)
  }

  private shapeBody(p: FlipPose, w: number, legs: number): void {
    const { from, to, back, fold } = this.openBones()
    this.root.updateMatrixWorld(true)
    const body = this.root.getWorldQuaternion(new THREE.Quaternion())
    const left = new THREE.Vector3(1, 0, 0).applyQuaternion(body)
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(body)
    const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(body)
    back.forEach((b, i) => {
      const spine = i < 3
      this.turnWorld(b, left, (spine ? p.bend[i] : p.nod / 2) * w)
      this.turnWorld(b, ahead, -(spine ? p.lean[i] : p.tip / 2) * w)
      if (spine) this.turnWorld(b, up, (p.twist / 3) * w)
    })
    this.aimLimbs(from, to, p.limbs, body, w, legs, fold)
  }

  /** Turn each limb by a share `w` (the legs by `legs`) toward the way given for it (`limbs`, x y z after one another, in the
   *  figure's space). With `fold` the knees also turn to fold the way the shin should go. */
  private aimLimbs(from: readonly (THREE.Object3D | null)[], to: readonly (THREE.Object3D | null)[], limbs: Float64Array, body: THREE.Quaternion, w: number, legs = w, fold: (THREE.Vector3 | null)[] | null = null): void {
    for (let i = 0; i < from.length; i++) {
      const a = from[i]
      const b = to[i]
      const part = legs === w || (a && /arm/.test(a.name)) ? w : legs
      if (!a?.parent || !b || part < 0.002) continue
      b.updateWorldMatrix(true, false)
      a.getWorldPosition(_b)
      const now = b.getWorldPosition(_a).sub(_b).normalize()
      const want = _d.fromArray(limbs, i * 3).applyQuaternion(body)
      const turn = _flipQ.setFromUnitVectors(now, want)
      // a knee only folds one way: the thigh turns about its own length until the shin folds back where it should
      const shin = fold && a.name.startsWith('thigh') ? to[i + 1] : null
      if (shin) {
        const own = a.getWorldQuaternion(_q2)
        // which way it folds is the skeleton's, seen once where the knee is well bent (in the thigh's own space)
        if (!fold![i]) {
          shin.updateWorldMatrix(true, false)
          const back = shin.getWorldPosition(_flipV).sub(b.getWorldPosition(_flipW)).normalize()
          back.addScaledVector(now, -back.dot(now))
          if (back.length() > 0.3) fold![i] = back.normalize().applyQuaternion(_flipP.copy(own).invert()).clone()
        }
        const is = fold![i] && _flipV.copy(fold![i]!).applyQuaternion(own).applyQuaternion(turn)
        if (is) {
          const wish = _flipW.fromArray(limbs, i * 3 + 3).applyQuaternion(body)
          wish.addScaledVector(want, -wish.dot(want))
          turn.premultiply(_flipP.setFromAxisAngle(want, Math.atan2(_a.crossVectors(is, wish).dot(want), is.dot(wish))))
        }
      }
      const on = a.parent.getWorldQuaternion(_q2)
      // (in the parent's own turn: parent^-1 · turn · parent)
      turn.premultiply(_flipP.copy(on).invert()).multiply(on)
      a.quaternion.premultiply(_flipP.identity().slerp(turn, part))
    }
  }

  /** Air's glide, the same on every body (glide-pose.ts): lie down on the wind over whatever plays, and stand up again.
   *  True while there is any of it: `_glideQ` is then the turn, about the hips. */
  private stepGlide(dt: number, s: CaptainState): boolean {
    const on = s.alive && s.flying === 'glide' && !s.dodging && !s.pounding && s.dashT < 0 && s.comboStep < 0 && !s.cast && !s.bend && !s.charging && !s.stunned && !s.staggered && s.downT < 0
    const want = on ? glideFlare(s.height, s.vy) : 0
    if (this.glideW < 0.002 && want === 0) {
      this.glideW = this.glideV = this.glideRoll = 0
      return false
    }
    // (a spring: it gathers way and settles, no jerk at either end; on the ground there is no time to lose)
    const pace = on ? GLIDE.enter : s.grounded ? GLIDE.touch : GLIDE.leave
    ;[this.glideW, this.glideV] = spring(this.glideW, this.glideV, want, pace, dt)
    if (this.glideW < 0) this.glideW = this.glideV = 0
    const w = Math.min(1, this.glideW)
    this.glideT += dt
    this.glideRoll += ((on ? glideBank(s.turnRate, s.speed) : 0) - this.glideRoll) * (1 - Math.exp(-FLIGHT_FEEL.bankEase * dt))
    const bone = (n: string): THREE.Object3D | null => this.root.getObjectByName(n) ?? null
    this.glideBack ??= { from: GLIDE_BACK.map(bone), to: GLIDE_BACK_ENDS.map(bone) }
    this.glideArms ??= { from: GLIDE_LIMBS.map(bone), to: GLIDE_ENDS.map(bone) }
    _glideWas.copy(_e2q) // (turnWorld uses it)
    this.root.updateMatrixWorld(true)
    const body = this.root.getWorldQuaternion(_glideBody)
    const left = _glideLeft.set(1, 0, 0).applyQuaternion(body)
    this.aimLimbs(this.glideBack.from, this.glideBack.to, GLIDE_BACK_WAYS, body, w)
    this.turnWorld(this.glideBack.to[4], left, -GLIDE.head * w)
    this.aimLimbs(this.glideArms.from, this.glideArms.to, glideLimbs(this.glideT, this.glideRoll, this.glideShape), body, w)
    // pitched forward about the hips, then rolled about the way they fly
    _glideQ.setFromAxisAngle(_a.set(0, 0, 1), this.glideRoll * w).multiply(_q.setFromAxisAngle(_b.set(1, 0, 0), glidePitch(s.speed, s.vy) * w))
    _e2q.copy(_glideWas)
    return true
  }
  /** how much of the glide the body has (0..1), how fast that changes, its roll and its clock */
  private glideW = 0
  private glideV = 0
  private glideRoll = 0
  private glideT = 0
  private glideArms: { from: (THREE.Object3D | null)[]; to: (THREE.Object3D | null)[] } | null = null
  private glideBack: { from: (THREE.Object3D | null)[]; to: (THREE.Object3D | null)[] } | null = null
  private readonly glideShape = new Float64Array(GLIDE_LIMBS.length * 3)
  /** 0..1: how flat on the wind it lies now. */
  get gliding(): number {
    return this.glideW
  }
  /** its roll into the turn (radians, + = right side down) */
  get glideBankNow(): number {
    return this.glideRoll
  }

  /** The point a flip goes round, in the root's own parent: the middle of the body's weight. */
  private flipMiddle(out: THREE.Vector3): THREE.Vector3 {
    out.copy(this.pivot)
    out.y += FLIP.centre
    return out.multiply(this.root.scale).applyQuaternion(this.root.quaternion).add(this.root.position)
  }

  /** The point the glide goes round, in the same space: the hips. */
  private hipMiddle(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.pivot).multiply(this.root.scale).applyQuaternion(this.root.quaternion).add(this.root.position)
  }

  /** The flip and the glide on a body the motion library moves (the others turn in applySpin). */
  private flipOver(dt: number, s: CaptainState): void {
    const flips = this.stepFlip(dt, s) >= 0
    const pounds = this.stepPound(dt, s)
    const glides = this.stepGlide(dt, s)
    if (!flips && !glides && !pounds) return
    this.rootQ0.copy(this.root.quaternion)
    this.rootP0.copy(this.root.position)
    this.spun = true
    if (pounds) this.turnAbout(_poundQ, this.hipMiddle(_c))
    if (flips) this.turnAbout(_e2q, this.flipMiddle(_c))
    if (glides) this.turnAbout(_glideQ, this.hipMiddle(_c))
  }

  /** Turn the whole model by `q` round the point `mid` (in the root's own parent), until `unspin`. */
  private turnAbout(q: THREE.Quaternion, mid: THREE.Vector3): void {
    this.root.position.sub(mid).applyQuaternion(q).add(mid)
    this.root.quaternion.premultiply(q)
  }

  private driven(dt: number, s: CaptainState, m: MotionDrive): void {
    this.unspin()
    const up = this.root.parent ?? this.root
    up.updateWorldMatrix(true, false)
    m.follow(up.matrixWorld.elements, dt)
    m.element = this.element
    m.cut = s.comboStep >= 0 ? CUTS[this.element][s.comboStep] : null
    m.update(dt, s)
    // what glow, face, hands and the test hooks ask about
    this.bendOn = m.casting
    this.overKey = m.playing && `bend-${m.playing}`
    this.overUntil = m.playing ? 1 : 0
    this.look = m.look
    this.exert = stepExertion(this.exert, dt, { speed: s.speed, grounded: s.grounded && !s.flying, fighting: m.casting, hurt: s.hurt || s.stunned || s.staggered })
    this.flipOver(dt, s)
    if (this.lite) return
    for (const h of this.hands) h.update(m.hand, 1 - Math.exp(-22 * dt))
    m.body.writeFingers(m.fingers)
    if (this.hang.length > 0 || this.cloth) {
      this.root.updateMatrixWorld(true)
      this.airflow(s, dt)
      for (const sp of this.hang) sp.update(dt, this.air)
      this.cloth?.update(dt, this.air, this.flipCloth)
    }
    this.glowEmblem(dt, s)
    this.face?.update(dt, s, m.look, m.casting, 0, this.exert)
  }

  update(dt: number, s: CaptainState): void {
    if (dt <= 0) return
    if (this.motion) return this.driven(dt, s, this.motion)
    this.unspin()
    this.landT = Math.max(0, this.landT - dt)
    this.hurtT = Math.max(0, this.hurtT - dt)
    if (this.overUntil !== Infinity) this.overUntil -= dt

    // ---- pick the full-body action ----
    // a flinch away from where the hit came from, and the blade bouncing back off a block (6.6)
    if (s.hits !== this.lastHits) {
      if (s.hits > this.lastHits) {
        this.flinchT = 0
        this.flinchSide = s.hitSide
        // the blow bends the body above its planted feet (hit-sway.ts), harder for a stagger
        if (s.alive) kickSway(this.sway, s.hitSide, s.staggered || s.stunned ? HIT_SWAY.heavy : 1)
      }
      this.lastHits = s.hits
    }
    if (s.recoils !== this.lastRecoils) {
      if (s.recoils > this.lastRecoils) {
        this.recoilT = 0
        kickSway(this.sway, 'front', HIT_SWAY.blocked)
      }
      this.lastRecoils = s.recoils
    }
    const down = s.alive ? downPhase(s.downT) : 'up'
    this.downNow = down !== 'up'
    const wasBend = this.bendOn
    this.bendOn = false
    if (!s.alive) {
      if (this.overKey !== 'death') this.start('death', this.action('death', 'Death01'), Infinity)
    } else if (down === 'fall' || down === 'lie') {
      // knocked down (6.6): the fall plays out and holds on the ground
      if (this.overKey !== 'down') {
        const a = this.action('down', 'Death01', 0, 30)
        if (a) this.start('down', a, Infinity, a.getClip().duration / (REACT.down.fall + 0.25))
      }
    } else if (down === 'rise') {
      // ... and the same fall played backwards is the get-up
      if (this.overKey !== 'getup') {
        const a = this.action('getup', 'Death01', 0, 30)
        if (a) {
          const left = REACT.down.fall + REACT.down.lie + REACT.down.rise - s.downT
          this.start('getup', a, left, -a.getClip().duration / REACT.down.rise)
          a.time = a.getClip().duration
        }
      }
    } else if (s.staggers !== this.lastStaggers) {
      // Staggered by a big hit (8.4): a short, sharp flinch (the head snaps back, the shoulders hunch),
      // played a little slow, then held while the stagger stops them; the flinch tilt (6.6) still leans
      // it away from the hit's side. (Hit_Knockback is a full fall onto the back: too much for this.)
      if (s.staggers > this.lastStaggers) {
        const a = this.action('stagger', 'Hit_Head')
        if (a) this.start('stagger', a, s.staggerLen, STAGGER_PLAY)
        this.hurtT = s.staggerLen
      }
      this.lastStaggers = s.staggers
      // (the move it broke does not come back over the flinch)
      if (s.bend) this.bendSerial = s.bend.serial
    } else if (s.bend && !(s.staggered && s.bend.serial === this.bendSerial) && this.playBend(s.bend, dt)) {
      // Trial 2: a bending move, posed at the game's own clock (playBend)
    } else if (
      s.dodged ||
      s.dodgeRolled ||
      (s.dodging && (s.dodgeAir || s.dodgeRoll) && !this.overKey.startsWith('roll') && !this.overKey.startsWith('dash'))
    ) {
      if (s.dodgeAir) this.start('dash', this.action('dash', 'Sword_Dash', 0.25, 0.95), 0.35, 0.7 / 0.3)
      else if (s.dodgeRoll) {
        const roll = this.action('roll', 'Roll')
        // The roll clip includes getting back up; squeeze the tumble into the dodge, let the rise run on.
        // (A sidestep that became a roll has a sidestep's worth less time left.)
        const left = s.dodgeDur - (s.dodgeRolled ? MOVE.stepDecide : 0)
        this.start('roll', roll, left + 0.22, roll ? (roll.getClip().duration * 0.75) / (left + 0.22) : 1)
      } else {
        // a sidestep: the stance stays on, the hips drop and the feet step quickly, lead foot first
        this.sideT = 0
        this.sideInit[0] = this.sideInit[1] = false
        this.sideDir.set(s.dodgeX, 0, s.dodgeZ)
      }
    } else if (s.dashT >= 0 && !this.overKey.startsWith('dash-')) {
      // The bending dash (8.1). Forward: the jet-flight body, arms thrown back, pushing off behind.
      // Backward: both palms shove forward (the push that throws you back) and hold out while it runs.
      if (s.dashBack) {
        const a = this.action('dash-back', 'Kata_Palm', 0.08, 0.3)
        this.start('dash-back', a, Infinity, 1.6)
      } else this.start('dash-fwd', this.action('dash-fwd', 'Kata_Fly_Jet_Loop', 0, -1, true), Infinity, 1.4)
    } else if (s.cast) {
      // Release a bend as a karate strike: punch, palm, front kick, spinning kick, flying kick, stomp.
      // Sped up so the strike lands as the bend fires.
      const moving = s.grounded && s.speed > MOVE_CAST_SPEED && !s.flying && castOnTheMove(s.cast)
      const name = moving ? this.upperClip(s.cast) : s.cast
      const a = this.action(name, name) ?? this.action('shoot', 'Spell_Simple_Shoot')
      if (a) {
        const scale = castPace(s.cast, s.castLead)
        this.start(`cast-${s.cast}`, a, a.getClip().duration / scale - 0.05, scale)
        this.upperCast = moving && name !== s.cast
        this.warp(a, KATA_HIT[s.cast] ?? -1, LEG_CLIPS.has(s.cast))
      }
    } else if (s.charging && s.comboStep < 0) {
      // Gathering power: a low horse stance on the ground, a tucked circle of the hands in the air.
      const key = s.grounded ? 'Kata_Horse_Loop' : 'Kata_Charge_Air_Loop'
      if (this.overKey !== key) {
        const a = this.action(key, key, 0, -1, true) ?? this.action('charge', 'Spell_Simple_Idle_Loop', 0, -1, true)
        this.start(key, a, Infinity)
      }
    } else if (s.comboStep >= 0 && s.comboStep !== this.lastStep) {
      const cut = CUTS[this.element][s.comboStep]
      const key = `${this.element}-${s.comboStep}-${cut.clip}`
      const a = this.action(key, cut.clip, cut.from, cut.to)
      this.start(key, a, s.comboDur, (cut.to - cut.from) / Math.max(0.1, s.comboDur))
      this.warp(a, cutHit(cut.clip, cut.from, cut.to, KATA_HIT), cut.clip.includes('Kick'))
    } else if (s.comboStep < 0 && s.blocking) {
      if (this.overKey !== 'block') {
        const a = this.action('block', 'Sword_Block', 0, 0.5)
        this.start('block', a, Infinity, 1.6)
      }
    } else if (s.comboStep < 0 && s.flying && !s.dodging) {
      const key = FLY_CLIP[s.flying]
      if (this.overKey !== key && this.overUntil <= 0.05) this.start(key, this.action(key, key, 0, -1, true), Infinity)
    } else if (s.comboStep < 0 && !s.grounded && !s.dodging) {
      if (s.flipped) {
        // the flip the way the stick was pushed: applySpin opens the body and turns it over
        this.start('flip', this.action('flip', 'NinjaJump_Start', 0.2, 0.97), FLIP.time, 1.1)
      } else if (s.jumped || s.doubleJumped) this.start('jump', this.action('jump', 'Jump_Start', 0.35, 1.0), 0.3, 1.6)
      else if (this.overUntil <= 0 && this.overKey !== 'air') this.start('air', this.action('air', 'Jump_Loop', 0, -1, true), Infinity)
    } else if (s.landed && s.comboStep < 0) {
      // A hard landing (a double jump's fall or more) drops into the clip's deep crouch; a soft one is
      // a knee bend (the hips dip on a spring, the legs bend over the planted feet).
      if (s.landKind === 'runout') {
        // Step 48: keep running, a dip in the stride
        this.dipV += 0.6 + (LANDING.runDip / 0.12) * 1.2 * s.landImpact
      } else if (s.landKind === 'heavy' || s.landImpact >= HARD_LANDING) {
        if (s.landKind === 'heavy') this.heavyT = 0
        this.landT = 0.35
        this.start('land', this.action('land', 'Jump_Land', 0, 0.6), this.landT, 1.6)
      } else {
        // the knees take the fall: deeper and longer the faster the fall (land-absorb.ts)
        landOn(this.absorb, s.landImpact * MOVE.hardLandSpeed)
        if (this.overKey === 'jump' || this.overKey === 'air' || this.overKey === 'flip' || this.overKey === 'twist') this.overUntil = 0
      }
    } else if (
      (s.hurt || s.stunned) &&
      !s.staggered &&
      s.comboStep < 0 &&
      !s.blocking &&
      this.hurtT <= 0 &&
      this.overUntil <= 0
    ) {
      // A stun (a blow bounced off a block, the Element Charge's disarm, Lightning, Ice Prison) is shown on the
      // feet: Hit_Knockback is a full fall onto the back, and played here it put both duellists on the ground
      // every time a blow was blocked (Tim 16 Dec: "on the duel mode and the trial both player fall to the
      // ground"). A real knockdown has its own fall and get-up above (`downT`).
      this.hurtT = 0.5
      this.start('hurt', this.action(s.stunned ? 'stun' : 'hurt', s.stunned ? 'Hit_Head' : 'Hit_Chest'), s.stunned ? 0.45 : 0.3, 1.2)
    }
    this.lastStep = s.comboStep

    // Held actions end when their state ends.
    if (this.overKey === 'block' && (!s.blocking || s.comboStep >= 0)) this.overUntil = 0
    if ((this.overKey === 'charge' || this.overKey.startsWith('Kata_Horse') || this.overKey.startsWith('Kata_Charge')) && !s.charging)
      this.overUntil = 0
    if (this.overKey.startsWith('Kata_Fly') && (!s.flying || FLY_CLIP[s.flying] !== this.overKey)) this.overUntil = 0
    if (this.overKey === 'air' && s.grounded) this.overUntil = 0
    if (this.overKey === 'death' && s.alive) this.overUntil = 0
    if (this.overKey === 'down' && !this.downNow) this.overUntil = 0
    if (this.overKey.startsWith('dash-') && s.dashT < 0) this.overUntil = 0
    const bendKey = this.overKey.startsWith('bend-')
    if (bendKey && !this.bendOn) this.overUntil = 0
    // (and it runs on at its own pace while it lets go)
    if (wasBend && !this.bendOn && this.bendA) this.bendA.timeScale = this.bendPace
    const overActive = this.over !== null && this.overUntil > 0
    if (!overActive && this.over && !this.carryOut) this.beginCarry(this.over, null)
    // a spring, not a straight ease: the move comes in and lets go without a kick on the first frame
    const ease = bendKey ? BEND_BLEND : BLEND
    ;[this.overW, this.overWV] = springTo(this.overW, this.overWV, overActive ? 1 : 0, overActive ? ease.inRate : ease.outRate, dt)
    this.overW = Math.max(0, Math.min(1, this.overW))
    if (!overActive && this.overW < 0.02 && this.over) {
      this.over.stop()
      this.over = null
      this.overKey = ''
      this.overW = 0
      this.overWV = 0
    }
    let inShare = 1
    if (this.prevAct) {
      this.prevT += dt
      inShare = handOver(this.prevT, bendKey ? BEND_BLEND.cross : BLEND.cross)
      if (inShare >= 1 || !this.over) {
        this.prevAct.stop()
        this.prevAct = null
        inShare = 1
      } else this.prevAct.setEffectiveWeight(this.overW * this.prevUpper * (1 - inShare))
    }
    this.inShare = inShare
    if (this.over) this.over.setEffectiveWeight(this.overW * (this.upperCast ? UPPER_W : 1) * inShare)
    // Trial 2: an authored move stands without the layers that would fight it (gait, lean, look, idle, foot locks)
    this.bendW = this.bendActs.size === 0 ? 0 : Math.min(1, this.overW * ((this.isBend(this.over) ? inShare : 0) + (this.isBend(this.prevAct) ? 1 - inShare : 0)))

    // Katana: drawn for sword moves and blocking, sheathed a little after (bending is bare-handed).
    if (s.comboStep >= 0 || s.blocking) this.swordT = SWORD_HOLD
    else this.swordT = Math.max(0, this.swordT - dt)
    if (this.sword) {
      const k = s.cast || s.charging || s.flying ? 0 : Math.min(1, this.swordT * 8)
      this.sword.visible = k > 0.01
      this.sword.scale.setScalar((this.sword.userData.baseScale ?? 1) * (0.6 + 0.4 * k))
      if (s.cast || s.charging || s.flying) this.swordT = 0
    }

    // ---- speed-blended locomotion underneath, on one shared stride clock ----
    // sidestep: still in its stance on the ground (no run cycle)
    if (this.sideT >= 0) {
      this.sideT += dt
      // (held until the leftover speed is gone, so no run cycle flickers in)
      if ((!s.dodging && s.speed <= STAND_SPEED) || this.sideT > 0.6 || s.dodgeRoll || s.dodgeAir || !s.grounded || !s.alive) this.sideT = -1
    }
    // the stride reads the body's speed a little behind (run-feel.ts `strideSpeed`): a stop winds down over a step
    this.strideV = strideSpeed(this.strideV, s.grounded && this.sideT < 0 && s.alive ? s.speed : 0, dt)
    if (!s.grounded || this.sideT >= 0 || !s.alive || s.dodging) this.strideV = s.grounded && this.sideT < 0 && s.alive ? s.speed : 0
    const v = this.strideV
    const w = [0, 0, 0, 0]
    let lo = 0
    let u = 0
    if (v > LOCO[1].speed * 0.15) {
      let i = 1
      while (i < LOCO.length - 1 && v > LOCO[i].speed) i++
      lo = i - 1
      u = Math.min(1, Math.max(0, (v - LOCO[lo].speed) / (LOCO[i].speed - LOCO[lo].speed)))
      w[lo] = 1 - u
      w[i] = u
    } else w[0] = 1
    // Stride length grows with speed, so the clock runs at speed / (blended clip speed) per (blended
    // clip length): feet stay planted instead of skating at in-between speeds.
    const a0 = this.base[Math.max(1, lo)]
    const a1 = this.base[Math.max(1, lo + 1)] ?? a0
    if (v > 0.05 && a0 && a1) {
      const m0 = Math.max(1, lo)
      const m1 = Math.min(LOCO.length - 1, Math.max(1, lo + 1))
      const uu = lo === 0 ? 1 : u
      const ref = LOCO[m0].ground * (1 - uu) + LOCO[m1].ground * uu
      const len = a0.getClip().duration * (1 - uu) + a1.getClip().duration * uu
      const rate = Math.min(GAIT_RATE[1], Math.max(GAIT_RATE[0], v / ref))
      // (a backpedal runs the stride clock backward: Step 38)
      this.gait = (((this.gait + ((s.backpedal ? -1 : 1) * dt * rate) / len) % 1) + 1) % 1
    }
    // a cast on the move leaves the legs to the run
    const baseW = this.upperCast ? 1 : 1 - this.overW
    // idle rules (2.3): the guard relaxes after a calm spell; breathing, weight shift, glances
    const standing = s.alive && s.grounded && s.speed <= STAND_SPEED && !s.dodging && !s.flying && this.overW < 0.5
    const busy = s.comboStep >= 0 || s.blocking || s.hurt || s.stunned || s.charging || !!s.cast || this.overW >= 0.5
    const fighting = s.comboStep >= 0 || !!s.cast || s.charging || this.overKey.startsWith('cast-') || this.bendOn
    this.exert = stepExertion(this.exert, dt, { speed: s.speed, grounded: s.grounded && !s.flying, fighting, hurt: s.hurt || s.stunned || s.staggered })
    stepIdle(this.idle, dt, { standing, busy, foeDist: s.foeDist, rate: breathRate(this.exert) * this.me.breath })
    const relax = this.relaxAct ? this.idle.relax * RELAX_DEPTH : 0
    this.relaxAct?.setEffectiveWeight(w[0] * baseW * relax)
    this.standK = w[0] * baseW * (1 - relax)
    this.base.forEach((a, i) => {
      a.setEffectiveWeight(w[i] * baseW * (i === 0 ? 1 - relax : 1))
      if (i === 0) a.timeScale = 1
      else {
        a.timeScale = 0
        a.time = ((this.gait + LOCO[i].phase) % 1) * a.getClip().duration
      }
    })
    const pelvis = this.idleBones.pelvis
    if (this.procDirty) {
      this.procBones.forEach((b, i) => b.quaternion.copy(this.procSaved[i]))
      pelvis?.position.copy(this.pelvisSaved)
    }
    this.stepWarp(dt, s)
    this.mixer.update(dt)
    this.procBones.forEach((b, i) => this.procSaved[i].copy(b.quaternion))
    if (pelvis) this.pelvisSaved.copy(pelvis.position)
    this.procDirty = true
    this.applyCarry(dt, s)
    // realism pass: a calmer, longer-backed run (run-feel.ts); the feet stay where the clip put them
    if (!this.lite) this.applyGait(dt, s, w[2], w[3])
    this.applyLook(dt, s)
    this.applyManner(dt, s)
    this.applyLean(dt, s)
    this.carryStride(s)
    this.applyIdle(dt, standing, s)
    this.applyJump(dt, s)
    if (!this.lite) this.applySettle()
    this.applySway(dt, s)
    if (this.trialGait) this.applyElementGait(dt, s)
    this.applyGuard(dt, s)
    // drawn at the crowd level (step 3): the touches too small to see that far off are skipped
    if (!this.lite) this.rollToes(s)
    if (!this.lite) this.plantFeet(dt, s)
    this.applySpin(dt, s)
    if (this.lite) return
    this.steadyHead(dt, s)
    this.leadHead(dt, s)
    this.poseHands(dt, s)
    if (this.hang.length > 0) {
      this.root.updateMatrixWorld(true)
      this.airflow(s, dt)
      for (const sp of this.hang) sp.update(dt, this.air)
    }
    this.glowEmblem(dt, s)
    if (this.face) {
      const casting = (this.overKey.startsWith('cast-') || this.bendOn) && this.overUntil > 0
      this.face.update(dt, s, this.look, casting, glanceLead(this.idle) * this.standW, this.exert)
    }
  }

  private lastShift = 0

  /** Once, after reactions and stances. Both animators rebuild the uncorrected
   * root every tick. Only the visual child moves, never the physics or camera. */
  groundBoots(dt: number, s: CaptainState): void {
    if (!s.alive || this.lite || this.soles.length !== 2 || s.downT >= 0) return
    const root = this.root
    root.updateMatrixWorld(true)
    const ground = s.groundAt ?? (() => s.baseY)
    const left = soleLow(this.soles[0], ground)
    const right = soleLow(this.soles[1], ground)
    const graph = this.motion?.body.graph
    const onFoot = s.grounded && !this.flipping && !s.flying && !s.dodging && !s.sliding && s.height <= 0.001 &&
      (graph ? graph.lift <= 0 && /^(idle|loco|start|stop|pivot|land|guard|guard:loco)$/.test(graph.state) : !this.bendOn)
    const shift = soleShift(left, right, onFoot, this.lastShift, dt)
    this.lastShift = shift
    root.position.y += shift / (root.parent?.matrixWorld.elements[5] || 1)
    root.updateMatrixWorld(true)
  }

  /** The boot bones (left, right), for contact shadows (realism pass). */
  feet(): THREE.Object3D[] {
    return this.legs.map((l) => l.foot)
  }

  /** Both boots' ankle and ball joints, and what of the body meets the ground when it is down (bone, radius in m). */
  touching(): Touching {
    if (!this.touch) {
      const bone = (n: string): THREE.Object3D | null => this.root.getObjectByName(n) ?? null
      const boots = ['l', 'r'].flatMap((s) => {
        const foot = bone(`foot_${s}`)
        const ball = bone(`ball_${s}`)
        return foot && ball ? [{ foot, ball }] : []
      })
      const parts = (['pelvis:0.17', 'spine_03:0.19', 'Head:0.13', 'hand_l:0.07', 'hand_r:0.07'] as const).flatMap((p) => {
        const [n, r] = p.split(':')
        const b = bone(n)
        return b ? [{ bone: b, r: Number(r) }] : []
      })
      this.touch = { boots, parts }
    }
    return this.touch
  }
  private touch: Touching | null = null

  /** Where a foot (0, 1) or a hand (2, 3) is now, a little past the joint; false: there is none. */
  limbEnd(i: number, out: THREE.Vector3): boolean {
    if (!this.limbs) {
      const bone = (n: string): THREE.Object3D | null => this.root.getObjectByName(n) ?? null
      this.limbs = [['foot_l', 'calf_l'], ['foot_r', 'calf_r'], ['hand_l', 'lowerarm_l'], ['hand_r', 'lowerarm_r']].map(([end, from]) => [bone(end), bone(from)])
    }
    const [end, from] = this.limbs[i] ?? []
    if (!end || !from) return false
    end.updateWorldMatrix(true, false)
    out.setFromMatrixPosition(end.matrixWorld)
    _v.setFromMatrixPosition(from.matrixWorld)
    out.addScaledVector(_v.subVectors(out, _v), 0.3)
    return true
  }
  private limbs: (THREE.Object3D | null)[][] | null = null

  /** The kicking foot's world position (the higher one), false unless one is raised 15 cm above the other. */
  kickFoot(out: THREE.Vector3, knee?: THREE.Vector3): boolean {
    if (this.legs.length < 2) return false
    const a = this.legs[0].foot.getWorldPosition(KICK_A)
    const b = this.legs[1].foot.getWorldPosition(KICK_B)
    if (Math.abs(a.y - b.y) < 0.15) return false
    const up = a.y > b.y ? 0 : 1
    out.copy(up ? b : a)
    if (knee) this.legs[up].calf.getWorldPosition(knee)
    return true
  }

  // Fists (MASTER_PLAN 8.1): the forearm bones, found on first use.
  private forearms: { hand: THREE.Object3D; fore: THREE.Object3D }[] | null = null

  /**
   * World position of a fist's knuckles (`fist`) and of its elbow (`elbow`), for side 'l' or 'r'.
   * The knuckles sit past the wrist along the forearm (a third of its length). False without bones.
   */
  fist(side: 'l' | 'r', fist: THREE.Vector3, elbow: THREE.Vector3): boolean {
    if (!this.forearms) {
      this.forearms = []
      for (const sd of ['l', 'r']) {
        const hand = this.root.getObjectByName(`hand_${sd}`)
        const fore = this.root.getObjectByName(`lowerarm_${sd}`)
        if (hand && fore) this.forearms.push({ hand, fore })
      }
    }
    const arm = this.forearms[side === 'l' ? 0 : 1]
    if (!arm) return false
    arm.hand.updateWorldMatrix(true, false)
    fist.setFromMatrixPosition(arm.hand.matrixWorld)
    elbow.setFromMatrixPosition(arm.fore.matrixWorld)
    fist.addScaledVector(_v.subVectors(fist, elbow), 0.33)
    return true
  }

  // Ember glow in the medallion's engraving while charging, a flare as the bend is released.
  /** The Harmonist's medallion colour (9.5), or null for the element's own glow. */
  stance: number | null = null

  private glowEmblem(dt: number, s: CaptainState): void {
    if (this.emblems.length === 0) return
    const want = s.charging || s.awakened ? 1 : (this.overKey.startsWith('cast-') || this.bendOn) && this.overUntil > 0 ? 1.6 : 0
    this.glow += (want - this.glow) * (1 - Math.exp(-(want > this.glow ? 8 : 3) * dt))
    this.glowT += dt
    // the Harmonist's medallion (9.5) always glows faintly in the colour of the element in use
    const base = this.stance === null ? 0 : 0.55
    if (this.glow < 0.005 && this.emblems[0].emissiveIntensity === base) return
    // a slow breathing pulse, with a little flicker for fire
    const flick = this.element === 'fire' ? 0.12 * Math.sin(this.glowT * 23) * Math.sin(this.glowT * 7.3) : 0
    const k = this.glow * (0.8 + 0.2 * Math.sin(this.glowT * 4.2) + flick)
    for (const m of this.emblems) {
      m.emissive.setHex(this.stance ?? EMBLEM_GLOW[this.element])
      m.emissiveIntensity = Math.max(base, this.glow < 0.005 ? 0 : 1.8 * k)
    }
  }

  // Fingers: grip the katana, make a fist for punches, open the palm for palm strikes and bending.
  private poseHands(dt: number, s: CaptainState): void {
    if (this.hands.length === 0) return
    // a bend's kata, or the punch / palm / kick of the combo hit playing (8.1)
    const kata =
      (this.overKey.startsWith('cast-') || this.bendOn) && this.overUntil > 0
        ? this.overKey.slice(5) // 'cast-' or 'bend-'
        : s.comboStep >= 0
          ? CUTS[this.element][s.comboStep].clip
          : this.overKey === 'dash-back'
            ? 'Kata_Palm'
            : ''
    const pick = pickHandShapes({
      alive: s.alive,
      swordDrawn: !!this.sword?.visible,
      kata,
      charging: s.charging,
      grounded: s.grounded,
      flying: s.flying,
      speed: s.speed,
      blocking: s.blocking,
    })
    // Fingers close fast (a fist forms in ~0.06 s) and open a little slower.
    const k = 1 - Math.exp(-22 * dt)
    for (const h of this.hands) h.update(h.side === 'r' ? pick.right : pick.left, k)
    if (this.bendW > 0 || this.bendStance) this.clipFingers()
  }

  // Trial 2: the bending clips are made with their own fingers and keep them. They are read from the clips' curves,
  // not from the bones: the hand rig has just written over what the mixer put there.
  private clipFingers(): void {
    const now = this.isBend(this.over) ? this.overW * this.inShare : 0
    const was = this.isBend(this.prevAct) ? this.overW * (1 - this.inShare) : 0
    // laid one over the other, each by its share of what is still open, so the shares come out as the mixer's
    if (this.bendStance) this.layFingers(this.base[0], this.standK / Math.max(1e-3, 1 - now - was))
    if (was > 0) this.layFingers(this.prevAct!, was / Math.max(1e-3, 1 - now))
    if (now > 0) this.layFingers(this.over!, now)
  }

  private layFingers(a: THREE.AnimationAction, k: number): void {
    if (k < 0.002) return
    const clip = a.getClip()
    let curves = this.fingers.get(clip)
    if (!curves) {
      curves = []
      for (const t of clip.tracks) {
        const [name, prop] = t.name.split('.')
        const bone = prop === 'quaternion' && FINGER_BONE.test(name) ? this.root.getObjectByName(name) : null
        if (bone) curves.push({ bone, at: t.createInterpolant() })
      }
      this.fingers.set(clip, curves)
    }
    for (const c of curves) {
      const v = c.at.evaluate(a.time)
      c.bone.quaternion.slerp(_q.set(v[0], v[1], v[2], v[3]), Math.min(1, k))
    }
  }

  // Head and upper body turn toward where the player is looking (eased, limited), less during actions.
  // ---- locomotion layer (MASTER_PLAN 2.1) ----

  // Upper body leans into speeding up (back when braking) and into turns, like a runner: up to about
  // 8 degrees. Acceleration comes from the speed's change, the turn from the root's facing.
  // Realism pass (run-feel.ts): how much of the run corrections is on, the hips' middle height, the spine bones.
  private gaitW = 0
  private hipMean = -1
  private gaitSpine: { bone: THREE.Object3D; share: number }[] | null = null
  private gaitTwist: THREE.Object3D[] | null = null

  // The run's body, toes to neck (realism pass): the hips rise and fall less and sit higher at each footfall
  // (the legs are re-solved to the ankles the clip chose, so the stride and footfalls are unchanged), the
  // shoulders turn less against the hips, and the sprint's chest is lifted out of its hunch.
  private applyGait(dt: number, s: CaptainState, jogW: number, sprintW: number): void {
    const moving = s.alive && s.grounded && !s.dodging && !s.flying && this.sideT < 0
    const legsFree = this.upperCast ? 1 : 1 - this.overW
    const want = moving ? gaitWeight(this.strideV) * legsFree : 0
    this.gaitW += (want - this.gaitW) * (1 - Math.exp(-8 * dt))
    if (this.bendW > 0) this.gaitW = Math.min(this.gaitW, 1 - this.bendW)
    const pelvis = this.idleBones.pelvis
    if (!pelvis?.parent || this.legs.length < 2) return
    const base = this.root.parent ?? this.root
    base.getWorldPosition(_a)
    pelvis.getWorldPosition(_b)
    const h = _b.y - _a.y
    if (this.hipMean < 0 || this.gaitW < 0.01) this.hipMean = h
    this.hipMean = followMean(this.hipMean, h, dt)
    if (this.gaitW < 0.01) return
    // ---- hips ----
    let shift = hipShift(h, this.hipMean, this.gaitW)
    if (shift > 0) {
      for (const l of this.legs) {
        const H = l.thigh.getWorldPosition(_c)
        const K = l.calf.getWorldPosition(_d)
        const len = H.distanceTo(K) + K.distanceTo(l.foot.getWorldPosition(_v))
        l.foot.getWorldPosition(_v)
        shift = Math.min(shift, Math.max(0, maxRise(H.x, H.y, H.z, _v.x, _v.y, _v.z, len)))
      }
    }
    if (Math.abs(shift) > 0.002) {
      const ankles = this.legs.map((l) => l.foot.getWorldPosition(new THREE.Vector3()))
      _b.y += shift
      pelvis.parent.worldToLocal(_b)
      pelvis.position.copy(_b)
      pelvis.updateMatrixWorld(true)
      this.legs.forEach((l, i) => this.legIK(l, ankles[i]))
    }
    // ---- waist and chest ----
    if (!this.gaitSpine) {
      this.gaitSpine = []
      for (const [name, share] of RUN_FEEL.spine) {
        const b = this.root.getObjectByName(name)
        if (b) this.gaitSpine.push({ bone: b, share })
      }
      const tw = ['clavicle_l', 'clavicle_r', 'thigh_l', 'thigh_r'].map((n) => this.root.getObjectByName(n))
      this.gaitTwist = tw.every((b) => b) ? (tw as THREE.Object3D[]) : []
    }
    if (this.gaitSpine.length === 0 || !this.gaitTwist || this.gaitTwist.length < 4) return
    const [cl, cr, tl, tr] = this.gaitTwist
    cl.getWorldPosition(_a)
    cr.getWorldPosition(_b)
    const shoulders = Math.atan2(_b.z - _a.z, _b.x - _a.x)
    tl.getWorldPosition(_a)
    tr.getWorldPosition(_b)
    const hips = Math.atan2(_b.z - _a.z, _b.x - _a.x)
    // atan2(z, x) turns the other way from a turn about +y
    const turn = -untwist(wrapAngle(shoulders - hips), this.gaitW)
    const lift = chestLift(jogW, sprintW) * this.gaitW * legsFree
    this.root.getWorldQuaternion(_q)
    const left = _e.set(1, 0, 0).applyQuaternion(_q)
    // the shoulders' side-to-side rock: left clavicle above the right is a roll toward the right
    cl.getWorldPosition(_a)
    cr.getWorldPosition(_b)
    const across = (_a.x - _b.x) * left.x + (_a.z - _b.z) * left.z
    const roll = unroll(Math.atan2(_a.y - _b.y, Math.max(0.05, Math.abs(across))), this.gaitW)
    const fwd = _d.set(0, 0, 1).applyQuaternion(_q)
    for (const { bone, share } of this.gaitSpine) {
      if (!bone.parent) continue
      bone.parent.getWorldQuaternion(_q2).invert()
      _v.copy(UP).applyQuaternion(_q2).normalize()
      bone.quaternion.premultiply(_e2q.setFromAxisAngle(_v, turn * share))
      if (lift > 1e-4) {
        _v.copy(left).applyQuaternion(_q2).normalize()
        bone.quaternion.premultiply(_e2q.setFromAxisAngle(_v, -lift * share))
      }
      // a turn about forward raises the left side (+x)
      if (Math.abs(roll) > 1e-4) {
        _v.copy(fwd).applyQuaternion(_q2).normalize()
        bone.quaternion.premultiply(_e2q.setFromAxisAngle(_v, roll * share))
      }
    }
  }

  // Toe roll (realism pass 3, run-feel.ts `TOE`): the clips never bend the ball of the foot, so a boot pushing
  // off pitched down whole and its toes dug in. With the toe tip near the ground the toes are bent up to
  // lie level: the foot hinges at the ball, the heel rises. Before plantFeet, which then finds the boot's
  // lowest point on the flattened toes.
  private toes: { ball: THREE.Object3D; tip: THREE.Object3D }[] | null = null

  private rollToes(s: CaptainState): void {
    if (!this.toes) {
      this.toes = []
      for (const side of ['l', 'r']) {
        const ball = this.root.getObjectByName(`ball_${side}`)
        const tip = this.root.getObjectByName(`ball_leaf_${side}`)
        if (ball && tip) this.toes.push({ ball, tip })
      }
    }
    if (!s.alive || !s.grounded || s.flying || this.toes.length === 0) return
    const gy = s.groundAt ?? (() => s.baseY)
    for (const { ball, tip } of this.toes) {
      if (!ball.parent) continue
      ball.updateWorldMatrix(true, true)
      ball.getWorldPosition(_a)
      tip.getWorldPosition(_b)
      _c.subVectors(_b, _a)
      const flat = Math.hypot(_c.x, _c.z)
      if (flat < 1e-4) continue
      const lift = toeLift(Math.atan2(-_c.y, flat), _b.y - gy(_b.x, _b.z))
      if (lift < 1e-3) continue
      // about the horizontal axis across the toes: a positive turn raises the tip
      _v.set(_c.x, 0, _c.z).normalize()
      _d.set(-_v.z, 0, _v.x)
      ball.getWorldQuaternion(_q)
      _q.premultiply(_e2q.setFromAxisAngle(_d, lift))
      ball.parent.getWorldQuaternion(_q2).invert()
      ball.quaternion.copy(_q2.multiply(_q))
    }
  }

  private applyLean(dt: number, s: CaptainState): void {
    if (this.leanBones.length === 0 || dt <= 0) return
    this.root.getWorldQuaternion(_q)
    _v.set(0, 0, 1).applyQuaternion(_q)
    const yaw = Math.atan2(_v.x, _v.z)
    const rawTurn = this.prevYaw === null ? 0 : Math.atan2(Math.sin(yaw - this.prevYaw), Math.cos(yaw - this.prevYaw)) / dt
    const rawAcc = this.prevSpeed < 0 ? 0 : (s.speed - this.prevSpeed) / dt
    this.prevYaw = yaw
    this.prevSpeed = s.speed
    // smooth the raw signals (they arrive in steps from the game's own steering)
    this.turnRate += (Math.max(-8, Math.min(8, rawTurn)) - this.turnRate) * (1 - Math.exp(-8 * dt))
    this.accel += (Math.max(-40, Math.min(40, rawAcc)) - this.accel) * (1 - Math.exp(-8 * dt))
    const on = s.alive && s.grounded && !s.dodging && !s.flying ? 1 - this.overW : 0
    // forward: leaning in to start, about 7 degrees at 12 m/s2
    // stopping: the body's momentum pitches it forward over the planted feet, then it settles back a
    // little past upright (a damped spring driven by the braking)
    const brake = on * Math.max(0, -this.accel)
    this.settleV += (-SETTLE_K * this.settle - SETTLE_C * this.settleV + brake * SETTLE_GAIN) * dt
    this.settle += this.settleV * dt
    const f = on * LEAN_MAX * Math.tanh(Math.max(0, this.accel) / 12)
    // into the turn: the sideways (centripetal) acceleration is turn rate x speed
    const side = on * LEAN_MAX * Math.tanh((this.turnRate * s.speed) / 15)
    this.leanF += (f - this.leanF) * (1 - Math.exp(-6 * dt))
    this.leanS += (side - this.leanS) * (1 - Math.exp(-6 * dt))
    if (this.bendW > 0) {
      // (a bending move is posed as it was made: whatever lean is left goes as the move comes in)
      this.leanF *= 1 - this.bendW
      this.leanS *= 1 - this.bendW
      this.settle *= 1 - this.bendW
      this.settleV *= 1 - this.bendW
    }
    // the stop spring is added after the smoothing, so its forward-then-back stays crisp
    const fwdLean = this.leanF + Math.max(-LEAN_MAX * 0.5, Math.min(LEAN_MAX, this.settle))
    this.leanTotal = fwdLean
    if (Math.abs(fwdLean) + Math.abs(this.leanS) < 0.002) return
    // (no whole-skeleton refresh: the getWorld* reads below refresh their own parents; smoothness pass)
    // body axes in the world: left (+x of a figure facing +z) tips the head forward, forward tips it sideways
    const left = _a.set(1, 0, 0).applyQuaternion(_q)
    const fwd = _b.set(0, 0, 1).applyQuaternion(_q)
    for (const { bone, share } of this.leanBones) {
      if (!bone.parent) continue
      bone.parent.getWorldQuaternion(_q2).invert()
      _c.copy(left).applyQuaternion(_q2)
      _d.copy(fwd).applyQuaternion(_q2)
      // turning left (+turn) leans left: about forward by a negative angle
      bone.quaternion.premultiply(_e2q.setFromAxisAngle(_c, fwdLean * share))
      bone.quaternion.premultiply(_e2q.setFromAxisAngle(_d, -this.leanS * share))
      bone.updateMatrixWorld(true)
    }
  }

  private findIdleBones(root: THREE.Object3D): THREE.Object3D[] {
    const out: THREE.Object3D[] = []
    for (const name of Object.keys(this.idleBones) as (keyof typeof this.idleBones)[]) {
      const b = root.getObjectByName(name) ?? null
      this.idleBones[name] = b
      if (b) out.push(b)
    }
    return out
  }

  // Turn a bone about a world axis (through its own joint).
  private turnWorld(bone: THREE.Object3D | null, axis: THREE.Vector3, angle: number): void {
    if (!bone?.parent || Math.abs(angle) < 1e-5) return
    bone.parent.getWorldQuaternion(_q2).invert()
    _c.copy(axis).applyQuaternion(_q2)
    bone.quaternion.premultiply(_e2q.setFromAxisAngle(_c, angle))
    // no matrix update here: getWorldQuaternion refreshes the parents on demand, and plantFeet
    // refreshes the whole skeleton once
  }

  // A living stance (MASTER_PLAN 2.3), on top of the stance clip while standing still: the chest lifts
  // and the shoulders rise with each breath, the hips move over one foot then the other (the planted
  // feet stay put, the legs bend to follow), the guard hands and sword tip wander a little and the head
  // now and then glances around. Rules and timing in idle.ts.
  private applyIdle(dt: number, standing: boolean, s: CaptainState): void {
    this.standW += ((standing ? 1 - this.overW : 0) - this.standW) * (1 - Math.exp(-5 * dt))
    if (this.bendW > 0) this.standW = Math.min(this.standW, 1 - this.bendW)
    const k = this.standW
    // winded on the move: part of the quick, deep breath still shows over the run (life-motion.ts)
    const onFoot = s.alive && s.grounded && !s.flying && !s.dodging ? 1 - this.overW : 0
    const windWant = LIFE.breath.moving * Math.min(1, this.exert * 2) * onFoot
    this.windW += (windWant - this.windW) * (1 - Math.exp(-3 * dt))
    if (this.bendW > 0) this.windW = Math.min(this.windW, 1 - this.bendW)
    const kb = Math.max(k, this.windW)
    if (kb < 0.01) return
    const st = this.idle
    const b = this.idleBones
    // (no whole-skeleton refresh: the getWorld* reads below refresh their own parents; smoothness pass)
    this.root.getWorldQuaternion(_q)
    const left = _a.set(1, 0, 0).applyQuaternion(_q)
    const fwd = _b.set(0, 0, 1).applyQuaternion(_q)
    // weight shift: hips toward the loaded foot, the free hip dropping a little, the spine upright
    if (b.pelvis?.parent && k >= 0.01) {
      // (and the slow sway of a body that never stands quite still)
      const [swayF0, swayS0] = postureSway(st.t, this.swaySeed)
      const swayF = swayF0 * this.me.sway
      const swayS = swayS0 * this.me.sway
      b.pelvis.getWorldPosition(_d).addScaledVector(left, (st.shift + swayS) * k).addScaledVector(fwd, swayF * k)
      b.pelvis.position.copy(b.pelvis.parent.worldToLocal(_d))
      const roll = st.shift * SHIFT_ROLL * k
      this.turnWorld(b.pelvis, fwd, roll)
      this.turnWorld(b.spine_01, fwd, -roll)
    }
    // winded, standing: the spine folds forward a little, the head comes back up to keep the eyes level
    const hunch = windedHunch(this.exert) * k
    if (hunch > 0.001) {
      this.turnWorld(b.spine_01, left, hunch * 0.45)
      this.turnWorld(b.spine_03, left, hunch * 0.55)
      this.turnWorld(b.neck_01, left, -hunch * LIFE.breath.headBack)
    }
    // breathing (deeper in the fighting stance; quicker and deeper still when winded, the shoulders heaving)
    const br = st.breath * kb * (1 - 0.25 * st.relax) * breathDepth(this.exert)
    const heave = 1 + 0.3 * this.exert
    this.turnWorld(b.spine_03, left, -BREATH_CHEST * br)
    this.turnWorld(b.clavicle_l, fwd, BREATH_SHOULDER * br * heave)
    this.turnWorld(b.clavicle_r, fwd, -BREATH_SHOULDER * br * heave)
    if (k < 0.01) return
    // guard hands and sword tip wander
    this.turnWorld(b.hand_r, UP, st.tipYaw * k)
    this.turnWorld(b.hand_r, left, st.tipPitch * k)
    this.turnWorld(b.hand_l, UP, -st.tipPitch * 0.7 * k)
    this.turnWorld(b.hand_l, left, st.tipYaw * 0.7 * k)
    // a glance: the neck takes a third, the head the rest
    if (st.glanceYaw !== 0 || st.glancePitch !== 0) {
      this.turnWorld(b.neck_01, UP, st.glanceYaw * 0.35 * k)
      this.turnWorld(b.Head, UP, st.glanceYaw * 0.65 * k)
      this.turnWorld(b.Head, left, -st.glancePitch * k)
    }
  }

  /** The pelvis's place (its parent's space) in a clip at a time, or null when the clip does not move it. */
  private pelvisIn(clip: THREE.AnimationClip, time: number, out: THREE.Vector3): THREE.Vector3 | null {
    let it = this.pelvisTracks.get(clip)
    if (it === undefined) {
      const name = this.idleBones.pelvis?.name
      const tr = name ? clip.tracks.find((t) => t.name === `${name}.position`) : undefined
      it = tr ? tr.createInterpolant() : null
      this.pelvisTracks.set(clip, it)
    }
    if (!it) return null
    const v = it.evaluate(Math.max(0, Math.min(clip.duration, time)))
    return out.set(v[0], v[1], v[2])
  }

  /** A strike or cast is handing over to `to` (null: fading back to the run / stance): carry its forward step. */
  private beginCarry(from: THREE.AnimationAction | null, to: THREE.AnimationAction | null): void {
    // whatever is carried now becomes the base, so nothing jumps
    this.carryBase.copy(this.carryNow)
    this.carryD.set(0, 0)
    this.carryG = this.carryNow.lengthSq() > 1e-8 ? 1 : 0
    this.carryGV = 0
    this.carryOut = to === null
    const pelvis = this.idleBones.pelvis
    const key = this.overKey
    const strike = key.startsWith('cast-') || key.startsWith(`${this.element}-`)
    if (!from || !pelvis?.parent || !strike || this.upperCast || this.overW < 0.3) return
    const clip = from.getClip()
    const now = this.pelvisIn(clip, from.time, _a)
    const next = to ? this.pelvisIn(to.getClip(), 0, _b) : this.pelvisIn(clip, 0, _b)
    if (!now || !next) return
    // into the body's frame (x sideways, z forward)
    pelvis.parent.localToWorld(now)
    pelvis.parent.localToWorld(next)
    this.root.worldToLocal(now)
    this.root.worldToLocal(next)
    const [x, z] = carryStep((now.x - next.x) * this.overW, (now.z - next.z) * this.overW)
    if (x === 0 && z === 0) return
    this.carryD.set(x, z)
    this.carryG = 1
  }

  /** Move the hips (and the body on them) by the carried step; the feet are planted afterwards as ever. */
  private applyCarry(dt: number, s: CaptainState): void {
    if (this.carryG <= 0) {
      this.carryNow.set(0, 0)
      return
    }
    ;[this.carryG, this.carryGV] = springTo(this.carryG, this.carryGV, 0, CARRY.rate, dt)
    const share = this.carryOut ? 1 - this.overW : this.inShare
    const grounded = s.alive && s.grounded && !s.flying ? 1 : 0
    if (this.carryG < 0.003 || !grounded) {
      this.carryG = 0
      this.carryNow.set(0, 0)
      return
    }
    this.carryNow.set(this.carryBase.x + this.carryD.x * share, this.carryBase.y + this.carryD.y * share).multiplyScalar(this.carryG)
    const pelvis = this.idleBones.pelvis
    if (!pelvis?.parent) return
    // body frame -> world -> the pelvis's parent space
    _a.set(0, 0, 0)
    _b.set(this.carryNow.x, 0, this.carryNow.y)
    this.root.localToWorld(_a)
    this.root.localToWorld(_b)
    pelvis.parent.worldToLocal(_a)
    pelvis.parent.worldToLocal(_b)
    pelvis.position.add(_b.sub(_a))
  }

  /** Fluid strikes (attack-flow.ts): re-time this strike clip round its strike (`hit` seconds into it; -1 = none). */
  private warp(a: THREE.AnimationAction | null, hit: number, leg: boolean): void {
    if (!a || hit <= 0) return
    const len = a.getClip().duration
    const h = hit / len
    if (h <= FLOW.hitShare[0] || h >= FLOW.hitShare[1]) return
    this.warpA = a
    this.warpT = 0
    this.warpRate = a.timeScale
    this.warpLen = len
    this.warpHit = hit
    this.warpLeg = leg
    this.struck = false
    a.timeScale = 0
    a.time = 0
  }

  /** Hand a re-timed clip back to the mixer's own even clock (it keeps moving while it fades out). */
  private unwarp(): void {
    if (!this.warpA) return
    this.warpA.timeScale = this.warpRate
    this.warpA = null
  }

  private stepWarp(dt: number, s: CaptainState): void {
    if (this.settleT >= 0) {
      this.settleT += dt
      if (this.settleT > FLOW.leanRise + FLOW.leanFade) this.settleT = -1
    }
    const a = this.warpA
    if (!a) return
    if (this.over !== a || this.overUntil <= 0) {
      this.unwarp()
      return
    }
    this.warpT = Math.min(this.warpLen, this.warpT + dt * this.warpRate)
    a.time = this.warpLen * strikeWarp(this.warpT / this.warpLen, this.warpHit / this.warpLen)
    if (!this.struck && this.warpT >= this.warpHit) {
      // the weight goes into the blow: the hips sink on the landing-dip spring, the chest follows through
      this.struck = true
      if (s.grounded && !s.flying) this.dipV += this.warpLeg ? FLOW.legDip : FLOW.dip
      this.settleT = 0
    }
  }

  /** A blow bends the spine above the planted feet and whips the head after it (hit-sway.ts). */
  private applySway(dt: number, s: CaptainState): void {
    const w = this.sway
    if (!s.alive || this.downNow) {
      if (!swayResting(w)) this.sway = makeSway()
      return
    }
    stepSway(w, dt)
    if (swayResting(w)) return
    const b = this.idleBones
    if (!this.spine02) this.spine02 = this.root.getObjectByName('spine_02') ?? null
    this.root.getWorldQuaternion(_q)
    const left = _a.set(1, 0, 0).applyQuaternion(_q)
    const fwd = _b.set(0, 0, 1).applyQuaternion(_q)
    // the hips give a little the other way (the chest goes back, the hips forward); the feet are planted after
    const pelvis = b.pelvis
    if (pelvis?.parent && !this.lite) {
      const back = -w.pitch.t * HIT_SWAY.hips
      const side = w.roll.t * HIT_SWAY.hips // the chest tips right: the hips go left (+x)
      pelvis.getWorldPosition(_c)
      _e.copy(_c).addScaledVector(fwd, back).addScaledVector(left, side)
      pelvis.parent.worldToLocal(_c)
      pelvis.parent.worldToLocal(_e)
      pelvis.position.add(_e.sub(_c))
    }
    const bones = [b.spine_01, this.spine02, b.spine_03]
    bones.forEach((bone, i) => {
      const k = HIT_SWAY.spine[i]
      this.turnWorld(bone, left, w.pitch.t * k)
      this.turnWorld(bone, fwd, w.roll.t * k)
      this.turnWorld(bone, UP, w.twist.t * k)
    })
    // the head rides the chest, then whips past it
    const hp = headExtra(w.pitch)
    const hr = headExtra(w.roll)
    const ht = headExtra(w.twist)
    this.turnWorld(b.neck_01, left, hp * 0.4)
    this.turnWorld(b.Head, left, hp * 0.6)
    this.turnWorld(b.neck_01, fwd, hr * 0.5)
    this.turnWorld(b.Head, fwd, hr * 0.5)
    this.turnWorld(b.Head, UP, ht)
  }

  /** The chest following the strike through (attack-flow.ts `settleAt`). */
  private applySettle(): void {
    const k = this.settleT < 0 ? 0 : settleAt(this.settleT) * this.overW
    if (k < 0.01) return
    this.root.getWorldQuaternion(_q)
    const left = _a.set(1, 0, 0).applyQuaternion(_q)
    this.turnWorld(this.idleBones.spine_03, left, FLOW.lean * k)
  }

  // Jumps (MASTER_PLAN 2.4). The crouch: hips drop, the body folds forward a little and the arms go
  // back; at push-off the arms swing forward and up. A soft landing dips the hips on a spring. The legs
  // bend by themselves: plantFeet keeps the feet on the ground under the lowered hips.
  private applyJump(dt: number, s: CaptainState): void {
    if (s.jumped) this.armT = 0
    else if (this.armT >= 0) this.armT += dt
    if (this.armT > 0.6 || !s.alive) this.armT = -1
    this.crouchK += ((s.crouching && s.alive ? 1 : 0) - this.crouchK) * (1 - Math.exp(-(s.crouching ? 45 : 25) * dt))
    if (!s.grounded || !s.alive) {
      this.dip = this.dipV = 0
      this.absorb.t = -1
    } else {
      stepAbsorb(this.absorb, dt)
      this.dipV += (-DIP_K * this.dip - DIP_C * this.dipV) * dt
      this.dip += this.dipV * dt
    }
    const side = this.sideT >= 0 ? SIDESTEP_DIP * Math.sin(Math.PI * Math.min(1, this.sideT / MOVE.stepTime)) : 0
    const sink = absorbNow(this.absorb)
    const drop = Math.min(0.34, Math.max(-0.02, Math.min(0.2, this.dip)) + CROUCH_DEPTH * this.crouchK + side + sink)
    // the head lags the chest's fold, then dips after it and lifts to look ahead
    const headLag = sink > 0 ? absorbNow(this.absorb, ABSORB.headLag) - sink : 0
    // arms: back in the crouch, then a swing forward and up (peaks 0.12 s after push-off)
    const t = this.armT
    const up = t < 0 ? 0 : t < 0.12 ? Math.sin((t / 0.12) * Math.PI * 0.5) : Math.max(0, 1 - (t - 0.12) / 0.45)
    const arm = (0.55 * this.crouchK - 1.25 * up * up * (3 - 2 * up)) * (1 - this.bendW)
    if (Math.abs(drop) < 0.002 && Math.abs(arm) < 0.005 && sink === 0) return
    const b = this.idleBones
    // (no whole-skeleton refresh: the getWorld* reads below refresh their own parents; smoothness pass)
    this.root.getWorldQuaternion(_q)
    const left = _a.set(1, 0, 0).applyQuaternion(_q)
    if (Math.abs(drop) >= 0.002 && b.pelvis?.parent && s.grounded) {
      b.pelvis.getWorldPosition(_d)
      _d.y -= drop
      b.pelvis.position.copy(b.pelvis.parent.worldToLocal(_d))
      this.turnWorld(b.spine_01, left, drop * 1.8)
    }
    for (const a of this.arms) if (a.name.startsWith('upperarm')) this.turnWorld(a, left, arm)
    if (sink > 0.002 && s.grounded) {
      // the chest folds over the knees (with the dip's own 1.8 above), the head keeps its eyes ahead but
      // lags, and the arms come forward and out for balance
      this.turnWorld(b.spine_03, left, sink * ABSORB.fold)
      this.turnWorld(b.neck_01, left, -sink * 1.2 + headLag * ABSORB.headDip)
      const fwd = _d.set(0, 0, 1).applyQuaternion(_q)
      for (const a of this.arms) {
        if (!a.name.startsWith('upperarm')) continue
        this.turnWorld(a, left, -sink * ABSORB.armFwd)
        this.turnWorld(a, fwd, (a.name.endsWith('_l') ? 1 : -1) * sink * ABSORB.armOut)
      }
    }
  }

  // Block and parry (MASTER_PLAN 2.6). Blocking is the block clip's low guard. A hit on the guard: the body rocks back on a spring and the boots skid
  // back with it for a moment. A parry: the sword arm flicks out and back, knocking the blade aside.
  private applyGuard(dt: number, s: CaptainState): void {
    if (s.guardHits !== this.lastGuardHits) {
      if (s.guardHits > this.lastGuardHits) {
        this.recoilV += GUARD_RECOIL
        this.skidT = GUARD_SKID_TIME
      }
      this.lastGuardHits = s.guardHits
    }
    if (s.parries !== this.lastParries) {
      if (s.parries > this.lastParries) this.parryT = 0
      this.lastParries = s.parries
    }
    this.skidT = Math.max(0, this.skidT - dt)
    this.recoilV += (-140 * this.recoil - 15 * this.recoilV) * dt
    this.recoil += this.recoilV * dt
    if (this.parryT >= 0) {
      this.parryT += dt
      if (this.parryT > PARRY_FLICK + PARRY_BACK) this.parryT = -1
    }
    const t = this.parryT
    const flick = t < 0 ? 0 : t < PARRY_FLICK ? Math.sin((t / PARRY_FLICK) * Math.PI * 0.5) : 1 - smoothstep(0, 1, (t - PARRY_FLICK) / PARRY_BACK)
    if (Math.abs(this.recoil) < 0.002 && flick === 0) return
    const b = this.idleBones
    // (no whole-skeleton refresh: the getWorld* reads below refresh their own parents; smoothness pass)
    this.root.getWorldQuaternion(_q)
    const left = _a.set(1, 0, 0).applyQuaternion(_q)
    const upR = this.arms.find((a) => a.name === 'upperarm_r') ?? null
    // recoil: the chest rocks back, the arms are pushed in
    this.turnWorld(b.spine_03, left, -this.recoil)
    this.turnWorld(upR, left, this.recoil * 0.8)
    // parry flick: the sword arm sweeps out to the right and up, the wrist snaps
    this.turnWorld(upR, UP, -0.65 * flick)
    this.turnWorld(upR, left, -0.25 * flick)
    this.turnWorld(b.hand_r, UP, -0.5 * flick)
  }

  // The double jump's flip or twist turns the whole model about the hips.
  private applySpin(dt: number, s: CaptainState): void {
    this.spinAngle = 0
    // bend-flight (2.7): the body pitches forward into the flight, more the faster it goes; eased in
    // at take-off and out at the drop-out, so it never snaps
    if (s.flying) this.flyKind = s.flying
    const flyOn = s.alive && !!s.flying && !s.dodging
    this.flyW += ((flyOn ? 1 : 0) - this.flyW) * (1 - Math.exp(-(flyOn ? FLY_EASE_IN : FLY_EASE_OUT) * dt))
    const fast = Math.min(1, s.speed / FLY_TILT_SPEED)
    // climbing hard (a jet take-off) stands the body up a little; falling out leans it on
    // Step 47: and dives lean further in, climbs lean back
    const want = FLY_TILT[this.flyKind] * fast * (1 - 0.35 * Math.max(0, Math.min(1, s.vy / 6))) + (this.flyKind === 'glide' ? 0 : pitchFor(s.vy) * fast)
    // the dash (8.1) leans into a forward burst and back against a backward one, quickly
    const dashing = s.alive && s.dashT >= 0
    // Step 44: a slide leans well back, feet first (procedural: there is no slide clip)
    const sliding = s.alive && s.sliding && s.grounded
    this.slideW += ((sliding ? 1 : 0) - this.slideW) * (1 - Math.exp(-(sliding ? 18 : 9) * dt))
    const dashWant = dashing ? dashLean(s.dashBack) : this.slideW * SLIDE_POSE.lean
    this.flyTilt += (want * this.flyW + dashWant - this.flyTilt) * (1 - Math.exp(-(dashing || sliding ? 16 : 6) * dt))
    let turn = false
    _e2q.identity()
    const over = this.stepFlip(dt, s)
    if (over >= 0) {
      this.spinAngle = over
      turn = true
    } else _e2q.identity()
    if (this.stepPound(dt, s)) {
      _e2q.multiply(_poundQ)
      turn = true
    }
    // hit reactions (6.6): the body tips away from a hit and springs back; a blocked cut leans it back
    if (this.flinchT >= 0) {
      this.flinchT += dt
      if (this.flinchT >= REACT.flinch.time || !s.alive || this.downNow) this.flinchT = -1
      else {
        // (the body's bend is hit-sway.ts now; only the crowd level, which has no spine to bend, tips whole)
        if (this.lite) {
          const f = flinch(this.flinchSide, this.flinchT)
          _q.setFromEuler(_eul.set(f.pitch, f.twist, f.roll, 'YXZ'))
          _e2q.multiply(_q)
          turn = true
        }
      }
    }
    if (this.recoilT >= 0) {
      this.recoilT += dt
      if (this.recoilT >= REACT.flinch.time || !s.alive) this.recoilT = -1
      else {
        if (this.lite) {
          const f = flinch('front', this.recoilT, REACT.recoil.lean / REACT.flinch.lean)
          _q.setFromAxisAngle(_a.set(1, 0, 0), f.pitch)
          _e2q.multiply(_q)
          turn = true
        }
      }
    }
    // Step 47: the take-off pose (0.2 s), the bank into turns, the tumble when the meter runs out, the glide's bob
    const launch = flyOn ? launchWeight(s.flightT) : 0
    const lp = FLIGHT_FEEL.launch[this.flyKind]
    const bankWant = flyOn && this.flyKind !== 'glide' ? bankFor(s.turnRate, s.speed) : 0
    this.bank += (bankWant - this.bank) * (1 - Math.exp(-FLIGHT_FEEL.bankEase * dt))
    const tumble = s.alive ? tumbleAngle(s.tumble) : 0
    this.flyClock += dt
    const bob = this.flyKind === 'glide' ? glideBob(this.flyClock) * this.flyW : 0
    // Step 48: the three-point landing crouches low and leans over the planted hand
    let heavy = 0
    if (this.heavyT >= 0) {
      this.heavyT += dt
      heavy = s.alive ? heavyPose(this.heavyT) : 0
      if (this.heavyT >= LANDING.pose.time) this.heavyT = -1
    }
    const lift = bob - lp.drop * launch - LANDING.pose.drop * heavy
    const pitch = this.flyTilt * (1 - this.bendW) + lp.pitch * launch + tumble + LANDING.pose.lean * heavy
    if (Math.abs(pitch) > 0.002) {
      _q.setFromAxisAngle(_a.set(1, 0, 0), pitch)
      _e2q.multiply(_q)
      turn = true
    }
    if (Math.abs(this.bank) > 0.002) {
      _q.setFromAxisAngle(_a.set(0, 0, 1), this.bank * this.flyW)
      _e2q.multiply(_q)
      turn = true
    }
    const glides = this.stepGlide(dt, s)
    if (glides) turn = true
    if (Math.abs(lift) > 0.001) turn = true
    if (!turn) return
    // turn about the hips: new position = pivot + R (old position - pivot), all in the parent's space
    this.rootQ0.copy(this.root.quaternion)
    this.rootP0.copy(this.root.position)
    this.spun = true
    this.turnAbout(_e2q, over >= 0 ? this.flipMiddle(_c) : this.hipMiddle(_c))
    if (glides) this.turnAbout(_glideQ, this.hipMiddle(_c))
    if (this.slideW > 0.01) this.root.position.y -= SLIDE_POSE.drop * this.slideW * this.root.scale.y
    if (Math.abs(lift) > 0.001) this.root.position.y += lift * this.root.scale.y
  }

  // The air streaming past a flyer: straight back from where the body faces, at its speed, plus the
  // rush of a climb or a fall. Zero on the ground, so the springs hang as before.
  private airflow(s: CaptainState, dt: number): void {
    const p = this.root.parent ?? this.root
    const e = p.matrixWorld.elements
    const fl = Math.hypot(e[8], e[10]) || 1
    // in flight the full rush of air; on the ground a share of the run (Step 23), eased between
    const k = HANG_AIR.run + (1 - HANG_AIR.run) * Math.max(this.flyW, this.glideW)
    this.air.set((-e[8] / fl) * s.speed * k, -s.vy * this.flyW, (-e[10] / fl) * s.speed * k)
    // the world wind blows the parts too (the same gusts that bend the grass), and an air hit's gust (6.4)
    // (one clock with the grass: a gust that bends the meadow round them takes their robes the same moment)
    if (WIND_CLOCK.value !== this.windAt) this.windT = this.windAt = WIND_CLOCK.value
    else this.windT += Math.min(dt, 0.1)
    const g = gustAt(e[12], e[14], this.windT)
    const w = (HANG_AIR.calm + g * HANG_AIR.wind) * (1 + STORM.value * HANG_AIR.storm)
    this.air.x += WIND.dirX * w + s.gustX
    this.air.z += WIND.dirZ * w + s.gustZ
    if (this.element === 'air') this.air.multiplyScalar(HANG_AIR.airFlutter)
  }

  // Mixer fallback. Measure the same belt angle and knee lead as the motion graph.
  private carryStride(s: CaptainState): void {
    if (this.lite || !s.alive || !s.grounded || s.dodging || s.flying || s.blocking || this.bendOn || this.legs.length !== 2) return
    const free = (1 - this.overW) * (1 - this.bendW)
    const moving = smoothstep(0.15, 1.2, this.strideV) * free
    if (moving < 0.002) return
    const [left, right] = this.legs
    const body = this.root.getWorldQuaternion(_glideBody)
    const ahead = _e.set(0, 0, 1).applyQuaternion(body)
    const { pelvis, neck_01: neck } = this.idleBones
    if (pelvis && neck) {
      const spine = neck.getWorldPosition(_a).sub(pelvis.getWorldPosition(_b))
      const lift = strideLift(Math.atan2(spine.dot(ahead), spine.y)) * moving
      const axis = _d.set(1, 0, 0).applyQuaternion(body)
      this.turnWorld(pelvis, axis, -lift)
      this.turnWorld(left.thigh, axis, lift)
      this.turnWorld(right.thigh, axis, lift)
      this.turnWorld(neck, axis, lift * 0.8)
    }
    const w = this.gaitW * free
    if (w < 0.002 || s.backpedal || this.arms.length !== 4) return
    const knee = left.calf.getWorldPosition(_a)
    const leg = knee.distanceTo(left.thigh.getWorldPosition(_b)) + knee.distanceTo(left.foot.getWorldPosition(_b))
    const lead = right.calf.getWorldPosition(_b).sub(knee).dot(ahead)
    const effort = this.me.pump * tiredRun(this.exert, s.speed).pump
    strideArms(_strideArms, effort * lead / (leg || 1))
    this.aimLimbs(this.arms, this.armEnds, _strideArms, body, w)
  }

  // The head stays steadier than the body: it follows a smoothed copy of its own turning, half way
  // while moving (the eyes of a runner stay level).
  private steadyHead(dt: number, s: CaptainState): void {
    const h = this.head
    if (!h?.parent) return
    // (no whole-skeleton refresh: the getWorld* reads below refresh their own parents; smoothness pass)
    h.getWorldQuaternion(_q)
    if (!this.headInit) {
      this.headSmooth.copy(_q)
      this.headInit = true
    }
    this.headSmooth.slerp(_q, 1 - Math.exp(-9 * dt))
    const k = 0.6 * Math.max(0, Math.min(1, s.speed / 1.2)) * (s.alive && s.grounded && !s.flying && !s.dodging ? 1 - this.overW : 0)
    if (k < 0.01) return
    _q.slerp(this.headSmooth, k)
    h.parent.getWorldQuaternion(_q2).invert()
    h.quaternion.copy(_q2.multiply(_q))
    h.updateMatrixWorld(true)
  }

  // The head leads a turn (life-motion.ts): a runner looks where it is going a moment before the body
  // gets there. After steadyHead, so the steadying does not drag it back.
  private leadHead(dt: number, s: CaptainState): void {
    const on = s.alive && s.grounded && !s.dodging && !s.flying ? 1 - this.overW : 0
    const want = headLead(this.turnRate, s.speed) * on
    this.leadNow += (want - this.leadNow) * (1 - Math.exp(-10 * dt))
    if (this.bendW > 0) this.leadNow *= 1 - this.bendW
    if (Math.abs(this.leadNow) < 0.003) return
    const b = this.idleBones
    this.turnWorld(b.neck_01, UP, this.leadNow * LIFE.lead.neck)
    this.turnWorld(b.Head, UP, this.leadNow * (1 - LIFE.lead.neck))
    b.neck_01?.updateMatrixWorld(true)
  }

  // Each captain's carriage (life-motion.ts persona): the chest a little forward or upright, the head
  // carried a touch to one side. Faded under full-body actions so the katas and hits keep their shape.
  // Trial: each element carries its body its own way (element-gait.ts), over the shared clips.
  private applyElementGait(dt: number, s: CaptainState): void {
    this.gaitClock += dt
    const want = s.alive && s.grounded && !s.dodging && !s.flying ? 1 - this.overW * 0.7 : 0
    this.elGaitW += (want - this.elGaitW) * (1 - Math.exp(-5 * dt))
    if (this.bendW > 0) this.elGaitW = Math.min(this.elGaitW, 1 - this.bendW)
    const k = this.elGaitW
    if (k < 0.01) return
    const g = elementGait(this.element, this.strideV, this.gait, this.gaitClock, this.standW)
    const b = this.idleBones
    this.root.getWorldQuaternion(_q)
    const left = _a.set(1, 0, 0).applyQuaternion(_q)
    const fwd = _b.set(0, 0, 1).applyQuaternion(_q)
    const pelvis = b.pelvis
    if (pelvis?.parent && Math.abs(g.drop) > 1e-4) {
      pelvis.getWorldPosition(_c)
      _e.copy(_c)
      _e.y -= g.drop * k
      pelvis.parent.worldToLocal(_c)
      pelvis.parent.worldToLocal(_e)
      pelvis.position.add(_e.sub(_c))
    }
    // the hips roll, the waist takes it back so the chest stays over them
    this.turnWorld(pelvis, fwd, g.roll * k)
    this.turnWorld(b.spine_01, fwd, -g.roll * 0.8 * k)
    this.turnWorld(b.spine_01, left, g.lean * 0.4 * k)
    this.turnWorld(b.spine_03, left, (g.lean * 0.6 - g.chest) * k)
    this.turnWorld(b.neck_01, left, g.head * k)
    this.turnWorld(b.clavicle_l, fwd, g.shoulders * k)
    this.turnWorld(b.clavicle_r, fwd, -g.shoulders * k)
  }

  private applyManner(dt: number, s: CaptainState): void {
    const want = s.alive && !s.dodging && !s.flying ? 1 - this.overW : 0
    this.mannerW += (want - this.mannerW) * (1 - Math.exp(-4 * dt))
    if (this.bendW > 0) this.mannerW = Math.min(this.mannerW, 1 - this.bendW)
    const k = this.mannerW
    if (k < 0.01) return
    const b = this.idleBones
    this.root.getWorldQuaternion(_q)
    const left = _a.set(1, 0, 0).applyQuaternion(_q)
    const fwd = _b.set(0, 0, 1).applyQuaternion(_q)
    // a winded runner (life-motion.ts tiredRun): leaning on, chin leading, shoulders riding up
    const t = tiredRun(this.exert, s.grounded ? s.speed : 0)
    this.turnWorld(b.spine_03, left, (this.me.lean + t.lean) * k)
    this.turnWorld(b.neck_01, left, (t.head - this.me.lean * 0.7) * k)
    this.turnWorld(b.Head, left, -t.head * 0.8 * k)
    this.turnWorld(b.Head, fwd, this.me.tilt * k)
    if (t.shoulders > 0.001) {
      this.turnWorld(b.clavicle_l, fwd, t.shoulders * k)
      this.turnWorld(b.clavicle_r, fwd, -t.shoulders * k)
    }
  }

  private applyLook(dt: number, s: CaptainState): void {
    const busy = !s.alive || s.dodging || !!s.flying || !!s.cast || this.overKey.startsWith('cast-') || this.bendOn
    // A look target behind the body (running toward the camera) sits at +-180 degrees, where its sign
    // flips frame to frame and the upper body would whip left-right. Fade the look out well before
    // that: full look up to ~60 degrees, none past ~100.
    const ay = Math.abs(s.lookYaw)
    const behind = ay <= 1.05 ? 1 : ay >= 1.75 ? 0 : 1 - (ay - 1.05) / 0.7
    const want = busy ? 0 : Math.max(-LOOK_MAX, Math.min(LOOK_MAX, s.lookYaw)) * behind * (1 - 0.6 * this.overW)
    this.look += (want - this.look) * (1 - Math.exp(-7 * dt))
    if (this.bendW > 0) this.look *= 1 - this.bendW
    // Step 38: the strafe's counter-turn of the upper body (not faded behind, not dropped while busy)
    const twistWant = s.alive && !s.dodging && !s.flying ? s.twist : 0
    this.twist += (twistWant - this.twist) * (1 - Math.exp(-12 * dt))
    const turn = this.look + this.twist
    if (Math.abs(turn) < 0.002 || this.lookBones.length === 0) return
    // (no whole-skeleton refresh: the getWorld* reads below refresh their own parents; smoothness pass)
    // Turning about the world's up axis: in each bone's parent space that axis is parent^-1 * up.
    // Turning about up leaves up unchanged, so every parent's (pre-turn) rotation still gives it.
    for (const { bone, share } of this.lookBones) {
      if (!bone.parent) continue
      bone.parent.getWorldQuaternion(_q).invert()
      _v.copy(UP).applyQuaternion(_q).normalize()
      _q2.setFromAxisAngle(_v, turn * share)
      bone.quaternion.premultiply(_q2)
    }
  }

  // Feet on uneven ground: drop the hips to let the downhill foot reach, bend the uphill leg so its
  // foot sits on the slope. Only while standing or running on the ground.
  // Feet on the ground. With a height function (the player), the hips drop and each foot is lifted
  // onto the slope under it. For everyone standing, each boot is then tilted to the slope it stands
  // on, lifted out if the clip pushes the sole into the ground, and settled down if it hovers just
  // above it. The contact samples follow the boots as the toes bend.
  private plantFeet(dt: number, s: CaptainState): void {
    const floats = this.bendOn && BEND_FLOATS.test(this.overKey)
    const want = s.alive && s.grounded && !s.dodging && !s.flying && !s.sliding && !floats ? 1 : 0
    this.plantW += (want - this.plantW) * (1 - Math.exp(-10 * dt))
    // Trial 2: a bending move puts its feet where it was made to. As it begins, each boot is let go from where it was
    // last drawn (`releaseFoot`); once it is over they are planted anew
    if (this.bendOn !== this.bendFeet) {
      this.bendFeet = this.bendOn
      this.locks.forEach((lock, i) => {
        const was = this.shown[i]
        lock.on = lock.standing = this.bendOn && was.ok
        lock.ankle.copy(was.ankle)
        lock.yaw = was.yaw
        lock.stepT = -1
        lock.w = lock.yawOff = 0
      })
    }
    // (a leap that is broken off comes down as fast as one that is not)
    const leap = this.bendOn && s.bend ? s.bend.lift : 0
    this.bendLift = Math.max(leap, this.bendLift - BEND_FALL * dt, 0)
    this.stepGap = Math.max(0, this.stepGap - dt)
    this.root.position.y = this.bendLift
    if (this.plantW < 0.01 || this.legs.length < 2) {
      this.hipDrop = 0
      for (const lock of this.locks) {
        lock.on = false
        lock.stepT = -1
      }
      for (const w of this.shown) w.ok = false
      return
    }
    const ground = s.groundAt
    const gy = ground ?? (() => s.baseY)
    this.root.updateMatrixWorld(true)
    let deltas = [0, 0]
    if (ground) {
      deltas = this.legs.map((l) => {
        l.foot.getWorldPosition(_a)
        return Math.max(-0.35, Math.min(0.35, ground(_a.x, _a.z) - s.baseY))
      })
      const drop = Math.min(0, ...deltas) * this.plantW
      this.hipDrop += (drop - this.hipDrop) * (1 - Math.exp(-14 * dt))
      // The captain's root is in the figure's space (no scale between them along y for our use).
      this.root.position.y = this.bendLift + this.hipDrop / (this.root.parent ? this.root.parent.getWorldScale(_e).y : 1)
      this.root.updateMatrixWorld(true)
    } else this.hipDrop = 0
    this.legs.forEach((l, i) => {
      const lift = ground ? deltas[i] * this.plantW - this.hipDrop : 0
      if (Math.abs(lift) >= 0.004) {
        l.foot.getWorldPosition(_a)
        _a.y += lift
        this.legIK(l, _a)
      }
      const pts = this.soles[i]
      if (!pts || pts.length === 0) return
      // tilt a planted boot to the slope (on flat ground there is nothing to do)
      if (ground) {
        l.foot.getWorldPosition(_a)
        const e = 0.15
        _b.set(-(ground(_a.x + e, _a.z) - ground(_a.x - e, _a.z)) / (2 * e), 1, -(ground(_a.x, _a.z + e) - ground(_a.x, _a.z - e)) / (2 * e)).normalize()
        const contact = 1 - smoothstep(0.02, 0.1, soleLow(pts, gy))
        const k = contact * this.plantW
        if (_b.y < 0.9999 && k > 0.01) {
          _q2.setFromUnitVectors(_up, _b)
          _q.identity().slerp(_q2, k)
          l.foot.getWorldQuaternion(_q2)
          _q2.premultiply(_q)
          l.foot.parent!.getWorldQuaternion(_q).invert()
          l.foot.quaternion.copy(_q.multiply(_q2))
          l.foot.updateMatrixWorld(true)
        }
      }
      // never into the ground; settle onto it from just above
      const h = soleLow(pts, gy)
      const fix = (h < 0 ? -h : h < SOLE_SETTLE ? -h * (1 - h / SOLE_SETTLE) : 0) * this.plantW
      if (Math.abs(fix) >= 0.002) {
        l.foot.getWorldPosition(_a)
        _a.y += Math.max(-0.05, Math.min(0.15, fix))
        this.legIK(l, _a)
      }
      // Foot locks (MASTER_PLAN 2.1 / 2.2).
      // Moving: the point of the boot that touches down stays where it landed until the clip lifts the
      // boot (or the leg would have to reach too far). As the boot rolls from heel to toe the lock passes
      // to whichever point is lowest, so it pivots; a sharp turn pivots on the planted foot the same way.
      // Standing: the boot keeps both its place and its heading, so turning on the spot cannot spin it.
      // When the body has turned too far from it, or the stance wants it elsewhere, it takes a small
      // lifted step there (one foot at a time): turning in place becomes a shuffle, a stop ends in a
      // planted step into the stance.
      if (this.bendOn) this.releaseFoot(i, l, pts)
      else this.footLock(i, l, pts, gy, dt, this.strideV <= STAND_SPEED || this.sideT >= 0)
      if (this.bendStance || this.bendActs.size > 0) {
        const w = this.shown[i]
        l.foot.getWorldPosition(w.ankle)
        w.yaw = soleYaw(pts)
        w.ok = true
      }
    })
  }

  // Trial 2: as a bending move comes in, its boot goes from where it stood to where the move wants it.
  private releaseFoot(i: number, l: { thigh: THREE.Object3D; calf: THREE.Object3D; foot: THREE.Object3D }, pts: SolePoint[]): void {
    const lock = this.locks[i]
    const k = 1 - this.bendW
    if (!lock.on || k < 0.01) {
      lock.on = false
      return
    }
    this.turnFoot(l.foot, wrapAngle(lock.yaw - soleYaw(pts)) * k)
    const ankle = l.foot.getWorldPosition(this.clipAnkle)
    const dx = lock.ankle.x - ankle.x
    const dz = lock.ankle.z - ankle.z
    // (it is lifted over the floor on its way, not dragged)
    const up = 4 * k * (1 - k) * Math.min(BEND_STEP.most, Math.hypot(dx, dz) * BEND_STEP.share)
    this.lockTarget.set(ankle.x + dx * k, ankle.y + up, ankle.z + dz * k)
    if (this.lockTarget.distanceToSquared(ankle) > 1e-6) this.legIK(l, this.lockTarget)
  }

  private footLock(
    i: number,
    l: { thigh: THREE.Object3D; calf: THREE.Object3D; foot: THREE.Object3D },
    pts: SolePoint[],
    gy: (x: number, z: number) => number,
    dt: number,
    standing: boolean,
  ): void {
    const lock = this.locks[i]
    const other = this.locks[1 - i]
    // the clip's own foot this frame (after the slope and settle fixes)
    const clipYaw = soleYaw(pts)
    const ankle = l.foot.getWorldPosition(this.clipAnkle)
    const j = soleLowest(pts, gy, _a)
    const touching = _a.y - gy(_a.x, _a.z) < FOOT_LOCK_H && this.plantW > 0.5
    if (this.plantW <= 0.5) {
      lock.on = false
      lock.stepT = -1
    }

    // ---- a sidestep: each boot is carried the dodge's length along its direction, the boot on the
    // side it moves to first, the other just after; they are planted again when it ends ----
    if (this.sideT >= 0) {
      const from = this.sideFrom[i]
      if (!this.sideInit[i]) {
        from.copy(lock.on && lock.standing ? lock.ankle : ankle)
        this.sideInit[i] = true
        lock.stepT = -1
      }
      if (!this.sideInit[1 - i]) return // (both boots are known from the second frame on)
      const dx = this.sideDir.x
      const dz = this.sideDir.z
      const lead = (from.x - this.sideFrom[1 - i].x) * dx + (from.z - this.sideFrom[1 - i].z) * dz >= 0
      const u = Math.max(0, Math.min(1, (this.sideT - (lead ? 0 : SIDESTEP_TRAIL)) / SIDESTEP_FOOT))
      const e = u * u * (3 - 2 * u)
      const t = this.lockTarget.set(from.x + dx * MOVE.stepDistance * e, ankle.y + STEP_LIFT * Math.sin(Math.PI * u), from.z + dz * MOVE.stepDistance * e)
      this.legIK(l, t)
      lock.on = false
      return
    }

    // ---- a step in progress (standing only): lift, carry, put down where the clip wants the foot ----
    if (lock.stepT >= 0) {
      if (this.plantW <= 0.5) lock.stepT = -1
      else {
        lock.stepT = Math.min(1, lock.stepT + dt / (standing ? STEP_TIME : STEP_TIME * 0.6))
        const u = lock.stepT * lock.stepT * (3 - 2 * lock.stepT)
        const t = this.lockTarget.copy(lock.from).lerp(ankle, u)
        t.y = ankle.y + (lock.from.y - ankle.y) * (1 - u) + STEP_LIFT * Math.sin(Math.PI * lock.stepT)
        this.legIK(l, t)
        this.turnFoot(l.foot, lock.yawOff * (1 - u))
        if (lock.stepT >= 1) {
          lock.stepT = -1
          if (standing) this.plantStanding(lock, l, pts)
          else {
            lock.on = false
            lock.w = 0
            lock.yawOff = 0
          }
        }
        return
      }
    }

    if (standing) {
      if (!lock.on) {
        if (touching) this.plantStanding(lock, l, pts)
        else return
      }
      if (!lock.standing) {
        // a moving lock carries over: keep the boot where it is drawn now
        lock.standing = true
        lock.yawOff = 0
        lock.ankle.copy(this.shownAnkle(lock, l, pts, ankle))
      }
      // a hit on the guard skids the boots back with the body for a moment (no step)
      if (this.skidT > 0) {
        lock.ankle.x = ankle.x
        lock.ankle.z = ankle.z
      }
      const yawOff = wrapAngle(lock.yaw - clipYaw)
      const far = Math.hypot(ankle.x - lock.ankle.x, ankle.z - lock.ankle.z)
      if ((Math.abs(yawOff) > STEP_TURN || far > STEP_REACH) && other.stepT < 0 && this.stepGap <= 0) {
        // step: from where the boot is now to where the clip wants it
        lock.stepT = 0
        lock.from.copy(lock.ankle)
        lock.from.y = ankle.y
        lock.yawOff = yawOff
        this.stepGap = STEP_TIME * 0.6
        this.footLock(i, l, pts, gy, 0, standing) // start drawing the step this frame
        return
      }
      this.lockTarget.set(lock.ankle.x, ankle.y, lock.ankle.z)
      if (this.lockTarget.distanceToSquared(ankle) > 1e-6) this.legIK(l, this.lockTarget)
      this.turnFoot(l.foot, yawOff)
      return
    }

    // ---- moving ----
    if (lock.standing && lock.on) {
      // starting off: the standing boot stays planted until the run lifts it (the push-off). Its contact
      // point is where the boot is drawn (the clip's point moved by the standing lock's offset)
      lock.standing = false
      lock.j = j
      lock.yawOff = wrapAngle(lock.yaw - clipYaw)
      // (the boot is also turned by yawOff about its ankle)
      _b.subVectors(_a, ankle).applyAxisAngle(UP, lock.yawOff)
      lock.p.set(lock.ankle.x + _b.x, _a.y, lock.ankle.z + _b.z)
    }
    if (touching && !lock.on) {
      // planted where it is drawn now: full strength at once, nothing jumps. A lock still fading out
      // moves the boot by its leftover offset, so the new one keeps that offset.
      soleWorld(_c, pts[lock.j])
      const kx = (lock.p.x - _c.x) * lock.w, kz = (lock.p.z - _c.z) * lock.w
      lock.on = true
      lock.standing = false
      lock.j = j
      lock.p.set(_a.x + kx, _a.y, _a.z + kz)
      lock.w = 1
    }
    const cur = soleWorld(_c, pts[lock.j])
    if (lock.on && touching && Math.hypot(cur.x - lock.p.x, cur.z - lock.p.z) > FOOT_LOCK_REACH) {
      // the leg would stretch too far but the clip keeps the foot down: a quick lifted catch-up step
      // from where the boot is drawn, instead of letting it slide
      this.lockTarget.set(lock.p.x - cur.x, 0, lock.p.z - cur.z)
      lock.from.copy(ankle).add(this.lockTarget)
      lock.on = false
      lock.stepT = 0
      this.footLock(i, l, pts, gy, 0, standing) // start drawing the step this frame
      return
    }
    if (lock.on && !touching) lock.on = false
    lock.w += ((lock.on ? 1 : 0) - lock.w) * (1 - Math.exp(-(lock.on ? 40 : 22) * dt))
    // a heading held over from standing eases out
    lock.yawOff *= Math.exp(-12 * dt)
    if (Math.abs(lock.yawOff) > 0.002) this.turnFoot(l.foot, lock.yawOff)
    if (lock.w < 0.01) return
    // move the ankle by however far the locked point has drifted (its own vector: legIK uses the scratch ones)
    l.foot.getWorldPosition(_a)
    if (Math.abs(lock.yawOff) > 0.002) soleWorld(_c, pts[lock.j])
    const t = this.lockTarget.set(_a.x + (lock.p.x - _c.x) * lock.w, _a.y, _a.z + (lock.p.z - _c.z) * lock.w)
    if (t.distanceToSquared(_a) > 1e-6) this.legIK(l, t)
    if (lock.on) {
      const nj = soleLowest(pts, gy, _a)
      if (nj !== lock.j) {
        lock.j = nj
        lock.p.copy(_a)
      }
    }
  }

  // Plant a standing boot where it is drawn now, heading and all.
  private plantStanding(lock: FootLock, l: { foot: THREE.Object3D }, pts: SolePoint[]): void {
    lock.on = true
    lock.standing = true
    lock.w = 1
    l.foot.getWorldPosition(lock.ankle)
    lock.yaw = soleYaw(pts)
    lock.yawOff = 0
  }

  // Where a moving lock currently draws the ankle (used when it turns into a standing lock).
  private shownAnkle(lock: FootLock, l: { foot: THREE.Object3D }, pts: SolePoint[], ankle: THREE.Vector3): THREE.Vector3 {
    lock.yaw = soleYaw(pts)
    if (!lock.on || lock.w < 0.01) return ankle
    const cur = soleWorld(_c, pts[lock.j])
    l.foot.getWorldPosition(_a)
    return _a.set(_a.x + (lock.p.x - cur.x) * lock.w, _a.y, _a.z + (lock.p.z - cur.z) * lock.w)
  }

  // Turn a foot about the world's up axis (in place at the ankle).
  private turnFoot(foot: THREE.Object3D, angle: number): void {
    if (Math.abs(angle) < 1e-4 || !foot.parent) return
    foot.getWorldQuaternion(_q)
    _q.premultiply(_e2q.setFromAxisAngle(UP, angle))
    foot.parent.getWorldQuaternion(_q2).invert()
    foot.quaternion.copy(_q2.multiply(_q))
    foot.updateMatrixWorld(true)
  }

  // Two-bone leg IK: put the ankle at `target`, knee bending in the leg's current plane, foot kept flat.
  private legIK(l: { thigh: THREE.Object3D; calf: THREE.Object3D; foot: THREE.Object3D }, target: THREE.Vector3): void {
    const footQ = l.foot.getWorldQuaternion(new THREE.Quaternion())
    const H = l.thigh.getWorldPosition(_b)
    const K = l.calf.getWorldPosition(_c)
    const F = l.foot.getWorldPosition(_d)
    const a = H.distanceTo(K)
    const b = K.distanceTo(F)
    const toT = _e.copy(target).sub(H)
    const dist = Math.min(a + b - 1e-3, Math.max(Math.abs(a - b) + 1e-3, toT.length()))
    const dir = toT.normalize()
    // Pole: where the knee already points, away from the hip-ankle line.
    const pole = _v.copy(K).sub(H)
    pole.addScaledVector(dir, -pole.dot(dir))
    if (pole.lengthSq() < 1e-8) pole.set(0, 0, 1)
    pole.normalize()
    const x = (a * a - b * b + dist * dist) / (2 * dist)
    const h = Math.sqrt(Math.max(0, a * a - x * x))
    const knee = new THREE.Vector3().copy(H).addScaledVector(dir, x).addScaledVector(pole, h)
    this.aimBone(l.thigh, K.clone().sub(H), knee.clone().sub(H))
    const K2 = l.calf.getWorldPosition(new THREE.Vector3())
    const F2 = l.foot.getWorldPosition(new THREE.Vector3())
    const T2 = new THREE.Vector3().copy(H).addScaledVector(dir, dist)
    this.aimBone(l.calf, F2.sub(K2), T2.sub(K2))
    // Keep the foot's world rotation from before (flat).
    l.foot.parent!.getWorldQuaternion(_q).invert()
    l.foot.quaternion.copy(_q.multiply(footQ))
    l.foot.updateMatrixWorld(true)
  }

  // Turn a bone (in world terms) so the direction `from` becomes `to`.
  private aimBone(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): void {
    _q2.setFromUnitVectors(from.normalize(), to.normalize())
    const parentQ = bone.parent!.getWorldQuaternion(new THREE.Quaternion())
    const worldQ = bone.getWorldQuaternion(new THREE.Quaternion())
    bone.quaternion.copy(parentQ.invert().multiply(_q2.multiply(worldQ)))
    bone.updateMatrixWorld(true)
  }
}

// ---- boot soles ----
// A sole point: a spot under the boot, fixed in its bone's frame (foot or toe ball).
type SolePoint = { bone: THREE.Object3D; local: THREE.Vector3; weight: number }[]

const _sole = new THREE.Vector3()
function soleWorld(out: THREE.Vector3, point: SolePoint): THREE.Vector3 {
  out.setScalar(0)
  for (const w of point) out.addScaledVector(_sole.copy(w.local).applyMatrix4(w.bone.matrixWorld), w.weight)
  return out
}
const _up = new THREE.Vector3(0, 1, 0)
const SOLE_SETTLE = 0.025 // a boot this close above the ground is settled onto it
const FOOT_LOCK_H = 0.02 // a moving boot this close to the ground is planted (locked)
const FOOT_LOCK_REACH = 0.32
const STAND_SPEED = 0.3 // below this a captain counts as standing: feet keep place and heading
const STEP_TURN = 0.45 // a standing boot steps once the body has turned this far from it (rad, ~26 deg)
const STEP_REACH = 0.1 // ... or once the stance wants it this far away (m)
const STEP_TIME = 0.2 // one shuffle step (s)
// sidestep (MASTER_PLAN 2.5; its time and length are move.ts stepTime / stepDistance): the hips' drop
// (m) and how long each boot's quick step takes (s)
// block and parry (MASTER_PLAN 2.6): recoil kick (rad/s), how long the boots skid (s), the parry
// flick out (s) and back (s)
const GUARD_RECOIL = 2.4
const GUARD_SKID_TIME = 0.16
const PARRY_FLICK = 0.06
const PARRY_BACK = 0.22
const SIDESTEP_DIP = 0.09
const SIDESTEP_FOOT = 0.14
const SIDESTEP_TRAIL = 0.07 // the trailing boot starts this much later
const STEP_LIFT = 0.06 // how high the boot lifts in a shuffle step (m)

interface FootLock {
  on: boolean
  standing: boolean
  w: number
  j: number // locked sole point (moving)
  p: THREE.Vector3 // its place on the ground (moving)
  ankle: THREE.Vector3 // the ankle's place (standing)
  yaw: number // the boot's heading when planted (standing)
  yawOff: number // heading still held over (eases out when moving; carried through a step)
  stepT: number // 0-1 through a shuffle step, -1 = none
  from: THREE.Vector3 // where the step started
}

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** A boot's heading on the ground: from its heel point to its toe point (solePoints order). */
function soleYaw(pts: SolePoint[]): number {
  if (pts.length < 2) return 0
  soleWorld(_v, pts[0])
  const hx = _v.x, hz = _v.z
  soleWorld(_v, pts[1])
  return Math.atan2(_v.x - hx, _v.z - hz)
} // released if the clip's foot gets this far from where it was planted

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Lowest sole point's height above the ground (m; negative = in the ground). */
function soleLow(pts: SolePoint[], gy: (x: number, z: number) => number): number {
  let low = Infinity
  for (const p of pts) {
    soleWorld(_v, p)
    low = Math.min(low, _v.y - gy(_v.x, _v.z))
  }
  return low
}

/** Which sole point is lowest above the ground (its index); its world position goes in `out`. */
function soleLowest(pts: SolePoint[], gy: (x: number, z: number) => number, out: THREE.Vector3): number {
  let best = 0, low = Infinity
  for (let i = 0; i < pts.length; i++) {
    soleWorld(_v, pts[i])
    const h = _v.y - gy(_v.x, _v.z)
    if (h < low) {
      low = h
      best = i
      out.copy(_v)
    }
  }
  return best
}

/** Heel, toe and the four corners of what lies lowest (y up, z towards the toes). */
function sixUnder<T extends { p: THREE.Vector3 }>(pts: readonly T[]): T[] {
  const lowY = Math.min(...pts.map((q) => q.p.y))
  const under = pts.filter((q) => q.p.y - lowY < 0.012)
  const zs = under.map((q) => q.p.z)
  const z0 = Math.min(...zs), z1 = Math.max(...zs)
  const back = under.filter((q) => q.p.z <= z0 + (z1 - z0) * 0.3)
  const front = under.filter((q) => q.p.z >= z0 + (z1 - z0) * 0.55)
  const by = (arr: readonly T[], f: (t: T) => number) => arr.reduce((a, b) => (f(b) < f(a) ? b : a))
  return [
    by(under, (q) => q.p.z), by(under, (q) => -q.p.z),
    by(back, (q) => q.p.x), by(back, (q) => -q.p.x),
    by(front, (q) => q.p.x), by(front, (q) => -q.p.x),
  ]
}

/** Use the sole mesh where available, otherwise find the boot surfaces from
 * foot and toe weights. Measure in the body's own space regardless of units. */
function solePoints(root: THREE.Object3D): SolePoint[][] {
  let separate = false
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (m.isSkinnedMesh && meshMat(m).includes('leg_sole')) separate = true
  })
  root.updateMatrixWorld(true)
  const home = root.matrixWorld.clone().invert()
  const feet: { p: THREE.Vector3; mesh: THREE.SkinnedMesh; index: number }[][] = [[], []]
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || (separate && !meshMat(m).includes('leg_sole'))) return
    const pos = m.geometry.getAttribute('position')
    const si = m.geometry.getAttribute('skinIndex')
    const sw = m.geometry.getAttribute('skinWeight')
    if (!si || !sw) return
    const foot = m.skeleton.bones.map((b) => (/^(foot|ball)_l$/.test(b.name) ? 0 : /^(foot|ball)_r$/.test(b.name) ? 1 : -1))
    if (!foot.some((f) => f >= 0)) return
    for (let i = 0; i < pos.count; i++) {
      let best = -1, bw = 0.3
      for (let k = 0; k < 4; k++) {
        const j = si.getComponent(i, k), w = sw.getComponent(i, k)
        if (w > bw && (foot[j] ?? -1) >= 0) { best = j; bw = w }
      }
      if (best < 0) continue
      const p = m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(m.matrixWorld).applyMatrix4(home)
      feet[foot[best]].push({ p, mesh: m, index: i })
    }
  })
  if (feet.some((f) => f.length < 6)) return []
  return feet.map((f) => {
    // The six lock points are the edges of the sole. Rounded boots touch inside
    // those edges. Keep the lowest vertices for a range of pitches and rolls,
    // and follow their actual skin weights as the toes flex.
    const locks = sixUnder(f)
    const points = new Set(locks)
    // The fold between the toe and the ball can touch first during push-off.
    // Sample each section separately, including the middle of that fold.
    const start = locks[0].p.z
    const span = locks[1].p.z - start
    for (let i = 0; i < 4; i++) {
      const section = f.filter(({ p }) => (i === 0 || p.z >= start + span * i / 4) && (i === 3 || p.z < start + span * (i + 1) / 4))
      if (!section.length) continue
      for (const pitch of [-1.5, -0.22, 0, 0.22, 1.5]) {
        for (const roll of [-0.5, 0, 0.5]) {
          const height = ({ p }: typeof f[number]) => p.y + pitch * p.z + roll * p.x
          points.add(section.reduce((a, b) => height(a) < height(b) ? a : b))
        }
      }
    }
    // Cache the bind offsets, since a change of detail may replace the mesh.
    return Array.from(points, ({ mesh, index }) => {
      const { skinWeight, skinIndex, position } = mesh.geometry.attributes
      const bound = new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(mesh.bindMatrix)
      const sole: SolePoint = []
      for (let k = 0; k < 4; k++) {
        const weight = skinWeight.getComponent(index, k)
        if (!weight) continue
        const j = skinIndex.getComponent(index, k)
        const local = bound.clone().applyMatrix4(mesh.skeleton.boneInverses[j])
        sole.push({ bone: mesh.skeleton.bones[j], local, weight })
      }
      return sole
    })
  })
}

// ---- loading (cached; each captain gets its own skeleton clone) ----
// Character Forge models are meshopt-compressed (a third of the size), so the loader needs the decoder.
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
let animPromise: Promise<THREE.AnimationClip[]> | null = null
/** the captains' skeleton at rest, as the clip file carries it */
let animRig: THREE.Object3D | null = null
const modelPromise = new Map<string, Promise<THREE.Group | null>>()

/** Trial mode (Tim 16 Dec): captains wear the same samurai armour with a Fogline Forge face, hands and hair
 *  (public/models/trial/<Element>.glb, made by tools/rigging/trial_people.mjs). Set before captains load. */
let TRIAL_LOOK = false
export function useTrialLook(on: boolean): void {
  TRIAL_LOOK = on
}
export function trialLook(): boolean {
  return TRIAL_LOOK
}
const lookKey = (id: ElementId) => (TRIAL_LOOK ? 'trial/' : 'rigged/') + id

function loadAnims(): Promise<THREE.AnimationClip[]> {
  if (!animPromise) {
    animPromise = loader
      .loadAsync('./models/rigged/captain_anims.glb')
      .then((g) => {
        animRig = g.scene
        return g.animations
      })
      .catch(() => [])
  }
  return animPromise
}

function loadModel(id: ElementId, trial = TRIAL_LOOK): Promise<THREE.Group | null> {
  const key = (trial ? 'trial/' : 'rigged/') + id
  let p = modelPromise.get(key)
  if (!p) {
    p = loader
      .loadAsync(`./models/${trial ? 'trial' : 'rigged'}/${FILE[id]}.glb`)
      .then((g) => {
        const scene = g.scene as THREE.Group
        // the build steps read the look; a model fetched for the other look (the menu's Trial preload) is
        // built under its own look, then the global is put back
        const was = TRIAL_LOOK
        TRIAL_LOOK = trial
        try {
          addHangBones(scene)
          mergeSameMaterial(scene)
          dropSwords(scene)
          buildLods(scene)
        } finally {
          TRIAL_LOOK = was
        }
        return scene
      })
      .catch(() => null)
    modelPromise.set(key, p)
  }
  return p
}

/**
 * Who makes the captains: character-forge's fighters (motion-stage.ts puts itself here when it is made). A maker that
 * has nothing for an element gives null, and the game's own samurai is loaded in its place.
 */
export interface CaptainMaker {
  make(id: ElementId): Promise<Captain | null>
  /** fetch it ahead of time; false when there is none */
  preload(id: ElementId): Promise<boolean>
}
let maker: CaptainMaker | null = null
export function setCaptainMaker(m: CaptainMaker | null): void {
  maker = m
}

/** Load a model and its animations ahead of time and wait for its levels of detail (menu warm-up).
 *  `trial` picks the look to fetch (default: the current one), so the menu can fetch Trial models early. */
export async function preloadCaptain(id: ElementId, trial = TRIAL_LOOK): Promise<void> {
  if (maker && (await maker.preload(id).catch(() => false))) return
  const [proto] = await Promise.all([loadModel(id, trial), loadAnims()])
  if (proto) await lodsReady(proto)
}

export interface Captain {
  root: THREE.Group
  animator: CaptainAnimator
  material: THREE.MeshStandardMaterial
  lod: CaptainLod
  /** the clips and element it was made with (a pooled captain gets a fresh animator, `restartCaptain`) */
  clips: THREE.AnimationClip[]
  id: ElementId
}

/** The shared animation clips. */
export function captainClips(): Promise<THREE.AnimationClip[]> {
  return loadAnims()
}

/** The skeleton those clips were made on, at rest (the samurai's own, without having to load one), or null. */
export async function captainRig(): Promise<THREE.Object3D | null> {
  await loadAnims()
  return animRig
}

/**
 * Armies (MASTER_PLAN 8.3): a pooled captain moves from one soldier to another. Its old animator holds
 * that soldier's foot locks (boot positions in the world), springs and one-shots, so it gets a new one,
 * built from the bind pose, exactly as at load. Call `animator.sync(state)` before its first update.
 */
export function restartCaptain(cap: Captain): void {
  const old = cap.animator
  // stopped, not uncached (smoothness pass): the new animator plays the same actions, so three.js does not
  // look every bone up by name again for every clip
  old.mixer.stopAllAction()
  cap.root.position.set(0, 0, 0)
  cap.root.quaternion.identity()
  cap.root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (m.isSkinnedMesh) m.skeleton.pose()
  })
  cap.root.updateMatrixWorld(true)
  const a = new CaptainAnimator(cap.root, cap.clips, cap.id, old)
  a.sword = old.sword
  a.hands = old.hands
  cap.animator = a
}

/** Load (or reuse) a captain: character-forge's fighter of that element, else the samurai. Null if the files are
 *  missing, so the caller can fall back. */
export async function loadCaptain(id: ElementId): Promise<Captain | null> {
  const made = maker ? await maker.make(id).catch(() => null) : null
  if (made) return made
  const [proto, clips] = await Promise.all([loadModel(id), loadAnims()])
  if (!proto || clips.length === 0) return null
  const built = performance.now()
  try {
    return buildCaptain(proto, clips, id)
  } finally {
    CAPTAIN_BUILDS.push(Math.round(performance.now() - built))
  }
}

/** How long each captain took to build on the main thread, ms (test hook `poolInfo`). */
export const CAPTAIN_BUILDS: number[] = []

function alike(g: THREE.BufferGeometry, name: string, As: typeof Uint16Array | typeof Float32Array): void {
  const a = g.getAttribute(name)
  if (!a || (a.array instanceof As && !a.normalized && !(a as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute)) return
  const n = a.itemSize
  const out = new As(a.count * n)
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = a.getComponent(i, k)
  g.setAttribute(name, new THREE.BufferAttribute(out, n))
}

/** A fighter from outside (bending-body.ts), once per model: one mesh a material, and its levels of detail. */
export function levelBody(scene: THREE.Object3D): void {
  // (an exporter picks bytes or shorts for the bone numbers mesh by mesh, floats or shares for the weights: only parts
  // that are written alike can be joined)
  scene.traverse((o) => {
    const g = (o as THREE.SkinnedMesh).isSkinnedMesh ? (o as THREE.SkinnedMesh).geometry : null
    if (!g) return
    alike(g, 'skinIndex', Uint16Array)
    alike(g, 'skinWeight', Float32Array)
    alike(g, 'normal', Float32Array)
    alike(g, 'tangent', Float32Array)
    alike(g, 'uv', Float32Array)
  })
  mergeSameMaterial(scene)
  buildLods(scene)
}

/**
 * The same fighter's own materials, once per body (each has its own marks, rim and fade, as a samurai has): the element
 * marks, the rim light and the lent captain's fade. The uniforms hang on `root.userData`, where the game sets them.
 */
export function dressBody(root: THREE.Object3D, mats: Iterable<THREE.MeshStandardMaterial>): void {
  const marksU = (root.userData.marksU = { value: new THREE.Vector4(0, 0, 0, 0) })
  const rimU = (root.userData.rimU = { value: new THREE.Vector4(0, 0, 0, 0) })
  const fadeU = (root.userData.fadeU = { value: 1 })
  const groundU = (root.userData.groundU = { value: 0 })
  for (const mat of mats) {
    if (!mat.isMeshStandardMaterial) continue
    if (/^(coat|under|wrap|leather|guard|armour|trim)/.test(mat.name)) addMarks(mat, marksU)
    // (buttons, piping and buckles are all edge at this size: a rim turns them into a row of white dots)
    addRim(mat, /^(trim|metal|gold|buckle)/.test(mat.name) ? { value: new THREE.Vector4(0, 0, 0, 0) } : rimU, fadeU)
    addArenaLight(mat, groundU, surfacesOf(mat.name))
  }
}

/** Things put on a body later (gear.ts): lit, marked and faded with it. */
export function dressGear(root: THREE.Object3D, mats: Iterable<THREE.MeshStandardMaterial>): void {
  const { marksU, rimU, fadeU, groundU } = root.userData as Record<string, { value: never } | undefined>
  for (const mat of mats) {
    if (marksU && /cloth|^(wrap|leather|armour|trim)/.test(mat.name)) addMarks(mat, marksU)
    if (rimU && fadeU) addRim(mat, /metal|^trim/.test(mat.name) ? { value: new THREE.Vector4(0, 0, 0, 0) } : rimU, fadeU)
    if (groundU) addArenaLight(mat, groundU, surfacesOf(mat.name))
  }
}

function buildCaptain(proto: THREE.Object3D, clips: THREE.AnimationClip[], id: ElementId): Captain | null {
  const root = cloneSkinned(proto) as THREE.Group
  let material: THREE.MeshStandardMaterial | null = null
  let biggest = -1
  root.traverse((o: THREE.Object3D) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh) return
    m.castShadow = true
    m.receiveShadow = true
    m.frustumCulled = false
    // Own material per captain so hit / burn flashes only touch this one. A model can have extra
    // parts on the same skeleton (the Fire captain's hands and gauntlets, tools/rigging/hands.py):
    // the body (the part with the most vertices) is the one that flashes.
    const own = ((Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial).clone()
    own.emissive = new THREE.Color(0x000000)
    m.material = own
    const verts = m.geometry.getAttribute('position').count
    // hair cards (round 5) are not the body, even though they have many vertices
    if (verts > biggest && !own.name.includes('hair')) {
      biggest = verts
      material = own
    }
  })
  if (!material) return null
  const hands: HandRig[] = []
  for (const side of ['l', 'r'] as const) {
    const h = HandRig.build(root, side)
    if (h) hands.push(h)
  }
  tintHands(root, hands)
  dustLacing(root)
  finishElement(root, id)
  addLidShells(root, id)
  warmFace(root)
  root.traverse((o) => {
    // dark-brown hair: warm up the near-black hair colour (multiply, never replace: the base colour darkens the texture)
    const m = o as THREE.Mesh
    const mat = m.isMesh ? (m.material as THREE.MeshStandardMaterial) : null
    if (mat && /hair/.test(mat.name) && !mat.userData.brown && !TRIAL_LOOK) {
      mat.color.multiply(new THREE.Color(HAIR_BROWN[0], HAIR_BROWN[1], HAIR_BROWN[2]))
      mat.userData.brown = true
    }
  })
  if (TRIAL_LOOK) trialFinish(root, id)
  const right = hands.find((h) => h.side === 'r')
  const sword = KATANA ? attachKatana(root, right) : null
  const animator = new CaptainAnimator(root, clips, id)
  animator.sword = sword
  animator.hands = hands
  const sig = modelSig(root)
  for (const h of hands) h.fit(h.side === 'r' ? sword : null, fitCache.get(`${id}-${h.side}`) ?? storedFit(`${id}-${h.side}`, sig))
  for (const h of hands) {
    const key = `${id}-${h.side}`
    if (!fitCache.has(key)) storeFit(key, sig, h.fitted())
    fitCache.set(key, h.fitted())
  }
  return { root, animator, material, lod: new CaptainLod(root, material), clips, id }
}

// ---- Trial people's finish (Tim 16 Dec: "pristine, every minor detail in the characters especially") ----
// The Forge heads came with one red-brown iris for all four, hard cut-out hair, brows and lashes (alpha
// test at 0.4: ragged hairlines and stick lashes) and a heavy hair normal map that made the hair read like
// clay. Done on each captain's own material clones; the recoloured eye texture is made once per element.

/** Each Trial captain's iris (sRGB), after their Forge soldier: Hale hazel, Lin dark brown, Okafor deep brown, Byrne grey-blue. */
export const TRIAL_IRIS: Record<ElementId, number> = { fire: 0x7a5c34, water: 0x5c3f27, earth: 0x4a3120, air: 0x5f7486 }
const irisCache = new Map<ElementId, THREE.Texture>()

function trialIris(src: THREE.Texture, id: ElementId): THREE.Texture | null {
  const hit = irisCache.get(id)
  if (hit) return hit
  const img = src.image as (CanvasImageSource & { width: number; height: number }) | undefined
  if (!img || !img.width || typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  const g = c.getContext('2d', { willReadFrequently: true })
  if (!g) return null
  g.drawImage(img, 0, 0)
  const d = g.getImageData(0, 0, c.width, c.height)
  const t = new THREE.Color(TRIAL_IRIS[id])
  const tr = t.r * 255, tg = t.g * 255, tb = t.b * 255
  const px = d.data
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], gr = px[i + 1], b = px[i + 2]
    const mx = Math.max(r, gr, b), mn = Math.min(r, gr, b)
    const sat = mx > 0 ? (mx - mn) / mx : 0
    // the iris is the saturated red ring; the whites (and their faint veins) stay
    const k = Math.min(1, Math.max(0, (sat - 0.35) / 0.25)) * (r >= gr && r >= b ? 1 : 0)
    if (k <= 0) continue
    // keep the texture's own pattern: its brightness drives the new colour (a lighter ring round the pupil)
    const l = Math.min(1.6, (0.3 * r + 0.59 * gr + 0.11 * b) / 27) // 27: the texture iris's middle brightness
    px[i] = r + (Math.min(255, tr * l) - r) * k
    px[i + 1] = gr + (Math.min(255, tg * l) - gr) * k
    px[i + 2] = b + (Math.min(255, tb * l) - b) * k
  }
  g.putImageData(d, 0, 0)
  const tex = new THREE.CanvasTexture(c)
  tex.flipY = src.flipY
  tex.colorSpace = src.colorSpace
  tex.wrapS = src.wrapS
  tex.wrapT = src.wrapT
  tex.anisotropy = src.anisotropy
  tex.needsUpdate = true
  irisCache.set(id, tex)
  return tex
}

/** The average colour of a texture's opaque texels (linear), or null if it cannot be read. */
function hairColor(map: THREE.Texture | null): THREE.Color | null {
  const img = map?.image as CanvasImageSource | undefined
  if (!img || typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const g = c.getContext('2d', { willReadFrequently: true })
  if (!g) return null
  g.drawImage(img, 0, 0, 32, 32)
  const d = g.getImageData(0, 0, 32, 32).data
  let r = 0, gr = 0, b = 0, w = 0
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255
    if (a < 0.5) continue
    r += d[i] * a
    gr += d[i + 1] * a
    b += d[i + 2] * a
    w += a
  }
  if (w <= 0) return null
  return new THREE.Color().setRGB(r / w / 255, gr / w / 255, b / w / 255, THREE.SRGBColorSpace)
}

function trialFinish(root: THREE.Object3D, id: ElementId): void {
  // the hands keep the samurai's bright pink sheen, made for his pale skin: on a darker Forge face it washed
  // them out to tan. They take the face's own sheen.
  let faceSheen: THREE.Color | null = null
  root.traverse((o) => {
    const mat = (o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).material as THREE.MeshPhysicalMaterial) : null
    if (mat && /face_skin$/.test(mat.name) && mat.sheenColor) faceSheen = mat.sheenColor.clone()
  })
  root.traverse((o) => {
    const mat = (o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).material as THREE.MeshPhysicalMaterial) : null
    if (mat && faceSheen && /hand_skin$/.test(mat.name) && mat.sheenColor) mat.sheenColor.copy(faceSheen)
  })
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const mat = m.material as THREE.MeshPhysicalMaterial
    const n = mat.name ?? ''
    if (/_eyes$/.test(n) && mat.map) {
      const tex = trialIris(mat.map, id)
      if (tex) mat.map = tex
      // a wet eye: a sharp highlight, no sheen
      mat.roughness = 0.08
    } else if (/_(hair|brows|lashes)$/.test(n) && !m.userData.fringe) {
      // two passes: the solid core cut out at 0.5 writes depth (so overlapping layers sort themselves),
      // then a soft fringe blended over the face and the core without writing depth (no ragged hairline,
      // no stick lashes). The fringe shares the geometry, so the levels of detail swap both.
      mat.alphaTest = 0.5
      mat.transparent = false
      if (/_hair$/.test(n)) {
        // the scan's clumpy normal map read as clay: keep half of it, a little glossier, a soft sheen along the strands
        if (mat.normalMap) mat.normalScale.set(0.5, 0.5)
        mat.roughness = 0.55
        if (mat.sheen !== undefined) {
          mat.sheen = Math.max(mat.sheen, 0.35)
          mat.sheenRoughness = 0.45
          // the sheen in the hair's own colour (a grey one turned brown hair ashen)
          const hc = hairColor(mat.map)
          if (hc) mat.sheenColor.copy(hc).multiplyScalar(1.6)
        }
      }
      mat.needsUpdate = true
      const sk = m as THREE.SkinnedMesh
      if (sk.isSkinnedMesh && m.parent) {
        const soft = mat.clone()
        soft.alphaTest = 0.03
        soft.transparent = true
        soft.depthWrite = false
        soft.name = n + '_fringe'
        const f = new THREE.SkinnedMesh(sk.geometry, soft)
        f.name = m.name + '_fringe'
        f.userData.fringe = true
        f.frustumCulled = m.frustumCulled
        f.castShadow = false
        f.receiveShadow = m.receiveShadow
        f.renderOrder = 2
        f.position.copy(m.position)
        f.quaternion.copy(m.quaternion)
        f.scale.copy(m.scale)
        m.parent.add(f)
        f.bind(sk.skeleton, sk.bindMatrix)
        f.bindMode = sk.bindMode
      }
      mat.needsUpdate = true
    }
  })
}

// ---- The Harmonist's look (MASTER_PLAN 9.5) ----------------------------------------------------
// Done on this captain's own materials (loadCaptain clones them), through a uniform, so it costs one
// program per part and nothing per frame. (Until 10 Dec each part took one element's colour.)
// The Harmonist (the master bender) wears a black samurai outfit (Tim, 10 Dec): black lacquered plates
// with a soft gloss, near-black leather lacing and charcoal cloth. The texture's own shading is kept
// (multiplied into the black) so the lacing, plate edges and folds still read; gold trim and the medallion
// (which glows in the element being bent) stay as they are.
const HARM_PARTS: [RegExp, number, number | null][] = [
  // [material name, colour, roughness (null: keep)]. The model's lacquer is a metal (metalness 1), which
  // would mirror the sky and read navy blue at dusk; real lacquer is not a metal, so it becomes a
  // dielectric with a soft gloss.
  [/(torso|limb|leg|gauntlet)_lacquer/, 0x141416, 0.52],
  [/(^|_)fabric$|torso_cloth/, 0x1d1c20, null],
  [/leather$/, 0x1b1714, null],
  // character-forge's fighters: the cloth, and the plates over it
  [/^(coat|under|wrap)$/, 0x1a191d, null],
  [/^(guard|armour)$/, 0x141416, 0.52],
]
const HARM_FRAG = `
  float ebHl = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  diffuseColor.rgb = uHarm * (0.35 + 2.4 * ebHl);`

// (a part's own colour may be painted on its corners as well: only how light it is counts)
const HARM_SHADE = `
  #ifdef USE_COLOR
  diffuseColor.rgb *= dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
  #endif`

/** The Harmonist's black on one material, once (a part that has none keeps its own look). */
export function blacken(mat: THREE.MeshStandardMaterial): void {
  if (mat.userData.harm) return
  mat.userData.harm = true
  const part = HARM_PARTS.find(([re]) => re.test(mat.name ?? ''))
  if (!part) return
  const tint = new THREE.Color(part[1])
  const prev = mat.onBeforeCompile
  const prevKey = mat.customProgramCacheKey()
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r)
    sh.uniforms.uHarm = { value: tint }
    sh.fragmentShader = 'uniform vec3 uHarm;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + HARM_FRAG).replace('#include <color_fragment>', HARM_SHADE)
  }
  mat.customProgramCacheKey = () => prevKey + '|eb-harm-black'
  // drop the Earth / Water lacquer tints (finishElement): the black replaces them
  mat.color.setRGB(1, 1, 1)
  if (part[2] !== null) {
    mat.metalness = 0
    mat.metalnessMap = null
    mat.roughness = part[2]
    mat.roughnessMap = null
    // the dusk sky is bright blue: a full-strength reflection turned the black plates navy
    mat.envMapIntensity = 0.35
  }
  mat.needsUpdate = true
}

/** Dress a captain in the Harmonist's black outfit (once) and set its medallion and moves to `el`. */
export function harmonizeCaptain(c: Captain, el: ElementId): void {
  const root = c.root
  if (!root.userData.harmDone) {
    root.userData.harmDone = true
    const mats = new Set<THREE.MeshStandardMaterial>()
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh && m.material && !Array.isArray(m.material)) mats.add(m.material as THREE.MeshStandardMaterial)
    })
    for (const mat of mats) blacken(mat)
  }
  root.userData.harmEl = el
  c.animator.element = el
  c.animator.stance = EMBLEM_GLOW[el]
}

// A drawn katana in the right hand: the handle lies across the palm in the crease at the base of the
// fingers (so the fingers can wrap it), the guard just past the index finger, the blade out past the
// thumb side.
function attachKatana(root: THREE.Object3D, rig: HandRig | undefined): THREE.Object3D | null {
  const hand = root.getObjectByName('hand_r')
  const index = root.getObjectByName('index_01_r')
  const pinky = root.getObjectByName('pinky_01_r')
  const middle = root.getObjectByName('middle_01_r')
  if (!hand || !index || !pinky || !middle) return null
  root.updateMatrixWorld(true)
  const inv = new THREE.Matrix4().copy(hand.matrixWorld).invert()
  const p = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv)
  const handScale = new THREE.Vector3().setFromMatrixScale(hand.matrixWorld).x || 1
  let across = p(index).sub(p(pinky)).normalize()
  let grip = p(index).add(p(pinky)).multiplyScalar(0.5).lerp(new THREE.Vector3(), 0.35)
  if (rig) {
    // In hand space (unscaled directions; distances divided by the hand's scale).
    across = rig.across.clone()
    const centre = p(index).add(p(pinky)).add(p(middle)).multiplyScalar(1 / 3)
    const reach = p(index).distanceTo(p(pinky)) * 0.5 + FINGER_R / handScale
    grip = centre
      .addScaledVector(rig.palm, (FINGER_R + HANDLE_R + 0.004) / handScale)
      .addScaledVector(rig.along, -0.006 / handScale)
      // guard (0.085 up the handle) sits 1.5 cm past the index finger's edge
      .addScaledVector(across, reach + 0.015 / handScale - 0.085 / handScale)
  }
  const sword = new THREE.Group()
  const steel = new THREE.MeshStandardMaterial({ color: 0xd8dde3, metalness: 0.9, roughness: 0.22 })
  const wrap = new THREE.MeshStandardMaterial({ color: 0x1a1412, roughness: 0.8 })
  const gold = new THREE.MeshStandardMaterial({ color: 0xb08a3a, metalness: 0.8, roughness: 0.35 })
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.74, 0.032), steel)
  blade.position.y = 0.46
  const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.012, 14), gold)
  tsuba.position.y = 0.085
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(HANDLE_R, HANDLE_R, 0.24, 10), wrap)
  handle.position.y = -0.02
  for (const m of [blade, tsuba, handle]) {
    m.castShadow = true
    sword.add(m)
  }
  sword.position.copy(grip)
  sword.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), across)
  if (rig) {
    // Cutting edge toward the knuckles (forward of the fist), flats facing the palm and the back of the hand.
    const edge = new THREE.Vector3(0, 0, 1).applyQuaternion(sword.quaternion)
    const want = rig.along.clone().addScaledVector(across, -rig.along.dot(across)).normalize()
    const ang = Math.atan2(new THREE.Vector3().crossVectors(edge, want).dot(across), edge.dot(want))
    sword.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(across, ang))
  }
  sword.scale.setScalar(1 / handScale)
  sword.userData.baseScale = 1 / handScale
  hand.add(sword)
  return sword
}

// ---- hands: finger posing on the UAL skeleton (MASTER_PLAN 1.1) ----

// The katana handle's radius (m) and the finger thickness used to wrap it.
const HANDLE_R = 0.017
const FINGER_R = 0.0095
// Per model and hand, the fitted grip and fist (fitting is a small search; clones share the result).
interface Fitted {
  grip: HandCurls
  fist: HandCurls
}
const fitCache = new Map<string, Fitted>()

// Smoothness pass: fitting a model's hands takes ~0.3 s of a desktop's CPU per element (far more on a phone)
// on every open; the result only depends on the model, so it is kept on the device (`eb_handfit`) with the
// model's vertex counts, and fitted again when a model changes.
const FIT_STORE = 'eb_handfit'
function modelSig(root: THREE.Object3D): string {
  const n: number[] = []
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (m.isSkinnedMesh) n.push(m.geometry.getAttribute('position').count)
  })
  return n.join('.')
}
function readFits(): Record<string, { sig: string; fit: Fitted }> {
  try {
    const raw = localStorage.getItem(FIT_STORE)
    return raw ? (JSON.parse(raw) as Record<string, { sig: string; fit: Fitted }>) : {}
  } catch {
    return {}
  }
}
function storedFit(key: string, sig: string): Fitted | undefined {
  const e = readFits()[key]
  return e && e.sig === sig && e.fit?.grip && e.fit?.fist ? e.fit : undefined
}
function storeFit(key: string, sig: string, fit: Fitted): void {
  try {
    const all = readFits()
    all[key] = { sig, fit }
    localStorage.setItem(FIT_STORE, JSON.stringify(all))
  } catch {
    /* storage full or blocked: fit again next time */
  }
}

interface Joint {
  bone: THREE.Object3D
  rest: THREE.Quaternion
  curl: THREE.Vector3 // bend toward the palm, in the bone's own frame
  side: THREE.Vector3 // fan sideways (knuckle only) / swing across the palm (thumb base)
}

/**
 * One hand's fingers. Built from the bind pose: for every finger joint, the axis that bends it toward
 * the palm (so it works on any model rigged to this skeleton, whatever the bones' local axes are).
 * Each frame the finger bones are set from rest + curl, eased toward the wanted shape, after the
 * animation mixer (the clips' own finger keys are mostly flat hands, so they are replaced).
 */
export class HandRig {
  readonly fingers = new Map<string, Joint[]>()
  grip: HandCurls = copyCurls(SHAPES.grip)
  fist: HandCurls = copyCurls(SHAPES.fist)
  cur: HandCurls = copyCurls(SHAPES.relaxed)
  /** Thumb tip of the flesh (which sits off the thumb bones, see build), in thumb_03's frame. */
  thumbTip = new THREE.Vector3()
  thumbMid = new THREE.Vector3() // middle of the flesh's last segment, in thumb_02's frame
  private q = new THREE.Quaternion()
  private q2 = new THREE.Quaternion()

  private constructor(
    readonly side: 'l' | 'r',
    readonly hand: THREE.Object3D,
    /** Palm-side normal, thumb side and finger direction, in the hand bone's frame. */
    readonly palm: THREE.Vector3,
    readonly across: THREE.Vector3,
    readonly along: THREE.Vector3,
  ) {}

  static build(root: THREE.Object3D, side: 'l' | 'r'): HandRig | null {
    const get = (n: string) => root.getObjectByName(`${n}_${side}`)
    const hand = get('hand')
    if (!hand) return null
    root.updateMatrixWorld(true)
    const P = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())
    const k1: Record<string, THREE.Vector3> = {}
    for (const f of FINGERS) {
      const b = get(`${f}_01`)
      if (!b) return null
      k1[f] = P(b)
    }
    const thumb3 = get('thumb_03')
    if (!thumb3) return null
    const H = P(hand)
    const knuckles = new THREE.Vector3()
    for (const f of FINGERS) knuckles.add(k1[f])
    knuckles.multiplyScalar(1 / FINGERS.length)
    const along = knuckles.clone().sub(H).normalize()
    const across = k1.index.clone().sub(k1.pinky)
    across.addScaledVector(along, -across.dot(along)).normalize()
    const palm = new THREE.Vector3().crossVectors(along, across).normalize()
    if (palm.dot(P(thumb3).sub(H)) < 0) palm.negate()

    const toLocal = (o: THREE.Object3D, v: THREE.Vector3) =>
      v.clone().applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize()
    const handQ = hand.getWorldQuaternion(new THREE.Quaternion()).invert()
    const rig = new HandRig(side, hand, palm.clone().applyQuaternion(handQ), across.clone().applyQuaternion(handQ), along.clone().applyQuaternion(handQ))

    // The skeleton's thumb is splayed far out in front of the palm; the model's thumb flesh was swung
    // in toward the palm and fingers about thumb_01 (tools/rigging/hands.py, same formula). Bend and
    // measure the thumb along its flesh, not its bones.
    const tb = [1, 2, 3].map((i) => get(`thumb_0${i}`))
    const tLeaf = get('thumb_04_leaf')
    if (tb.some((b) => !b) || !tLeaf) return null
    const tp = [...tb.map((b) => P(b!)), P(tLeaf)]
    const td = tp[3].clone().sub(tp[0]).normalize()
    const want = td.clone().addScaledVector(palm, -td.dot(palm) * 0.55).addScaledVector(along, 0.25).normalize()
    const swing = new THREE.Quaternion().setFromUnitVectors(td, want)
    const flesh = tp.map((q) => q.clone().sub(tp[0]).applyQuaternion(swing).add(tp[0]))
    rig.thumbTip.copy(tb[2]!.worldToLocal(flesh[3].clone()))
    rig.thumbMid.copy(tb[1]!.worldToLocal(flesh[2].clone().lerp(flesh[3], 0.5)))

    for (const f of [...FINGERS, 'thumb']) {
      const chain: Joint[] = []
      for (let i = 1; i <= 3; i++) {
        const bone = get(`${f}_0${i}`)
        const next = get(`${f}_0${i + 1}`) ?? get(`${f}_0${i + 1}_leaf`) ?? get(`${f}_04_leaf`)
        if (!bone || !next) return null
        const d = f === 'thumb' ? flesh[i].clone().sub(flesh[i - 1]).normalize() : P(next).sub(P(bone)).normalize()
        let bendTo = palm
        let sideAxis: THREE.Vector3
        if (f === 'thumb') {
          // The thumb folds across the palm toward the little finger, and swings in about the hand's
          // long axis (opposition), turning its pad to face the fingers.
          bendTo = palm.clone().multiplyScalar(0.55).addScaledVector(across, -1).normalize()
          sideAxis = along.clone()
          // sign: a positive swing must move the tip toward the palm side
          const t = new THREE.Vector3().crossVectors(sideAxis, d)
          if (t.dot(palm) < 0) sideAxis.negate()
        } else {
          // Fanning: a positive spread moves the finger toward the thumb side.
          sideAxis = palm.clone()
          const t = new THREE.Vector3().crossVectors(sideAxis, d)
          if (t.dot(across) < 0) sideAxis.negate()
        }
        // Turning about a = d x n moves d toward n.
        const curl = new THREE.Vector3().crossVectors(d, bendTo)
        if (curl.lengthSq() < 1e-8) return null
        chain.push({ bone, rest: bone.quaternion.clone(), curl: toLocal(bone, curl), side: toLocal(bone, sideAxis) })
      }
      rig.fingers.set(f, chain)
    }
    return rig
  }

  private setChain(chain: Joint[], c1: number, c2: number, c3: number, side: number): void {
    const cs = [c1, c2, c3]
    for (let i = 0; i < 3; i++) {
      const j = chain[i]
      this.q.setFromAxisAngle(j.curl, cs[i])
      j.bone.quaternion.copy(j.rest).multiply(this.q)
      if (i === 0 && side !== 0) {
        this.q2.setFromAxisAngle(j.side, side)
        j.bone.quaternion.multiply(this.q2)
      }
    }
  }

  /** Apply an exact set of curls (no easing). */
  apply(c: HandCurls): void {
    for (const f of FINGERS) {
      const v = c.fingers[f]
      this.setChain(this.fingers.get(f)!, v.c1, v.c2, v.c3, v.spread)
    }
    const t = c.thumb
    this.setChain(this.fingers.get('thumb')!, t.c1, t.c2, t.c3, t.oppose)
  }

  /** Ease toward `shape` (k = share of the way this frame) and pose the bones. */
  update(shape: HandShape, k: number): void {
    blendCurls(this.cur, shape === 'grip' ? this.grip : shape === 'fist' ? this.fist : SHAPES[shape], k)
    this.apply(this.cur)
  }

  fitted(): Fitted {
    return { grip: copyCurls(this.grip), fist: copyCurls(this.fist) }
  }

  /**
   * Fit this model's hand: the fingers wrap the katana handle (right hand), and the thumb closes over
   * the index finger in the fist and over the fingers on the handle. Done once per model, in the bind
   * pose (finger shapes are relative to the hand, so they hold in every animation).
   */
  fit(sword: THREE.Object3D | null, cached?: Fitted): void {
    if (cached) {
      this.grip = copyCurls(cached.grip)
      this.fist = copyCurls(cached.fist)
      return
    }
    const W = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())
    const leafOf = (chain: Joint[]) => chain[2].bone.children[0] ?? chain[2].bone
    const handQ = this.hand.getWorldQuaternion(new THREE.Quaternion())
    const across = this.across.clone().applyQuaternion(handQ)
    const palm = this.palm.clone().applyQuaternion(handQ)

    // ---- fingers around the handle ----
    if (sword) {
      const axisP = W(sword)
      const axisD = new THREE.Vector3(0, 1, 0).applyQuaternion(sword.getWorldQuaternion(new THREE.Quaternion())).normalize()
      const dist = (p: THREE.Vector3) => {
        const v = p.sub(axisP)
        return v.addScaledVector(axisD, -v.dot(axisD)).length()
      }
      const touch = HANDLE_R + FINGER_R
      for (const f of FINGERS) {
        const chain = this.fingers.get(f)!
        const base = SHAPES.grip.fingers[f]
        let best = 1
        let bestErr = Infinity
        for (let s = 0.4; s <= 1.5; s += 0.02) {
          this.setChain(chain, base.c1 * s, base.c2 * s, base.c3 * s, 0)
          this.hand.updateMatrixWorld(true)
          const m = dist(W(chain[1].bone))
          const e = dist(W(chain[2].bone))
          const t = dist(W(leafOf(chain)))
          // sinking into the handle costs a lot; floating off it costs a little
          const sink = Math.max(0, touch - m) + Math.max(0, touch - e) + Math.max(0, touch - t)
          const err = sink * 6 + Math.abs(e - touch) + Math.abs(t - touch) * 0.6
          if (err < bestErr) {
            bestErr = err
            best = s
          }
        }
        this.grip.fingers[f] = { c1: base.c1 * best, c2: base.c2 * best, c3: base.c3 * best, spread: 0 }
      }
    }

    // ---- thumb: search swing (opposition) and curl so the tip lands on its target ----
    const thumb = this.fingers.get('thumb')!
    const fitThumb = (shape: HandCurls, target: () => THREE.Vector3, avoid: (p: THREE.Vector3) => number) => {
      this.apply(shape)
      this.hand.updateMatrixWorld(true)
      const goal = target()
      const tip = new THREE.Vector3()
      const mid = new THREE.Vector3()
      // Three numbers: swing across the palm (o), bend at the base (b), bend of the two end joints (k).
      const score = (o: number, b: number, k: number) => {
        this.setChain(thumb, b, 0.75 * k, 0.55 * k, o)
        thumb[0].bone.updateMatrixWorld(true)
        tip.copy(this.thumbTip)
        thumb[2].bone.localToWorld(tip)
        mid.copy(this.thumbMid)
        thumb[1].bone.localToWorld(mid)
        return tip.distanceTo(goal) + avoid(mid) + avoid(tip)
      }
      let best = { o: 0, b: 0, k: 0 }
      let bestErr = Infinity
      // coarse, then twice finer around the best
      for (const [span, step] of [[0, 0.2], [0.2, 0.05], [0.05, 0.0125]]) {
        const c = { ...best }
        const range = (v: number, lo: number, hi: number) => (span === 0 ? [lo, hi] : [Math.max(lo, v - span), Math.min(hi, v + span)])
        const [o0, o1] = range(c.o, -1.6, 1.8)
        const [b0, b1] = range(c.b, -0.8, 1.2)
        const [k0, k1] = range(c.k, -0.2, 1.6)
        for (let o = o0; o <= o1 + 1e-6; o += step)
          for (let b = b0; b <= b1 + 1e-6; b += step)
            for (let k = k0; k <= k1 + 1e-6; k += step) {
              const e = score(o, b, k)
              if (e < bestErr) {
                bestErr = e
                best = { o, b, k }
              }
            }
      }
      shape.thumb = { c1: best.b, c2: 0.75 * best.k, c3: 0.55 * best.k, oppose: best.o }
    }
    const index = this.fingers.get('index')!
    const middle = this.fingers.get('middle')!
    // Fist: the thumb pad lies across the middle segments of the index and middle fingers.
    const fingerAt = (chain: Joint[]) => W(chain[1].bone).lerp(W(chain[2].bone), 0.5)
    fitThumb(
      this.fist,
      () => fingerAt(index).lerp(fingerAt(middle), 0.45).addScaledVector(palm, FINGER_R * 1.7),
      (p) => {
        // keep the thumb out of the curled fingers
        const near = Math.min(fingerAt(index).distanceTo(p), fingerAt(middle).distanceTo(p))
        return Math.max(0, FINGER_R * 1.6 - near) * 4
      },
    )
    // Grip: the thumb wraps the far side of the handle and rests on the index finger's end segment.
    if (sword) {
      const axisP = W(sword)
      const axisD = new THREE.Vector3(0, 1, 0).applyQuaternion(sword.getWorldQuaternion(new THREE.Quaternion())).normalize()
      const sink = (p: THREE.Vector3) => {
        const v = p.sub(axisP)
        const d = v.addScaledVector(axisD, -v.dot(axisD)).length()
        return Math.max(0, HANDLE_R + FINGER_R * 1.1 - d) * 8
      }
      this.apply(this.grip)
      this.hand.updateMatrixWorld(true)
      fitThumb(this.grip, () => W(index[2].bone).lerp(W(leafOf(index)), 0.4).addScaledVector(across, FINGER_R * 1.2), sink)
    }
    this.apply(this.cur)
    this.hand.updateMatrixWorld(true)
  }
}

/**
 * Skin detail baked into the hand's vertex colours (once per model; clones share the geometry):
 * warm, slightly red fingertips and palm (light passing through skin), darker skin over the knuckles,
 * faint creases at the finger joints on the palm side, and a pale moon at the base of each nail.
 * Needs the bind pose (call before any finger posing).
 */
function tintHands(root: THREE.Object3D, rigs: HandRig[]): void {
  if (rigs.length === 0) return
  root.updateMatrixWorld(true)
  // Per hand: palm normal (world) and the finger joints.
  const joints: { p: THREE.Vector3; palm: THREE.Vector3; knuckle: boolean }[] = []
  const palms = new Map<string, THREE.Vector3>()
  for (const r of rigs) {
    const palm = r.palm.clone().applyQuaternion(r.hand.getWorldQuaternion(new THREE.Quaternion()))
    palms.set(r.side, palm)
    for (const f of FINGERS) {
      const chain = r.fingers.get(f)!
      chain.forEach((j, i) => joints.push({ p: j.bone.getWorldPosition(new THREE.Vector3()), palm, knuckle: i < 2 }))
    }
  }
  const v = new THREE.Vector3()
  const n = new THREE.Vector3()
  const smooth = (e0: number, e1: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)
  }
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh) return
    const name = ((Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material).name
    const isSkin = name.includes('hand_skin')
    const isNail = name.includes('hand_nail')
    if (!isSkin && !isNail) return
    const g = m.geometry
    if (g.userData.handTint) return
    const col = g.getAttribute('color') as THREE.BufferAttribute | undefined
    const nor = g.getAttribute('normal') as THREE.BufferAttribute | undefined
    const si = g.getAttribute('skinIndex') as THREE.BufferAttribute
    const sw = g.getAttribute('skinWeight') as THREE.BufferAttribute
    if (!col || !nor || !si || !sw) return
    g.userData.handTint = true
    const bones = m.skeleton.bones
    const normalM = new THREE.Matrix3().getNormalMatrix(m.matrixWorld)
    // nail base: the lowest end of each nail along its finger, per distal bone
    const nailRange = new Map<THREE.Object3D, [number, number]>()
    const along = (i: number, b: THREE.Object3D) => {
      m.getVertexPosition(i, v)
      m.localToWorld(v)
      const child = b.children[0]
      if (!child) return 0
      const a = b.getWorldPosition(new THREE.Vector3())
      const d = child.getWorldPosition(new THREE.Vector3()).sub(a)
      return v.clone().sub(a).dot(d) / Math.max(1e-6, d.lengthSq())
    }
    const domBone = (i: number) => {
      let best = 0
      for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k
      return bones[si.getComponent(i, best)]
    }
    if (isNail) {
      for (let i = 0; i < col.count; i++) {
        const b = domBone(i)
        if (!b) continue
        const t = along(i, b)
        const r = nailRange.get(b) ?? [Infinity, -Infinity]
        nailRange.set(b, [Math.min(r[0], t), Math.max(r[1], t)])
      }
    }
    for (let i = 0; i < col.count; i++) {
      let r = 1
      let gg = 1
      let bb = 1
      const b = domBone(i)
      if (isNail) {
        const range = b ? nailRange.get(b) : undefined
        if (b && range) {
          const u = (along(i, b) - range[0]) / Math.max(1e-6, range[1] - range[0])
          // lunula (pale moon) at the base, a slightly whiter free edge at the tip
          const moon = 1 - smooth(0.12, 0.3, u)
          const edge = smooth(0.85, 1, u)
          const k = Math.max(moon * 0.9, edge * 0.6)
          r += 0.16 * k
          gg += 0.2 * k
          bb += 0.22 * k
        }
      } else {
        m.getVertexPosition(i, v)
        m.localToWorld(v)
        n.fromBufferAttribute(nor, i).applyMatrix3(normalM).normalize()
        const side = b && b.name.endsWith('_l') ? 'l' : 'r'
        const palm = palms.get(side)!
        const palmSide = smooth(-0.1, 0.5, n.dot(palm))
        // fingertips: weight on the end segment bones
        let tip = 0
        for (let k = 0; k < 4; k++) {
          const bn = bones[si.getComponent(i, k)]
          if (bn && /_03_[lr]$/.test(bn.name)) tip += sw.getComponent(i, k)
        }
        // knuckles (back of the hand side) and creases (palm side), by distance to the joints
        let knuck = 0
        let crease = 0
        for (const j of joints) {
          if (j.palm !== palm) continue
          const d = v.distanceTo(j.p)
          if (d > 0.02) continue
          const near = 1 - smooth(0.006, 0.016, d)
          if (j.knuckle) knuck = Math.max(knuck, near * (1 - palmSide))
          crease = Math.max(crease, (1 - smooth(0.003, 0.009, d)) * palmSide)
        }
        const warm = Math.max(tip * 0.9, palmSide * 0.5)
        r *= 1 + 0.07 * warm
        gg *= 1 - 0.035 * warm
        bb *= 1 - 0.06 * warm
        const dark = 0.16 * knuck + 0.1 * crease
        r *= 1 - dark
        gg *= 1 - dark * 1.15
        bb *= 1 - dark * 1.15
      }
      col.setXYZ(i, Math.min(1.3, col.getX(i) * r), Math.min(1.3, col.getY(i) * gg), Math.min(1.3, col.getZ(i) * bb))
    }
    col.needsUpdate = true
  })
}

// ---- hanging armour: shoulder guards (sode, 1.2) and waist guards (kusazuri, 1.3) ----
//
// The models weight the sode rigidly to the upper arms and the kusazuri rigidly to the pelvis, so the
// sode stuck out like wings when the arm lifted and the thighs went straight through the kusazuri in
// kicks and wide stances. Real ones hang from cords. At load each model gets extra bones for them (the
// skeleton, clips and every other part are unchanged) and their vertices move onto those bones. Every
// frame each bone (HangSpring) follows its body part some of the way, hangs a little toward gravity,
// swings behind on a damped spring, and is pushed out of the limbs it would otherwise cut through.

// Shoulder guards: lacquer, gold trim and lacing at least SODE_MIN_R (m) out from the upper arm's
// bone, between these fractions of the upper arm's length (top = 0).
const SODE_MATS = ['limb_lacquer', 'gold', 'leather']
const SODE_MIN_R = 0.095
const SODE_T: [number, number] = [-0.35, 0.75]
// Waist guards: lacquer, gold, lacing and cloth panels below the belt, at least PANEL_MIN_R out from
// the body's middle, split into PANELS soft sectors around the waist (blended by angle: no seams).
const PANEL_MATS = ['torso_lacquer', 'gold', 'leather', 'torso_cloth']
const PANEL_MIN_R = 0.19
const PANELS = 6

interface HangSpec {
  follow: string // the body part it follows (the bone's parent is its anchor)
  followShare: number // 0 = hangs from the anchor only, 1 = moves fully with `follow`
  gravity: number // 0..1: how much it keeps hanging down when the anchor tilts
  k: number // spring stiffness
  damp: number // share of critical damping (below 1: a little overshoot)
  max: number // radians it may lag behind its target
  offset: number[] // follow-bone rest world rotation^-1 * this bone's rest world rotation
  up: number[] // world up in the anchor's rest frame
  sample: number[] // a point on the part (this bone's frame) that must stay clear of the limbs
  limbs: [string, string, number][] // limb segments (from bone, to bone) and the clearance to keep
  wind?: number // radians of gentle sway (hair in the breeze)
}

interface Pick {
  m: THREE.SkinnedMesh
  i: number
  p: THREE.Vector3
}

function meshMat(m: THREE.SkinnedMesh): string {
  return ((Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material).name
}

function segDist(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): number {
  const ab = b.clone().sub(a)
  const t = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / Math.max(1e-9, ab.lengthSq())))
  return a.clone().addScaledVector(ab, t).distanceTo(p)
}

function addHangBones(scene: THREE.Object3D): void {
  if (scene.userData.hang) return
  scene.userData.hang = true
  scene.updateMatrixWorld(true)
  const meshes: THREE.SkinnedMesh[] = []
  scene.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh)
  })
  if (meshes.length === 0) return
  const W = (n: string) => scene.getObjectByName(n)?.getWorldPosition(new THREE.Vector3()) ?? null
  const v = new THREE.Vector3()
  const weightOn = (m: THREE.SkinnedMesh, i: number, names: string[]) => {
    const si = m.geometry.getAttribute('skinIndex')
    const sw = m.geometry.getAttribute('skinWeight')
    let w = 0
    for (let k = 0; k < 4; k++) {
      const b = m.skeleton.bones[si.getComponent(i, k)]
      if (b && names.includes(b.name)) w += sw.getComponent(i, k)
    }
    return w
  }
  // Each new bone: its spec, and the vertices (with a share each) it takes over from `from` bones.
  const made: { bone: THREE.Bone; from: string[]; picks: { m: THREE.SkinnedMesh; i: number; share: number }[] }[] = []
  const makeBone = (
    name: string,
    parent: THREE.Object3D,
    pivot: THREE.Vector3,
    restWorldQ: THREE.Quaternion,
    spec: Omit<HangSpec, 'offset' | 'up' | 'sample' | 'limbs'>,
    sampleWorld: THREE.Vector3,
    limbs: [string, string][],
  ) => {
    const bone = new THREE.Bone()
    bone.name = name
    parent.add(bone)
    bone.position.copy(parent.worldToLocal(pivot.clone()))
    bone.quaternion.copy(parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(restWorldQ))
    bone.updateMatrixWorld(true)
    const followQ = scene.getObjectByName(spec.follow)!.getWorldQuaternion(new THREE.Quaternion())
    const offset = followQ.invert().multiply(restWorldQ)
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(parent.getWorldQuaternion(new THREE.Quaternion()).invert())
    const full: HangSpec = {
      ...spec,
      offset: offset.toArray() as number[],
      up: up.toArray(),
      sample: bone.worldToLocal(sampleWorld.clone()).toArray(),
      limbs: limbs.map(([f, t]) => [f, t, segDist(sampleWorld, W(f)!, W(t)!) * 0.92] as [string, string, number]),
    }
    bone.userData.hang = full
    return bone
  }

  // ---- shoulder guards ----
  for (const side of ['l', 'r']) {
    const ua = scene.getObjectByName(`upperarm_${side}`)
    const cl = scene.getObjectByName(`clavicle_${side}`)
    const a = W(`upperarm_${side}`)
    const e = W(`lowerarm_${side}`)
    if (!ua || !cl || !a || !e) continue
    const ax = e.clone().sub(a)
    const len = ax.length()
    ax.normalize()
    const picks: (Pick & { t: number })[] = []
    for (const m of meshes) {
      if (!SODE_MATS.some((k) => meshMat(m).includes(k))) continue
      for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
        if (weightOn(m, i, [ua.name, cl.name]) < 0.3) continue
        m.getVertexPosition(i, v)
        m.localToWorld(v)
        const rel = v.clone().sub(a)
        const t = rel.dot(ax) / len
        const r = rel.addScaledVector(ax, -rel.dot(ax)).length()
        if (r < SODE_MIN_R || t < SODE_T[0] || t > SODE_T[1]) continue
        picks.push({ m, i, t, p: v.clone() })
      }
    }
    if (picks.length < 50) continue
    const tMin = Math.min(...picks.map((q) => q.t))
    const pivot = mean(picks.filter((q) => q.t < tMin + 0.08).map((q) => q.p))
    const centre = mean(picks.map((q) => q.p))
    const bone = makeBone(
      `sode_${side}`,
      cl,
      pivot,
      ua.getWorldQuaternion(new THREE.Quaternion()),
      { follow: ua.name, followShare: 0.7, gravity: 0, k: 170, damp: 0.6, max: 0.55 },
      centre,
      [[`upperarm_${side}`, `lowerarm_${side}`]],
    )
    made.push({ bone, from: [ua.name, cl.name], picks: picks.map((q) => ({ m: q.m, i: q.i, share: 1 })) })
  }

  // ---- waist guards ----
  const pelvis = scene.getObjectByName('pelvis')
  const pel = W('pelvis')
  const knee = W('calf_l')
  if (pelvis && pel && knee) {
    const from = ['pelvis', 'spine_01', 'thigh_l', 'thigh_r']
    const picks: (Pick & { ang: number })[] = []
    for (const m of meshes) {
      if (!PANEL_MATS.some((k) => meshMat(m).includes(k))) continue
      for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
        m.getVertexPosition(i, v)
        m.localToWorld(v)
        if (v.y > pel.y || v.y < knee.y + 0.05) continue
        const r = Math.hypot(v.x - pel.x, v.z - pel.z)
        if (r < PANEL_MIN_R) continue
        if (weightOn(m, i, from) < 0.6 || weightOn(m, i, ['pelvis']) < 0.3) continue
        picks.push({ m, i, p: v.clone(), ang: Math.atan2(v.x - pel.x, v.z - pel.z) })
      }
    }
    if (picks.length > 100) {
      const step = (Math.PI * 2) / PANELS
      const pelQ = pelvis.getWorldQuaternion(new THREE.Quaternion())
      const sectorOf = (ang: number) => (((ang / step) % PANELS) + PANELS) % PANELS
      const bones: (THREE.Bone | null)[] = []
      for (let k = 0; k < PANELS; k++) {
        const inSector = picks.filter((q) => {
          const d = Math.abs(((q.ang - k * step + Math.PI * 3) % (Math.PI * 2)) - Math.PI)
          return d < step * 0.5
        })
        if (inSector.length < 12) {
          bones.push(null)
          continue
        }
        const yMax = Math.max(...inSector.map((q) => q.p.y))
        const yMin = Math.min(...inSector.map((q) => q.p.y))
        const top = inSector.filter((q) => q.p.y > yMax - 0.04).map((q) => q.p)
        const rTop = top.reduce((s2, q) => s2 + Math.hypot(q.x - pel.x, q.z - pel.z), 0) / top.length
        const pivot = new THREE.Vector3(pel.x + Math.sin(k * step) * rTop, yMax, pel.z + Math.cos(k * step) * rTop)
        const hem = mean(inSector.filter((q) => q.p.y < yMin + 0.06).map((q) => q.p))
        bones.push(
          makeBone(
            `kusazuri_${k}`,
            pelvis,
            pivot,
            pelQ,
            { follow: 'pelvis', followShare: 1, gravity: 0.5, k: 140, damp: 0.5, max: 0.6 },
            hem,
            [
              ['thigh_l', 'calf_l'],
              ['thigh_r', 'calf_r'],
            ],
          ),
        )
      }
      // soft sectors: each vertex shared between the two nearest panel bones by angle
      const shares = new Map<THREE.Bone, { m: THREE.SkinnedMesh; i: number; share: number }[]>()
      for (const q of picks) {
        const s2 = sectorOf(q.ang)
        const a0 = Math.floor(s2) % PANELS
        const a1 = (a0 + 1) % PANELS
        const f = s2 - Math.floor(s2)
        for (const [k, w] of [
          [a0, 1 - f],
          [a1, f],
        ] as [number, number][]) {
          const b = bones[k] ?? bones[k === a0 ? a1 : a0]
          if (!b || w < 0.01) continue
          let list = shares.get(b)
          if (!list) shares.set(b, (list = []))
          list.push({ m: q.m, i: q.i, share: w })
        }
      }
      for (const b of bones) if (b) made.push({ bone: b, from, picks: shares.get(b) ?? [] })
    }
  }

  // ---- face (1.4): eyes, lids, brows; the topknot's tail ----
  const head = scene.getObjectByName('Head')
  const hp = W('Head')
  if (head && hp) {
    const headQ = head.getWorldQuaternion(new THREE.Quaternion())
    const byMat = (k: string) => meshes.filter((m) => meshMat(m).includes(k))
    const smooth = (e0: number, e1: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
      return t * t * (3 - 2 * t)
    }
    const plain = (name: string, pos: THREE.Vector3, face: Record<string, unknown>) => {
      const b = new THREE.Bone()
      b.name = name
      head.add(b)
      b.position.copy(head.worldToLocal(pos.clone()))
      b.quaternion.identity() // same frame as the head
      b.updateMatrixWorld(true)
      // the face's sideways / up / forward axes in this bone's (the head's) frame
      const inv = headQ.clone().invert()
      b.userData.face = {
        ...face,
        x: new THREE.Vector3(1, 0, 0).applyQuaternion(inv).toArray(),
        y: new THREE.Vector3(0, 1, 0).applyQuaternion(inv).toArray(),
        z: new THREE.Vector3(0, 0, 1).applyQuaternion(inv).toArray(),
      }
      return b
    }
    const eyesM = byMat('eyes')
    const skinM = byMat('face_skin')
    const browM = byMat('brows')
    for (const side of [1, -1]) {
      const tag = side > 0 ? 'l' : 'r'
      // eyeball: every eye vertex on this side of the face
      const eyePicks: { m: THREE.SkinnedMesh; i: number; p: THREE.Vector3 }[] = []
      for (const m of eyesM)
        for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
          m.getVertexPosition(i, v)
          m.localToWorld(v)
          if (Math.sign(v.x - hp.x) === side) eyePicks.push({ m, i, p: v.clone() })
        }
      if (eyePicks.length < 20) continue
      let C = mean(eyePicks.map((q) => q.p))
      // the eyeball's radius: the median distance (a few cornea vertices stand further out)
      const ds = eyePicks.map((q) => q.p.distanceTo(C)).sort((a, b) => a - b)
      let eyeR = ds[Math.floor(ds.length / 2)]
      // Trial (Tim 16 Dec, "pristine ... especially the characters"): a Forge eye is only the front cap of
      // the eyeball, so its mean sits well forward of the real middle and the blink shells stood in front of
      // the face as a grey film. A sphere fitted through the cap finds the eyeball's true middle and size.
      const fit = fitSphere(eyePicks.map((q) => q.p))
      let capEye = false
      if (TRIAL_LOOK && fit && fit.c.distanceTo(C) > eyeR * 0.25 && fit.r > eyeR && fit.r < eyeR * 2.5) {
        C = fit.c
        eyeR = fit.r
        capEye = true
      }
      const eye = plain(`eye_${tag}`, C, { kind: 'eye' })
      made.push({ bone: eye, from: ['Head'], picks: eyePicks.map((q) => ({ m: q.m, i: q.i, share: 1 })) })
      // lids: face skin around the eye, rolled about the eye's centre so it slides over the eyeball
      const up: { m: THREE.SkinnedMesh; i: number; share: number; e: number; r: number; x: number }[] = []
      const lo: typeof up = []
      for (const m of skinM)
        for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
          m.getVertexPosition(i, v)
          m.localToWorld(v)
          // the model stands upright facing +z at rest: world axes are the face's axes
          const d = v.clone().sub(C)
          const r = d.length()
          if (r < eyeR * 0.9 || r > eyeR * 2.1 || d.z < -eyeR * 0.3 || Math.abs(d.x) > eyeR * 1.45) continue
          const ring = 1 - smooth(eyeR * 1.3, eyeR * 2.0, r)
          const front = smooth(-eyeR * 0.3, eyeR * 0.1, d.z)
          const e = Math.atan2(d.y, d.z)
          const wu = ring * front * smooth(-eyeR * 0.1, eyeR * 0.25, d.y)
          const wl = ring * front * smooth(eyeR * 0.1, -eyeR * 0.3, d.y) * 0.9
          if (wu > 0.02) up.push({ m, i, share: wu, e, r, x: d.x })
          if (wl > 0.02) lo.push({ m, i, share: wl, e, r, x: d.x })
        }
      // the lid margins: the lowest point of the upper lid, the highest of the lower, near the eyeball
      // (a Forge face also rolls its lids back into the socket, inside the eyeball: only the skin outside it is the margin,
      // read over the middle of the eye; the corners dip and the shells curve down to them by themselves)
      const near = (l: typeof up) => l.filter((q) => q.r < eyeR * 1.25 && q.share > 0.5 && (!capEye || (q.r > eyeR * 0.98 && Math.abs(q.x) < eyeR * 0.4)))
      const nu = near(up)
      const nl = near(lo)
      const eUp = nu.length ? Math.min(...nu.map((q) => q.e)) : 0.35
      const eLo = nl.length ? Math.max(...nl.map((q) => q.e)) : -0.35
      const meet = eLo + (eUp - eLo) * 0.3 // lids meet a third of the way up, like real ones
      // The face mesh has too few vertices around the eye to roll the lid skin, so blinking uses lid
      // shells (thin skin-coloured caps just outside the eyeball, made in loadCaptain): tucked under
      // the skin when open, rolled down over the eye to blink. The skin itself stays.
      // the shells borrow the skin texture at the skin vertex nearest each lid's edge
      const skinAt = (e: number) => {
        const target = C.clone().add(new THREE.Vector3(0, Math.sin(e), Math.cos(e)).multiplyScalar(eyeR * 1.3))
        let best: { uv: number[]; col: number[] } = { uv: [0.5, 0.5], col: [1, 1, 1] }
        let bd = Infinity
        for (const m of skinM) {
          const uv = m.geometry.getAttribute('uv')
          const col = m.geometry.getAttribute('color')
          for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
            m.getVertexPosition(i, v)
            m.localToWorld(v)
            const d = v.distanceTo(target)
            // (a Forge face: only the skin outside the eyeball, never the lid's pink inner roll)
            if (capEye && v.distanceTo(C) < eyeR * 1.08) continue
            if (d < bd && uv) {
              bd = d
              best = { uv: [uv.getX(i), uv.getY(i)], col: col ? [col.getX(i), col.getY(i), col.getZ(i)] : [1, 1, 1] }
            }
          }
        }
        return best
      }
      plain(`lid_up_${tag}`, C, { kind: 'lidUp', close: eUp - meet, edge: eUp, eyeR, ...skinAt(eUp + 0.5) })
      plain(`lid_lo_${tag}`, C, { kind: 'lidLo', close: meet - eLo, edge: eLo, eyeR, ...skinAt(eLo - 0.4) })
      void up
      void lo
      // brow: the brow hairs, and the skin of the brow ridge with a soft edge
      const bPicks: { m: THREE.SkinnedMesh; i: number; share: number }[] = []
      const bPts: THREE.Vector3[] = []
      for (const m of browM)
        for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
          m.getVertexPosition(i, v)
          m.localToWorld(v)
          if (Math.sign(v.x - hp.x) !== side) continue
          bPicks.push({ m, i, share: 1 })
          bPts.push(v.clone())
        }
      if (bPts.length > 10) {
        const B = mean(bPts)
        const inner = bPts.reduce((a, q) => (Math.abs(q.x - hp.x) < Math.abs(a.x - hp.x) ? q : a))
        for (const m of skinM)
          for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
            m.getVertexPosition(i, v)
            m.localToWorld(v)
            if (Math.sign(v.x - hp.x) !== side || v.y < C.y + eyeR * 0.9) continue
            const dist = Math.min(...bPts.filter((_, k) => k % 6 === 0).map((q) => q.distanceTo(v)))
            const w = (1 - smooth(eyeR * 0.6, eyeR * 2.4, dist)) * smooth(C.y + eyeR * 0.8, C.y + eyeR * 1.3, v.y)
            if (w > 0.02) bPicks.push({ m, i, share: Math.min(1, w * 1.1) })
          }
        // pivot near the brow's outer end, so a turn lowers / lifts the inner end most
        const outer = B.clone().multiplyScalar(2).sub(inner)
        const brow = plain(`brow_${tag}`, outer, { kind: 'brow', side })
        made.push({ bone: brow, from: ['Head'], picks: bPicks })
      }
    }
    // topknot tail: hair beyond the cord that ties it, swaying on a spring
    const cord = meshes.filter((m) => meshMat(m).includes('torso_cloth'))
    const cordPts: THREE.Vector3[] = []
    for (const m of cord)
      for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
        if (weightOn(m, i, ['Head']) < 0.5) continue
        m.getVertexPosition(i, v)
        m.localToWorld(v)
        cordPts.push(v.clone())
      }
    if (cordPts.length > 8) {
      const tie = mean(cordPts)
      const skull = hp.clone().add(new THREE.Vector3(0, 0.11, 0))
      const out = tie.clone().sub(skull).normalize()
      const tail: { m: THREE.SkinnedMesh; i: number; share: number; p: THREE.Vector3 }[] = []
      for (const m of meshes.filter((mm) => meshMat(mm).includes('hair')))
        for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
          m.getVertexPosition(i, v)
          m.localToWorld(v)
          const w = smooth(-0.004, 0.02, v.clone().sub(tie).dot(out))
          if (w > 0.02) tail.push({ m, i, share: w, p: v.clone() })
        }
      if (tail.length > 20) {
        const bone = makeBone(
          'hair_tail',
          head,
          tie,
          headQ,
          { follow: 'Head', followShare: 1, gravity: 0.35, k: 90, damp: 0.35, max: 0.5, wind: 0.06 },
          mean(tail.map((q) => q.p)),
          [],
        )
        made.push({ bone, from: ['Head'], picks: tail.map(({ m, i, share }) => ({ m, i, share })) })
      }
    }
  }
  if (made.length === 0) return

  // every mesh gets the new bones at the end of its skeleton (same order everywhere)
  const added = made.map((x) => x.bone)
  for (const m of meshes) {
    const sk = m.skeleton
    m.bind(new THREE.Skeleton([...sk.bones, ...added], [...sk.boneInverses, ...added.map((b) => b.matrixWorld.clone().invert())]), m.bindMatrix)
  }
  // move the parts' weight onto their new bones: the weight a vertex had on the `from` bones is
  // shared out between its new bones; weight on other bones stays.
  const moved = new Map<string, { m: THREE.SkinnedMesh; i: number; from: string[]; to: [number, number][] }>()
  for (const { bone, from, picks } of made) {
    for (const q of picks) {
      const key = `${q.m.uuid}:${q.i}`
      let e = moved.get(key)
      if (!e) moved.set(key, (e = { m: q.m, i: q.i, from, to: [] }))
      e.to.push([q.m.skeleton.bones.indexOf(bone), q.share])
    }
  }
  for (const { m, i, from, to } of moved.values()) {
    const si = m.geometry.getAttribute('skinIndex') as THREE.BufferAttribute
    const sw = m.geometry.getAttribute('skinWeight') as THREE.BufferAttribute
    let free = 0
    let fromIdx = -1
    let fromW = 0
    const keep: [number, number][] = []
    for (let k = 0; k < 4; k++) {
      const b = m.skeleton.bones[si.getComponent(i, k)]
      const w = sw.getComponent(i, k)
      if (w > 0 && b && !from.includes(b.name)) keep.push([si.getComponent(i, k), w])
      else {
        free += w
        if (b && w > fromW) {
          fromW = w
          fromIdx = si.getComponent(i, k)
        }
      }
    }
    // Shares adding up to 1 or more take all the weight; less than 1 (a lid's soft edge) leaves
    // the rest on the bone it came from.
    const total = to.reduce((s2, [, w]) => s2 + w, 0) || 1
    const norm = Math.max(1, total)
    const out: [number, number][] = [...keep, ...to.map(([b, w]) => [b, (free * w) / norm] as [number, number])]
    if (total < 1 && fromIdx >= 0) out.push([fromIdx, free * (1 - total)])
    out.sort((x, y) => y[1] - x[1]).splice(4)
    const sum = out.reduce((s2, [, w]) => s2 + w, 0) || 1
    for (let k = 0; k < 4; k++) {
      si.setComponent(i, k, out[k]?.[0] ?? 0)
      sw.setComponent(i, k, out[k] ? out[k][1] / sum : 0)
    }
    si.needsUpdate = true
    sw.needsUpdate = true
  }
}

function mean(ps: THREE.Vector3[]): THREE.Vector3 {
  const c = new THREE.Vector3()
  for (const p of ps) c.add(p)
  return c.multiplyScalar(1 / Math.max(1, ps.length))
}

const WORLD_UP = new THREE.Vector3(0, 1, 0)

class HangSpring {
  private q = new THREE.Quaternion()
  private w = new THREE.Vector3()
  private started = false
  private rest: THREE.Quaternion
  private offset: THREE.Quaternion
  private up: THREE.Vector3
  private sample: THREE.Vector3
  private tq = new THREE.Quaternion()
  private tq2 = new THREE.Quaternion()
  private e = new THREE.Quaternion()
  private inv = new THREE.Quaternion()
  private v = new THREE.Vector3()
  private v2 = new THREE.Vector3()
  private v3 = new THREE.Vector3()
  private v4 = new THREE.Vector3()
  private v5 = new THREE.Vector3()
  private t = 0
  private phase = Math.random() * 6.28

  private constructor(
    private bone: THREE.Object3D,
    private spec: HangSpec,
    private follow: THREE.Object3D,
    private limbs: [THREE.Object3D, THREE.Object3D, number][],
  ) {
    this.rest = bone.quaternion.clone()
    this.offset = new THREE.Quaternion().fromArray(spec.offset)
    this.up = new THREE.Vector3().fromArray(spec.up)
    this.sample = new THREE.Vector3().fromArray(spec.sample)
  }

  /** Every hanging part in a captain (bones made by addHangBones carry their spec). */
  static all(root: THREE.Object3D): HangSpring[] {
    const out: HangSpring[] = []
    root.traverse((o) => {
      const spec = o.userData.hang as HangSpec | undefined
      if (!spec || !(o as THREE.Bone).isBone) return
      const follow = root.getObjectByName(spec.follow)
      const limbs = spec.limbs
        .map(([f, t, c]) => [root.getObjectByName(f), root.getObjectByName(t), c] as [THREE.Object3D | undefined, THREE.Object3D | undefined, number])
        .filter((l): l is [THREE.Object3D, THREE.Object3D, number] => !!l[0] && !!l[1])
      if (follow) out.push(new HangSpring(o, spec, follow, limbs))
    })
    return out
  }

  /** Step the spring. The captain's matrices must be current (one root update before all springs). */
  update(dt: number, air?: THREE.Vector3): void {
    const parent = this.bone.parent!
    const sp = this.spec
    // target: between hanging from the anchor and moving with the followed part ...
    wq(parent, this.tq2).multiply(this.rest)
    if (sp.followShare > 0) this.tq2.slerp(wq(this.follow, this.tq).multiply(this.offset), sp.followShare)
    // ... and partly kept hanging down when the anchor tilts
    if (sp.gravity > 0) {
      wq(parent, this.tq)
      const u = this.v.copy(this.up).applyQuaternion(this.tq)
      this.e.setFromUnitVectors(u, WORLD_UP)
      this.tq.copy(this.e).multiply(this.tq2)
      this.tq2.slerp(this.tq, sp.gravity)
    }
    if (sp.wind) {
      // a gentle, uneven breeze (two slow waves), on top of the swing
      this.t += dt
      const a = sp.wind * (Math.sin(this.t * 1.7 + this.phase) * 0.7 + Math.sin(this.t * 3.1 + this.phase * 2) * 0.3)
      this.e.setFromAxisAngle(this.v.set(1, 0, 0.4).normalize(), a)
      this.tq2.premultiply(this.e)
    }
    // flying (2.7): the airflow swings the part back toward where the air goes, with a fast flutter
    const al = air ? air.length() : 0
    if (air && al > 0.5) {
      const a = Math.min(STREAM_MAX, al * STREAM_PER_MS) * (1 + 0.12 * Math.sin(this.t * 17 + this.phase * 3))
      // about the axis that turns "hanging down" toward the airflow
      this.v.set(0, -1, 0).cross(this.v2.copy(air).multiplyScalar(1 / al))
      const sl = this.v.length()
      if (sl > 1e-4) {
        this.e.setFromAxisAngle(this.v.multiplyScalar(1 / sl), a)
        this.tq2.premultiply(this.e)
      }
      if (!sp.wind) this.t += dt
    }
    const target = this.tq2
    if (!this.started) {
      this.q.copy(target)
      this.w.set(0, 0, 0)
      this.started = true
    }
    // damped angular spring toward the target, in small steps
    const steps = Math.min(4, Math.max(1, Math.ceil(dt * 120)))
    const h = Math.min(dt, 0.1) / steps
    const damp = 2 * Math.sqrt(sp.k) * sp.damp
    for (let i = 0; i < steps; i++) {
      this.e.copy(target).multiply(this.inv.copy(this.q).invert())
      if (this.e.w < 0) this.e.set(-this.e.x, -this.e.y, -this.e.z, -this.e.w)
      const s = Math.sqrt(Math.max(0, 1 - this.e.w * this.e.w))
      const ang = 2 * Math.acos(Math.min(1, this.e.w))
      if (s > 1e-6) this.v.set(this.e.x / s, this.e.y / s, this.e.z / s).multiplyScalar(ang)
      else this.v.set(0, 0, 0)
      this.w.addScaledVector(this.v, sp.k * h).multiplyScalar(Math.max(0, 1 - damp * h))
      const wl = this.w.length()
      if (wl > 1e-6) {
        this.e.setFromAxisAngle(this.v2.copy(this.w).multiplyScalar(1 / wl), wl * h)
        this.q.premultiply(this.e).normalize()
      }
    }
    const off = this.q.angleTo(target)
    if (off > sp.max) this.q.slerp(target, 1 - sp.max / off)
    this.place()
    // keep clear of the limbs: if one swings into the part, push the part out about its pivot
    for (const [from, to, clear] of this.limbs) {
      const pivot = this.v.setFromMatrixPosition(this.bone.matrixWorld)
      const c = this.v2.copy(this.sample).applyMatrix4(this.bone.matrixWorld)
      const a = this.v3.setFromMatrixPosition(from.matrixWorld)
      const ab = this.v4.setFromMatrixPosition(to.matrixWorld).sub(a)
      const t = Math.min(1, Math.max(0, this.v5.copy(c).sub(a).dot(ab) / Math.max(1e-9, ab.lengthSq())))
      const closest = a.addScaledVector(ab, t)
      const out = this.v5.copy(c).sub(closest)
      const d = out.length()
      if (d >= clear || d < 1e-5) continue
      const fixed = closest.addScaledVector(out, clear / d)
      this.e.setFromUnitVectors(c.sub(pivot).normalize(), fixed.sub(pivot).normalize())
      this.q.premultiply(this.e)
      this.w.multiplyScalar(0.5) // the push takes the swing's speed with it (no bounce back in)
      this.place()
    }
  }

  private place(): void {
    wq(this.bone.parent!, this.tq).invert()
    this.bone.quaternion.copy(this.tq).multiply(this.q)
    // the bone has no children: only its own matrices change
    this.bone.updateMatrix()
    this.bone.matrixWorld.multiplyMatrices(this.bone.parent!.matrixWorld, this.bone.matrix)
  }
}

const _wp = new THREE.Vector3()
const _ws = new THREE.Vector3()
/** World rotation from an object's current matrixWorld (no walk up the parents, unlike getWorldQuaternion). */
function wq(o: THREE.Object3D, out: THREE.Quaternion): THREE.Quaternion {
  o.matrixWorld.decompose(_wp, out, _ws)
  return out
}

/**
 * Dust settled in the leather lacing (MASTER_PLAN 1.3): upward-facing parts of the lacing and cords
 * take on a pale, dry dust colour, a little more on the lower body. Baked into vertex colours once per
 * model (no frame cost). Grime in the lacquer's creases and fine scratches belong in the model's
 * textures (Character Forge), where they cost nothing at run time.
 */
function dustLacing(root: THREE.Object3D): void {
  root.updateMatrixWorld(true)
  const n = new THREE.Vector3()
  const v = new THREE.Vector3()
  const DUST = [0.78, 0.72, 0.62]
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh) return
    if (!meshMat(m).includes('leather')) return
    const g = m.geometry
    if (g.userData.dust) return
    const col = colorAttr(m)
    const nor = g.getAttribute('normal') as THREE.BufferAttribute | undefined
    if (!nor) return
    g.userData.dust = true
    const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld)
    for (let i = 0; i < col.count; i++) {
      n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize()
      m.getVertexPosition(i, v)
      m.localToWorld(v)
      const up = Math.max(0, Math.min(1, (n.y - 0.2) / 0.6))
      const low = Math.max(0, Math.min(1, (1.3 - v.y) / 0.8))
      // a little noise so it settles in patches, not evenly
      const patch = 0.6 + 0.4 * Math.abs(Math.sin(v.x * 91.7 + v.z * 57.3 + v.y * 33.1))
      const k = Math.min(0.55, up * (0.25 + 0.3 * low) * patch)
      col.setXYZ(i, col.getX(i) + (DUST[0] - col.getX(i)) * k, col.getY(i) + (DUST[1] - col.getY(i)) * k, col.getZ(i) + (DUST[2] - col.getZ(i)) * k)
    }
    col.needsUpdate = true
  })
}

// ---- element finishes (MASTER_PLAN 1.6) ----
//
// The four captains share one armour design. Each element gets its own colour shift, trims and
// wear, all done once at load: vertex-colour bakes (no frame cost) and small material tweaks.
//   fire  : soot-dark ash on the lower armour, ember-orange enamel glowing faintly in the engraving
//   earth : moss / jade lacquer, bronze trims, jade medallion, dried mud on the boots, stone dust
//   air   : pale silver trims, clean cloth (no dust), a light blue-white sheen on the lacquer
//   water : deep indigo lacquer, silver trims with a mother-of-pearl shimmer, damp darker hems

/** The mesh's vertex colour attribute, made (all white) if the model has none, and turned on. */
function colorAttr(m: THREE.Mesh): THREE.BufferAttribute {
  const g = m.geometry
  let col = g.getAttribute('color') as THREE.BufferAttribute | undefined
  if (!col) {
    col = new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(1), 3)
    g.setAttribute('color', col)
  }
  const mat = m.material as THREE.MeshStandardMaterial
  if (!mat.vertexColors) {
    mat.vertexColors = true
    mat.needsUpdate = true
  }
  return col
}

/** Average colour of a material (its texture times its colour), for aiming vertex-colour bakes. */
function meanColor(mat: THREE.MeshStandardMaterial): THREE.Color {
  const out = mat.color.clone()
  const img = mat.map?.image as CanvasImageSource | undefined
  if (!img || typeof document === 'undefined') return out
  try {
    const c = document.createElement('canvas')
    c.width = c.height = 8
    const ctx = c.getContext('2d')!
    ctx.drawImage(img, 0, 0, 8, 8)
    const d = ctx.getImageData(0, 0, 8, 8).data
    const sum = [0, 0, 0]
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k]
    // texture bytes are sRGB; work in linear like the renderer
    const lin = (x: number) => Math.pow(x / 64 / 255, 2.2)
    out.multiply(new THREE.Color(lin(sum[0]), lin(sum[1]), lin(sum[2])))
  } catch {
    /* unreadable image: use the plain colour */
  }
  return out
}

const patchNoise = (v: THREE.Vector3) =>
  0.5 + 0.25 * Math.sin(v.x * 41.3 + v.z * 23.7) * Math.sin(v.y * 37.1 - v.x * 17.9) + 0.25 * Math.abs(Math.sin(v.x * 131.7 + v.y * 97.3 + v.z * 71.1))

/**
 * Bake wear into vertex colours: for each vertex of the meshes whose material matches `mats`, `fn`
 * gives a target colour (linear) and how far toward it to go (0-1), from the vertex's rest position,
 * normal and its mesh's lowest point. Runs once per model (geometry is shared by every captain).
 */
function bakeWear(
  root: THREE.Object3D,
  mats: RegExp,
  flag: string,
  fn: (p: THREE.Vector3, n: THREE.Vector3, mean: THREE.Color, minY: number) => { c: THREE.Color; k: number } | null,
): void {
  root.updateMatrixWorld(true)
  const v = new THREE.Vector3()
  const n = new THREE.Vector3()
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || !mats.test(meshMat(m))) return
    const g = m.geometry
    if (g.userData[flag]) return
    g.userData[flag] = true
    const col = colorAttr(m)
    const nor = g.getAttribute('normal') as THREE.BufferAttribute
    const mean = meanColor(m.material as THREE.MeshStandardMaterial)
    const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld)
    const pts: THREE.Vector3[] = []
    for (let i = 0; i < col.count; i++) {
      m.getVertexPosition(i, v)
      pts.push(m.localToWorld(v).clone())
    }
    const minY = Math.min(...pts.map((q) => q.y))
    for (let i = 0; i < col.count; i++) {
      n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize()
      const r = fn(pts[i], n, mean, minY)
      if (!r || r.k <= 0) continue
      const k = Math.min(1, r.k)
      // a vertex colour multiplies the texture: aim the texture's average at the target colour
      const f = [r.c.r / Math.max(0.02, mean.r), r.c.g / Math.max(0.02, mean.g), r.c.b / Math.max(0.02, mean.b)].map((x) => Math.min(4, x))
      col.setXYZ(i, col.getX(i) * (1 + (f[0] - 1) * k), col.getY(i) * (1 + (f[1] - 1) * k), col.getZ(i) * (1 + (f[2] - 1) * k))
    }
    col.needsUpdate = true
  })
}

const smooth01 = (a: number, b: number, x: number) => smoothstep(Math.min(a, b), Math.max(a, b), x) * (a > b ? -1 : 1) + (a > b ? 1 : 0)

/** Small shader additions, one per look; cached by key so every captain of an element shares one program. */
function patchShader(mat: THREE.MeshStandardMaterial, key: string, afterMap: string, afterEmissive: string): void {
  if (mat.userData.patch) return
  mat.userData.patch = key
  mat.onBeforeCompile = (sh) => {
    if (afterMap) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + afterMap)
    if (afterEmissive) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + afterEmissive)
  }
  mat.customProgramCacheKey = () => key
  mat.needsUpdate = true
}

const VIEW_NV = 'float ebNv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);'
const SILVER = 'float ebL = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(ebL) * vec3(0.96, 0.99, 1.04) * 1.25, 0.85);'
const PEARL = VIEW_NV + ' diffuseColor.rgb *= 0.86 + 0.22 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + (1.0 - ebNv) * 1.4 + 0.15));'
const AIR_SHEEN = VIEW_NV + ' totalEmissiveRadiance += vec3(0.75, 0.86, 1.0) * pow(1.0 - ebNv, 3.0) * 0.14;'
// orange (red high, green about half of red) glows; red lacquer and yellow gold do not
const EMBER = 'float ebR = max(diffuseColor.r, 0.001); float ebG = diffuseColor.g / ebR; totalEmissiveRadiance += vec3(1.0, 0.36, 0.06) * smoothstep(0.12, 0.3, diffuseColor.r) * smoothstep(0.2, 0.32, ebG) * (1.0 - smoothstep(0.5, 0.62, ebG)) * 0.45;'

/** Look plan Step 19: skin. Light bleeds a little past the shadow edge with a red tint (wrap lighting from the
 *  sun, directional light 0), and a faint warm rim at grazing angles (ears, nose, cheeks). No texture, no
 *  draw call; the crowd and the Harmonist chain onto this patch as they do for the others. */
export const SKIN = { wrap: 0.45, scatter: [1.0, 0.42, 0.3] as [number, number, number], scatterK: 0.55, rim: [1.0, 0.62, 0.48] as [number, number, number], rimK: 0.07, rimPow: 3 }

function patchSkin(mat: THREE.MeshStandardMaterial): void {
  if (mat.userData.patch) return
  mat.userData.patch = 'eb-skin'
  const f = (v: number) => v.toFixed(4)
  const sc = SKIN.scatter.map(f).join(', ')
  const rim = SKIN.rim.map(f).join(', ')
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        { float ebNv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(${rim}) * pow(1.0 - ebNv, ${f(SKIN.rimPow)}) * ${f(SKIN.rimK)}; }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        { float ebNL = dot(normal, directionalLights[0].direction);
          float ebWrap = max(0.0, (ebNL + ${f(SKIN.wrap)}) / ${f(1 + SKIN.wrap)}) - max(0.0, ebNL);
          // directLight is the sun after three's light loop (the directional loop runs last), shadow included
          reflectedLight.directDiffuse += directLight.color * ebWrap * diffuseColor.rgb * vec3(${sc}) * ${f(SKIN.scatterK)} * RECIPROCAL_PI; }
        #endif`,
      )
  }
  mat.customProgramCacheKey = () => 'eb-skin'
  mat.needsUpdate = true
}

/** Look plan Step 20.1: a clear coat over the lacquer: a tight second sun highlight on the smooth (unbumped)
 *  surface, stronger at grazing angles, only where the sun reaches (its shadow is in three's `directLight`).
 *  `strength` is one value shared by every coated material: the quality tier sets it (Low 0), so a tier
 *  change never rebuilds a shader. */
export const COAT = { strength: { value: 1 }, tier: { low: 0, medium: 0.7, high: 1 }, shine: 320, base: 0.06, k: 3.2 }

const COAT_FRAG = `
#if NUM_DIR_LIGHTS > 0
if (uCoat > 0.0) {
  vec3 ebV = normalize(vViewPosition);
  vec3 ebN = normalize(nonPerturbedNormal);
  vec3 ebLd = directionalLights[0].direction;
  vec3 ebH = normalize(ebLd + ebV);
  float ebNL = max(dot(ebN, ebLd), 0.0);
  float ebF = ${COAT.base.toFixed(3)} + (1.0 - ${COAT.base.toFixed(3)}) * pow(1.0 - clamp(dot(ebV, ebH), 0.0, 1.0), 5.0);
  float ebS = pow(max(dot(ebN, ebH), 0.0), ${COAT.shine.toFixed(1)}) * ebNL * ebF;
  reflectedLight.directSpecular += directLight.color * ebS * ${COAT.k.toFixed(2)} * uCoat;
}
#endif`

/** Look plan Step 21: cloth gets a soft velvet sheen at grazing angles and no shine; leather a broad, slightly
 *  greasy highlight. Sun only (with its shadow), added after three's light loop like the coat. */
export const CLOTH = { sheen: 0.32, sheenPow: 2.2, minRough: 0.82 }
export const LEATHER = { shine: 36, k: 0.16 }

const CLOTH_FRAG = `
#if NUM_DIR_LIGHTS > 0
{
  vec3 ebV = normalize(vViewPosition);
  float ebNL = max(dot(normal, directionalLights[0].direction), 0.0);
  float ebRim = pow(1.0 - clamp(dot(normal, ebV), 0.0, 1.0), ${CLOTH.sheenPow.toFixed(2)});
  reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * ebRim * (0.25 + 0.75 * ebNL) * ${CLOTH.sheen.toFixed(3)} * RECIPROCAL_PI;
}
#endif`

const LEATHER_FRAG = `
#if NUM_DIR_LIGHTS > 0
{
  vec3 ebV = normalize(vViewPosition);
  vec3 ebH = normalize(directionalLights[0].direction + ebV);
  float ebNL = max(dot(normal, directionalLights[0].direction), 0.0);
  reflectedLight.directSpecular += directLight.color * pow(max(dot(normal, ebH), 0.0), ${LEATHER.shine.toFixed(1)}) * ebNL * ${LEATHER.k.toFixed(3)};
}
#endif`

/** Chain one more lighting layer onto a material's shader (after three's light loop), with its own key. */
function addLightLayer(mat: THREE.MeshStandardMaterial, key: string, frag: string, uniforms: Record<string, { value: unknown }> = {}): void {
  const tag = 'layer_' + key
  if (mat.userData[tag]) return
  mat.userData[tag] = true
  const prev = mat.onBeforeCompile
  const prevKey = mat.customProgramCacheKey()
  const decl = Object.keys(uniforms).map((u) => `uniform float ${u};\n`).join('')
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r)
    for (const [u, v] of Object.entries(uniforms)) sh.uniforms[u] = v
    sh.fragmentShader = decl + sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + frag)
  }
  mat.customProgramCacheKey = () => prevKey + '|' + key
  mat.needsUpdate = true
}

/** Look plan Step 22: element marks on this captain (scorch, damp, dust, frost; 0..1 each), one vec4 per captain
 *  (`root.userData.marksU`), set every frame by the game from the fighter it is drawing. */
const MARKS_COL = `
{
  #ifdef USE_MAP
    vec2 ebQ = vMapUv * 24.0;
    vec2 ebI = floor(ebQ); vec2 ebF = fract(ebQ); ebF = ebF * ebF * (3.0 - 2.0 * ebF);
    float ebA = fract(sin(dot(ebI, vec2(12.9898, 78.233))) * 43758.5453);
    float ebB = fract(sin(dot(ebI + vec2(1.0, 0.0), vec2(12.9898, 78.233))) * 43758.5453);
    float ebC = fract(sin(dot(ebI + vec2(0.0, 1.0), vec2(12.9898, 78.233))) * 43758.5453);
    float ebD = fract(sin(dot(ebI + vec2(1.0, 1.0), vec2(12.9898, 78.233))) * 43758.5453);
    float ebPatch = 0.45 + 0.55 * mix(mix(ebA, ebB, ebF.x), mix(ebC, ebD, ebF.x), ebF.y);
  #else
    float ebPatch = 0.75;
  #endif
  diffuseColor.rgb *= 1.0 - uMarks.x * 0.7 * ebPatch;
  diffuseColor.rgb *= 1.0 - uMarks.y * 0.3;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.56, 0.5), uMarks.z * 0.55 * ebPatch);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.88, 1.0), uMarks.w * 0.45);
}`
const MARKS_ROUGH = `
roughnessFactor = mix(roughnessFactor, 0.28, uMarks.y * 0.6 + uMarks.w * 0.3);
roughnessFactor = mix(roughnessFactor, 1.0, uMarks.z * 0.5);`

function addMarks(mat: THREE.MeshStandardMaterial, u: { value: THREE.Vector4 }): void {
  if (mat.userData.marks) return
  mat.userData.marks = true
  const prev = mat.onBeforeCompile
  const prevKey = mat.customProgramCacheKey()
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r)
    sh.uniforms.uMarks = u
    sh.fragmentShader =
      'uniform vec4 uMarks;\n' +
      sh.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\n' + MARKS_COL)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + MARKS_ROUGH)
  }
  mat.customProgramCacheKey = () => prevKey + '|eb-marks'
  mat.needsUpdate = true
}

/** Look plan Step 24: a soft rim light on every fighter, tinted by the time of day (`RIM.color`, one value for
 *  all, set with the sky) and strongest where the sun is behind them, so they stand off the ground on a small
 *  screen; plus a per-captain rim (`root.userData.rimU`: rgb, strength) for team colour on foes and a warm one
 *  on the player. */
export const RIM = {
  color: { value: new THREE.Color(1, 0.8, 0.55) },
  k: 0.32,
  pow: 3,
  /** share of it on edges that face the ground: it is the sky's light, and one even glow all round cuts a figure out */
  under: 0.18,
  tod: { gold: [1.0, 0.78, 0.5], noon: [0.86, 0.93, 1.0], canyon: [0.94, 0.92, 0.88], dawn: [1.0, 0.84, 0.8], dusk: [0.72, 0.8, 1.0], night: [0.6, 0.7, 1.0] } as Record<string, [number, number, number]>,
  team: 0.55,
  teamPow: 2.2,
  player: [1.0, 0.7, 0.42] as [number, number, number],
  playerK: 0.16,
  /** look plan Step 26.1: the white rim flash on a clean hit: seconds, strength at full weight */
  flashTime: 0.14,
  flash: 1.1,
  /** realism pass: light from the camera's side (strength; 0 by day, `SkyLook.viewFill` at night), on what faces
   *  the camera, fading out by `viewFar` m from it, like a lantern carried just behind you */
  viewFill: { value: 0 },
  viewFar: 30,
}

const RIM_FRAG = `
{
  vec3 ebV = normalize(vViewPosition);
  float ebNv = clamp(dot(normal, ebV), 0.0, 1.0);
  float ebBack = 0.6;
  #if NUM_DIR_LIGHTS > 0
    ebBack = 0.45 + 0.55 * max(0.0, -dot(ebV, directionalLights[0].direction));
  #endif
  float ebSky = mix(${RIM.under.toFixed(2)}, 1.0, smoothstep(-0.25, 0.7, dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz))));
  ebBack *= ebSky;
  totalEmissiveRadiance += uRimCol * mix(diffuseColor.rgb, vec3(1.0), 0.5) * pow(1.0 - ebNv, ${RIM.pow.toFixed(1)}) * ${RIM.k.toFixed(3)} * ebBack;
  totalEmissiveRadiance += uTeamRim.rgb * pow(1.0 - ebNv, ${RIM.teamPow.toFixed(2)}) * uTeamRim.w;
  if (uViewFill > 0.0) {
    float ebFar = clamp(1.0 - length(vViewPosition) / ${RIM.viewFar.toFixed(1)}, 0.0, 1.0);
    totalEmissiveRadiance += uRimCol * diffuseColor.rgb * (0.35 + 0.65 * ebNv) * ebFar * ebFar * uViewFill;
  }
}`

function addRim(mat: THREE.MeshStandardMaterial, team: { value: THREE.Vector4 }, fade: { value: number }): void {
  if (mat.userData.rim) return
  mat.userData.rim = true
  const prev = mat.onBeforeCompile
  const prevKey = mat.customProgramCacheKey()
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r)
    sh.uniforms.uRimCol = RIM.color
    sh.uniforms.uViewFill = RIM.viewFill
    sh.uniforms.uTeamRim = team
    // Step 27.1: a lent captain dithers in (and out) against its crowd soldier; 1 = whole
    sh.uniforms.uCapFade = fade
    sh.fragmentShader = ('uniform vec3 uRimCol;\nuniform float uViewFill;\nuniform vec4 uTeamRim;\nuniform float uCapFade;\n' + DITHER_GLSL + sh.fragmentShader)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uCapFade < 0.999 && ebDither() >= uCapFade) discard;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + RIM_FRAG)
  }
  mat.customProgramCacheKey = () => prevKey + '|eb-rim'
  mat.needsUpdate = true
}

function addCoat(mat: THREE.MeshStandardMaterial): void {
  addLightLayer(mat, 'eb-coat', COAT_FRAG, { uCoat: COAT.strength })
}

/** Lacquer colour shifts toward each element's palette in MASTER_PLAN (multiplies the texture). */
const LACQUER_TINT: Partial<Record<ElementId, [number, number, number]>> = {
  earth: [0.36, 0.3, 0.15], // bright green to moss / jade (linear: about 0.7 / 0.6 / 0.5 on screen)
  water: [0.17, 0.22, 0.36], // bright blue to deep indigo / sea blue
}

function finishElement(root: THREE.Object3D, id: ElementId): void {
  const marksU = { value: new THREE.Vector4(0, 0, 0, 0) } // not Vector4(): its w = 1 is full frost
  root.userData.marksU = marksU
  const rimU = { value: new THREE.Vector4(0, 0, 0, 0) }
  root.userData.rimU = rimU
  const fadeU = { value: 1 }
  root.userData.fadeU = fadeU
  const groundU = { value: 0 }
  root.userData.groundU = groundU
  const mats = new Set<THREE.MeshStandardMaterial>()
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh && m.material) mats.add(m.material as THREE.MeshStandardMaterial)
  })
  for (const mat of mats) {
    if (mat.userData.finish) continue
    mat.userData.finish = true
    const name = mat.name ?? ''
    const tint = LACQUER_TINT[id]
    if (tint && /lacquer/.test(name)) mat.color.multiply(new THREE.Color(...tint))
    // the sash and cloth follow the lacquer, a little less
    if (tint && /torso_cloth|fabric/.test(name)) mat.color.multiply(new THREE.Color(...tint.map((x) => 0.35 + 0.65 * x)))
    if (/_gold$/.test(name)) {
      if (id === 'earth') mat.color.multiply(new THREE.Color(0.95, 0.66, 0.46)) // bronze
      if (id === 'air') patchShader(mat, 'eb-trim-silver', SILVER, '')
      if (id === 'water') patchShader(mat, 'eb-trim-pearl', SILVER + ' ' + PEARL, '')
    }
    if (/face_skin|hand_skin/.test(name)) patchSkin(mat)
    if (/emblem/.test(name) && id === 'earth') mat.color.multiply(new THREE.Color(0.55, 1.0, 0.7)) // jade
    if (/emblem/.test(name) && id === 'water') patchShader(mat, 'eb-emblem-pearl', SILVER + ' ' + PEARL, '')
    if (/(torso|limb)_lacquer/.test(name)) {
      if (id === 'air') patchShader(mat, 'eb-lacquer-air', '', AIR_SHEEN)
      if (id === 'fire') patchShader(mat, 'eb-lacquer-fire', '', EMBER)
    }
    if (/lacquer/.test(name)) addCoat(mat)
    if (/fabric|torso_cloth/.test(name)) {
      mat.roughness = Math.max(mat.roughness, CLOTH.minRough)
      addLightLayer(mat, 'eb-cloth', CLOTH_FRAG)
    }
    if (/leather/.test(name)) addLightLayer(mat, 'eb-leather', LEATHER_FRAG)
    if (/lacquer|fabric|torso_cloth|leather/.test(name)) addMarks(mat, marksU)
    // (the samurai's skin, cloth, leather and lacquer have their layers above: only the arena's own light here)
    if (mat.isMeshStandardMaterial) {
      addRim(mat, rimU, fadeU)
      addArenaLight(mat, groundU, [0, 0, 0, 0])
    }
  }
  const ASH = new THREE.Color(0.075, 0.07, 0.068)
  const MUD = new THREE.Color(0.075, 0.048, 0.024)
  const STONE = new THREE.Color(0.32, 0.3, 0.26)
  if (id === 'fire')
    bakeWear(root, /(torso|limb)_lacquer|fabric/, 'ash', (p, n) => {
      const up = 0.35 + 0.65 * Math.max(0, n.y)
      return { c: ASH, k: smooth01(0.85, 0.15, p.y) * up * (0.4 + 0.6 * patchNoise(p)) }
    })
  if (id === 'earth') {
    bakeWear(root, /leather|leg_sole|limb_lacquer|fabric/, 'mud', (p) => ({ c: MUD, k: smooth01(0.4, 0.1, p.y) * (0.5 + 0.5 * patchNoise(p)) * 0.9 }))
    bakeWear(root, /lacquer/, 'stone', (p, n) => {
      // dust settles where it is sheltered: on faces turned up or sideways, in patches
      const shelter = Math.max(0, 1 - Math.abs(n.y - 0.3) * 1.4)
      return { c: STONE, k: shelter * Math.max(0, patchNoise(p) - 0.45) * 0.9 }
    })
  }
  if (id === 'water')
    bakeWear(root, /fabric|torso_cloth/, 'damp', (p, _n, mean, minY) => ({
      c: mean.clone().multiplyScalar(0.45),
      k: smooth01(minY + 0.14, minY + 0.02, p.y) * 0.85,
    }))
  // Look plan Step 20.2: the rims of the lacquer plates rubbed lighter (every element)
  bakeEdges(root, /(torso|limb|leg|gauntlet)_lacquer/, 'worn')
}

/** Look plan Step 20.2: lighten the vertices on a plate's edge (`worn-edges.ts`), once per geometry. */
function bakeEdges(root: THREE.Object3D, mats: RegExp, flag: string): void {
  const W = WORN_EDGE
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || !mats.test(meshMat(m))) return
    const g = m.geometry
    if (g.userData[flag]) return
    g.userData[flag] = true
    const pos = g.getAttribute('position') as THREE.BufferAttribute
    const nor = g.getAttribute('normal') as THREE.BufferAttribute
    if (!pos || !nor) return
    const read = (a: THREE.BufferAttribute) => {
      const out = new Float32Array(a.count * 3)
      for (let i = 0; i < a.count; i++) {
        out[i * 3] = a.getX(i)
        out[i * 3 + 1] = a.getY(i)
        out[i * 3 + 2] = a.getZ(i)
      }
      return out
    }
    const edge = edgeVertices(g.index ? g.index.array : null, read(pos), read(nor))
    const col = colorAttr(m)
    for (let i = 0; i < col.count; i++) {
      if (!edge[i]) continue
      col.setXYZ(
        i,
        col.getX(i) * (1 + (W.lift * W.warm[0] - 1) * W.k),
        col.getY(i) * (1 + (W.lift * W.warm[1] - 1) * W.k),
        col.getZ(i) * (1 + (W.lift * W.warm[2] - 1) * W.k),
      )
    }
    col.needsUpdate = true
  })
}

/** Join meshes that share one material (fewer draw calls; nothing looks different). Once per model. */
// Bare-handed bending (MASTER_PLAN 8.1): the pair of sheathed swords at the left hip is the only
// part of each model with the file's one unnamed material; take it out (before the LODs are built).
function dropSwords(scene: THREE.Object3D): void {
  const drop: THREE.Mesh[] = []
  scene.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh && !Array.isArray(m.material) && (m.material as THREE.Material).name === '') drop.push(m)
  })
  for (const m of drop) {
    m.removeFromParent()
    m.geometry.dispose()
  }
}

function mergeSameMaterial(scene: THREE.Object3D): void {
  const by = new Map<THREE.Material, THREE.SkinnedMesh[]>()
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || Array.isArray(m.material)) return
    const list = by.get(m.material) ?? []
    list.push(m)
    by.set(m.material, list)
  })
  for (const list of by.values()) {
    if (list.length < 2) continue
    const [first, ...rest] = list
    const sameBones = (m: THREE.SkinnedMesh) => m.skeleton.bones.length === first.skeleton.bones.length && m.skeleton.bones.every((b, i) => b === first.skeleton.bones[i])
    const same = rest.filter((m) => sameBones(m) && m.bindMatrix.equals(first.bindMatrix) && m.parent === first.parent
      && m.matrix.equals(first.matrix) && Object.keys(m.geometry.attributes).sort().join() === Object.keys(first.geometry.attributes).sort().join())
    if (same.length === 0) continue
    const merged = mergeGeometries([first.geometry, ...same.map((m) => m.geometry)])
    if (!merged) continue
    first.geometry = merged
    for (const m of same) m.removeFromParent()
  }
}

// ---- levels of detail (MASTER_PLAN 1.7) ----
//
// Each model gets two simpler versions at load (lod.ts clusters vertices; only the triangle lists change,
// so skinning, textures and every per-frame system work the same). Level 1 (about 1 cm error) is the
// closest level on phones and stays under the 40k budget; levels 2 and 3 aim at 15k and 5k. Hair strand
// cards are kept whole (they fall apart when clustered) until level 3, where they, the nails and the
// lid shells drop out (fewer draw calls too). A level is shown only once its largest error is under 1.5 pixels on screen, so the
// switch cannot be seen; the distance therefore follows the screen size and field of view.

// level 1 is the phone's full detail (under the 40k budget), 2 and 3 are the plan's middle and far levels
const LOD_TRIS = [0, 38000, 15000, 5000]
const LOD_MAX_CELL = [0, 0.02, 0.04, 0.15] // coarsest error allowed per level (m): keeps switch distances sensible
const LOD_HIDE = [/(?!)/, /(?!)/, /(?!)/, /hair_strands|hand_nail|_lid$/] // (?!) never matches
// kept whole where shown: strand cards fall apart when clustered (and the hair under them has gaps)
const LOD_WHOLE = /hair_strands|^hair$/
interface LodSet {
  /** The simplified levels have arrived (they are built on background threads). */
  ready: boolean
  cells: number[] // largest error per level (m)
  geos: Map<THREE.BufferGeometry, (THREE.BufferGeometry | null)[]> // full geometry -> per level (null = hidden)
}
const lodSets = new WeakMap<THREE.BufferGeometry, LodSet>()

// The simplification runs on background threads (lod-worker.ts) so a match starts without a freeze; until
// a model's levels arrive its captains show full detail. Levels are added all at once when every job is done.
type LodJob = { input: ClusterInput; target: number; maxCell: number }
type LodResult = { index: Uint32Array; cell: number }
let lodPool: { workers: Worker[]; next: number; waiting: Map<number, (r: LodResult) => void>; id: number } | null | undefined

function lodWorkers(): typeof lodPool {
  if (lodPool !== undefined) return lodPool
  lodPool = null
  try {
    if (typeof Worker === 'undefined') return lodPool
    const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1))
    const pool = { workers: [] as Worker[], next: 0, waiting: new Map<number, (r: LodResult) => void>(), id: 0 }
    for (let k = 0; k < n; k++) {
      const w = new Worker(new URL('./lod-worker.ts', import.meta.url), { type: 'module' })
      w.onmessage = (e: MessageEvent<{ id: number } & LodResult>) => {
        const done = pool.waiting.get(e.data.id)
        pool.waiting.delete(e.data.id)
        done?.({ index: e.data.index, cell: e.data.cell })
      }
      pool.workers.push(w)
    }
    lodPool = pool
  } catch {
    lodPool = null
  }
  return lodPool
}

/** Simplify a mesh on the background workers (lod-worker.ts); also used by the crowd's bake (crowd.ts). */
export function runLodJob(job: LodJob): Promise<LodResult> {
  const pool = lodWorkers()
  if (!pool) {
    // no workers: one job per task, so the page still gets frames in between
    return new Promise((res) => setTimeout(() => res(simplifyTo(job.input, job.target, job.maxCell)), 0))
  }
  return new Promise((res) => {
    const id = ++pool.id
    pool.waiting.set(id, res)
    const w = pool.workers[pool.next++ % pool.workers.length]
    w.postMessage({ id, ...job })
  })
}

function buildLods(scene: THREE.Object3D): void {
  scene.updateMatrixWorld(true)
  const meshes: THREE.SkinnedMesh[] = []
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (m.isSkinnedMesh && m.geometry.index) meshes.push(m)
  })
  const set: LodSet = { cells: [0], geos: new Map(), ready: false }
  for (const m of meshes) set.geos.set(m.geometry, [m.geometry])
  for (const m of meshes) lodSets.set(m.geometry, set)
  const tris = (m: THREE.SkinnedMesh) => m.geometry.index!.count / 3
  // each mesh's input, worked out once for every level
  const inputs = new Map<THREE.SkinnedMesh, ClusterInput>()
  const inputFor = (m: THREE.SkinnedMesh): ClusterInput => {
    const have = inputs.get(m)
    if (have) return have
    const g = m.geometry
    const pos = g.getAttribute('position')
    const world = new Float32Array(pos.count * 3)
    const v = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      // true rest-pose position in metres (skinned: the geometry's own space can differ per part)
      m.getVertexPosition(i, v)
      m.localToWorld(v)
      world[i * 3] = v.x
      world[i * 3 + 1] = v.y
      world[i * 3 + 2] = v.z
    }
    // the model's normals and UVs are quantized: read real values, not the raw stored integers
    const plain = (name: string, size: number) => {
      const a = g.getAttribute(name)
      if (!a) return undefined
      const out = new Float32Array(a.count * size)
      for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k)
      return out
    }
    // each vertex's strongest bone: vertices that follow different bones are never merged
    const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight')
    const groups = new Uint16Array(pos.count)
    for (let i = 0; i < pos.count; i++) {
      let best = 0
      for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k
      groups[i] = si.getComponent(i, best)
    }
    const input: ClusterInput = { positions: world, index: Uint32Array.from(g.index!.array), normals: plain('normal', 3), uvs: plain('uv', 2), groups }
    inputs.set(m, input)
    return input
  }
  // per level, per mesh: null (hidden), the full geometry (kept whole) or a pending simplified index
  const levels: { cell: Promise<number>; parts: (THREE.BufferGeometry | null | Promise<LodResult>)[] }[] = []
  for (let level = 1; level < LOD_TRIS.length; level++) {
    const kept = meshes.filter((m) => !LOD_HIDE[level].test(meshMat(m)))
    const total = kept.filter((m) => !LOD_WHOLE.test(meshMat(m))).reduce((a, m) => a + tris(m), 0)
    const parts = meshes.map((m) => {
      if (!kept.includes(m)) return null
      if (LOD_WHOLE.test(meshMat(m))) return m.geometry
      return runLodJob({ input: inputFor(m), target: Math.max(12, Math.round((tris(m) * LOD_TRIS[level]) / total)), maxCell: LOD_MAX_CELL[level] })
    })
    const cell = Promise.all(parts.map((p) => (p instanceof Promise ? p.then((r) => r.cell) : 0))).then((c) => Math.max(0, ...c))
    levels.push({ cell, parts })
  }
  inputs.clear()
  void (async () => {
    const done: { cell: number; geos: (THREE.BufferGeometry | null)[] }[] = []
    for (const lv of levels) {
      const geos: (THREE.BufferGeometry | null)[] = []
      for (let k = 0; k < meshes.length; k++) {
        const p = lv.parts[k]
        if (!(p instanceof Promise)) {
          geos.push(p)
          continue
        }
        const r = await p
        const g = meshes[k].geometry
        const lg = new THREE.BufferGeometry()
        for (const [name, attr] of Object.entries(g.attributes)) lg.setAttribute(name, attr)
        lg.setIndex(new THREE.BufferAttribute(r.index, 1))
        lg.boundingBox = g.boundingBox
        lg.boundingSphere = g.boundingSphere
        lg.userData = g.userData // the bakes' "done" flags
        geos.push(lg)
      }
      done.push({ cell: await lv.cell, geos })
    }
    // every level at once, so all of a model's meshes always have the same levels
    for (const d of done) {
      meshes.forEach((m, k) => set.geos.get(m.geometry)!.push(d.geos[k]))
      set.cells.push(d.cell)
    }
    set.ready = true
  })()
}

/** Wait until a loaded model's levels of detail are built (used by the menu warm-up). */
export function lodsReady(scene: THREE.Object3D): Promise<void> {
  let set: LodSet | undefined
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!set && m.isSkinnedMesh) set = lodSets.get(m.geometry)
  })
  return new Promise((res) => {
    const check = () => (!set || set.ready ? res() : setTimeout(check, 50))
    check()
  })
}

// ---- crowd level (big armies) ----
//
// Level CROWD_LEVEL is the whole captain as one skinned mesh: every part's level-3 triangles merged onto
// one skeleton, the textures sampled into vertex colours (with each material's colour and any baked vertex
// colours), one material. One draw call (and one shadow call) instead of about fifteen. It is built once per
// model from the first captain that loads (after the bakes) and shared; each captain gets its own skeleton
// over its own bones and its own material (the hit / burn flash is copied from the body material).

export const CROWD_LEVEL = 4
interface CrowdGeo {
  geo: THREE.BufferGeometry
  /** Which of a captain's LOD meshes (in traversal order) went in; the rest are skipped. */
  used: boolean[]
  roughness: number
  metalness: number
}
const crowdGeos = new WeakMap<object, CrowdGeo | null>()
const texCache = new WeakMap<object, { w: number; h: number; px: Uint8ClampedArray } | null>()

function texPixels(t: THREE.Texture | null): { w: number; h: number; px: Uint8ClampedArray } | null {
  const img = t?.image as CanvasImageSource & { width?: number; height?: number } | undefined
  if (!t || !img || !img.width || !img.height || typeof document === 'undefined') return null
  if (texCache.has(img)) return texCache.get(img)!
  let out: { w: number; h: number; px: Uint8ClampedArray } | null = null
  try {
    const w = 64, h = 64
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const g = c.getContext('2d', { willReadFrequently: true })
    if (g) {
      g.drawImage(img, 0, 0, w, h)
      out = { w, h, px: g.getImageData(0, 0, w, h).data }
    }
  } catch {
    out = null
  }
  texCache.set(img, out)
  return out
}

function buildCrowd(meshes: { mesh: THREE.SkinnedMesh; geos: (THREE.BufferGeometry | null)[] }[]): CrowdGeo | null {
  const far = (e: { geos: (THREE.BufferGeometry | null)[] }) => e.geos[Math.min(3, e.geos.length - 1)]
  const body = meshes.filter((e) => far(e)).sort((a, b) => b.mesh.geometry.getAttribute('position').count - a.mesh.geometry.getAttribute('position').count)[0]
  if (!body) return null
  body.mesh.updateMatrixWorld(true)
  // (not bindMatrixInverse: in attached mode three.js resets it to the mesh's current world matrix
  // inverse every frame, so it holds wherever the captain stands; the parts share one world matrix)
  const B0inv = body.mesh.bindMatrix.clone().invert()
  const W0 = body.mesh.matrixWorld
  const bones = [...body.mesh.skeleton.bones]
  const inv = [...body.mesh.skeleton.boneInverses]
  const used: boolean[] = []
  const pos: number[] = [], nor: number[] = [], col: number[] = [], si: number[] = [], sw: number[] = [], idx: number[] = []
  let rough = 0, metal = 0, wsum = 0
  const v = new THREE.Vector3(), n = new THREE.Vector3(), uv = new THREE.Vector2(), c = new THREE.Color(), tc = new THREE.Color()
  const nm = new THREE.Matrix3()
  for (const e of meshes) {
    const m = e.mesh
    const lg = far(e)
    const g = e.geos[0]!
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial
    m.updateMatrixWorld(true)
    const sameK = m.matrixWorld.elements.every((x, k) => Math.abs(x - W0.elements[k]) < 1e-4)
    // bones of this part in the shared list; a bone already there must have the same inverse
    const map: number[] = []
    let ok = !!lg && sameK && !!g.getAttribute('skinIndex') && !!g.getAttribute('skinWeight')
    if (ok) {
      for (let b = 0; b < m.skeleton.bones.length; b++) {
        const at = bones.indexOf(m.skeleton.bones[b])
        if (at < 0) {
          bones.push(m.skeleton.bones[b])
          inv.push(m.skeleton.boneInverses[b])
          map.push(bones.length - 1)
        } else {
          if (!inv[at].elements.every((x, k) => Math.abs(x - m.skeleton.boneInverses[b].elements[k]) < 1e-3)) ok = false
          map.push(at)
        }
      }
    }
    used.push(ok)
    if (!ok || !lg) continue
    // this part's rest positions in the body's bind space: B0^-1 * Bi * p
    const toBody = B0inv.clone().multiply(m.bindMatrix)
    nm.getNormalMatrix(toBody)
    const P = g.getAttribute('position'), N = g.getAttribute('normal'), U = g.getAttribute('uv')
    const SI = g.getAttribute('skinIndex'), SW = g.getAttribute('skinWeight'), VC = g.getAttribute('color')
    const tex = texPixels(mat.map)
    if (mat.map) mat.map.updateMatrix()
    const base = pos.length / 3
    for (let i = 0; i < P.count; i++) {
      v.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(toBody)
      pos.push(v.x, v.y, v.z)
      if (N) n.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(nm).normalize()
      else n.set(0, 1, 0)
      nor.push(n.x, n.y, n.z)
      c.copy(mat.color)
      if (tex && U) {
        uv.set(U.getX(i), U.getY(i))
        if (mat.map) uv.applyMatrix3(mat.map.matrix)
        const fx = ((uv.x % 1) + 1) % 1, fy = ((uv.y % 1) + 1) % 1
        const py = mat.map && mat.map.flipY ? 1 - fy : fy
        const k = (Math.min(tex.h - 1, Math.floor(py * tex.h)) * tex.w + Math.min(tex.w - 1, Math.floor(fx * tex.w))) * 4
        tc.setRGB(tex.px[k] / 255, tex.px[k + 1] / 255, tex.px[k + 2] / 255, THREE.SRGBColorSpace)
        c.multiply(tc)
      }
      if (VC && mat.vertexColors) c.multiply(tc.setRGB(VC.getX(i), VC.getY(i), VC.getZ(i)))
      col.push(c.r, c.g, c.b)
      for (let k = 0; k < 4; k++) {
        si.push(map[SI.getComponent(i, k)] ?? 0)
        sw.push(SW.getComponent(i, k))
      }
    }
    const L = lg.index!
    for (let k = 0; k < L.count; k++) idx.push(base + L.getX(k))
    const tri = L.count / 3
    rough += (mat.roughness ?? 0.7) * tri
    metal += (mat.metalness ?? 0) * tri
    wsum += tri
  }
  if (idx.length === 0) return null
  // drop vertices no level-3 triangle uses
  const keep = new Int32Array(pos.length / 3).fill(-1)
  let nv = 0
  for (const i of idx) if (keep[i] < 0) keep[i] = nv++
  const P2 = new Float32Array(nv * 3), N2 = new Float32Array(nv * 3), C2 = new Float32Array(nv * 3), I2 = new Uint16Array(nv * 4), W2 = new Float32Array(nv * 4)
  for (let i = 0; i < keep.length; i++) {
    const j = keep[i]
    if (j < 0) continue
    for (let k = 0; k < 3; k++) {
      P2[j * 3 + k] = pos[i * 3 + k]
      N2[j * 3 + k] = nor[i * 3 + k]
      C2[j * 3 + k] = col[i * 3 + k]
    }
    for (let k = 0; k < 4; k++) {
      I2[j * 4 + k] = si[i * 4 + k]
      W2[j * 4 + k] = sw[i * 4 + k]
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(P2, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(N2, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(C2, 3))
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(I2, 4))
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(W2, 4))
  geo.setIndex(nv > 65535 ? new THREE.Uint32BufferAttribute(Uint32Array.from(idx, (i) => keep[i]), 1) : new THREE.Uint16BufferAttribute(Uint16Array.from(idx, (i) => keep[i]), 1))
  geo.computeBoundingSphere()
  geo.userData.crowdBones = bones.length
  return { geo, used, roughness: wsum ? rough / wsum : 0.7, metalness: wsum ? metal / wsum : 0 }
}

/** Switches one captain's meshes between levels by distance from the camera. */
export class CaptainLod {
  level = 0
  private meshes: { mesh: THREE.SkinnedMesh; geos: (THREE.BufferGeometry | null)[] }[] = []
  private lids: THREE.Object3D[] = []
  private cells: number[] = [0]
  private p = new THREE.Vector3()
  private crowd: THREE.SkinnedMesh | null = null
  private crowdMat: THREE.MeshStandardMaterial | null = null
  private body: THREE.MeshStandardMaterial | null = null
  private extras: THREE.Object3D[] = []
  private lodSet: LodSet | null = null
  private crowdTried = false
  /** gear.ts: what is shown instead of a level (the same without the parts that are taken off); null = the level itself */
  private swap: ((g: THREE.BufferGeometry, full: THREE.BufferGeometry) => THREE.BufferGeometry) | null = null

  constructor(root: THREE.Object3D, body?: THREE.MeshStandardMaterial) {
    let set: LodSet | undefined
    root.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (!m.isSkinnedMesh) return
      if (m.name === 'lid_shells') {
        this.lids.push(m)
        return
      }
      const s = lodSets.get(m.geometry)
      if (!s) return
      set = s
      this.cells = s.cells
      this.meshes.push({ mesh: m, geos: s.geos.get(m.geometry)! })
    })
    this.body = body ?? null
    this.lodSet = set ?? null
    this.tryCrowd()
  }

  /** The crowd mesh is made from level 3, so it waits until the model's levels have arrived. */
  private tryCrowd(): void {
    if (this.crowdTried || !this.lodSet?.ready) return
    this.crowdTried = true
    this.makeCrowd(this.lodSet)
  }

  private makeCrowd(set: LodSet): void {
    if (!crowdGeos.has(set)) crowdGeos.set(set, buildCrowd(this.meshes))
    const cg = crowdGeos.get(set)
    if (!cg) return
    const used = this.meshes.filter((_, i) => cg.used[i])
    const first = used.sort((a, b) => b.mesh.geometry.getAttribute('position').count - a.mesh.geometry.getAttribute('position').count)[0]
    // the same bone list buildCrowd made, over this captain's own bones (same traversal order)
    const bones = [...first.mesh.skeleton.bones]
    const inv = [...first.mesh.skeleton.boneInverses]
    this.meshes.forEach((e, i) => {
      if (!cg.used[i]) return
      e.mesh.skeleton.bones.forEach((b, k) => {
        if (!bones.includes(b)) {
          bones.push(b)
          inv.push(e.mesh.skeleton.boneInverses[k])
        }
      })
    })
    if (bones.length !== cg.geo.userData.crowdBones) return
    this.crowdMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: cg.roughness, metalness: cg.metalness, name: 'crowd' })
    const mesh = new THREE.SkinnedMesh(cg.geo, this.crowdMat)
    mesh.name = 'crowd'
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.visible = false
    const src = first.mesh
    mesh.position.copy(src.position)
    mesh.quaternion.copy(src.quaternion)
    mesh.scale.copy(src.scale)
    src.parent!.add(mesh)
    mesh.bind(new THREE.Skeleton(bones, inv), src.bindMatrix)
    this.crowd = mesh
    // meshes that did not go into the crowd mesh keep showing at its level (level-3 geometry)
    this.meshes.forEach((e, i) => {
      if (!cg.used[i]) this.extras.push(e.mesh)
    })
  }

  /** Triangles and draw calls the captain's body shows at a level (for checks and the HUD). */
  stats(level = this.level): { tris: number; calls: number } {
    let tris = 0, calls = 0
    if (level === CROWD_LEVEL && this.crowd) {
      tris += this.crowd.geometry.index!.count / 3
      calls++
      for (const x of this.extras) {
        const g = (x as THREE.Mesh).geometry
        tris += g.index ? g.index.count / 3 : 0
        calls++
      }
      return { tris, calls }
    }
    for (const { geos } of this.meshes) {
      const g = geos[Math.min(level, geos.length - 1)]
      if (!g) continue
      tris += g.index ? g.index.count / 3 : 0
      calls++
    }
    if (level < 3) calls += this.lids.length
    return { tris, calls }
  }

  /** Pick and show a level. `pxPerMetreAt1m` = drawing-buffer height / (2 tan(fov / 2)). Far captains
   * go to the crowd level unless `crowd` is false (the player). */
  update(camera: THREE.Vector3, pxPerMetreAt1m: number, root: THREE.Object3D, minLevel = 0, crowd = true): void {
    if (this.meshes.length === 0) return
    this.tryCrowd()
    root.getWorldPosition(this.p)
    const d = this.p.distanceTo(camera)
    if (crowd && this.crowd && wantsCrowd(d, pxPerMetreAt1m, this.level === CROWD_LEVEL)) this.set(CROWD_LEVEL)
    else this.set(Math.max(minLevel, pickLod(this.cells, d, pxPerMetreAt1m, Math.min(3, this.level))))
    if (this.level === CROWD_LEVEL && this.crowdMat && this.body) this.crowdMat.emissive.copy(this.body.emissive)
  }

  /** The body's meshes and their full geometry (gear.ts fits armour to them). */
  parts(): { mesh: THREE.SkinnedMesh; geo: THREE.BufferGeometry }[] {
    return this.meshes.filter((m) => m.geos[0]).map(({ mesh, geos }) => ({ mesh, geo: geos[0]! }))
  }

  /** From now on every level is shown through `swap` (null: as it is). */
  through(swap: CaptainLod['swap']): void {
    this.swap = swap
    const level = this.level
    this.level = -1
    this.set(level)
  }

  set(level: number): void {
    if (level === CROWD_LEVEL && !this.crowd) level = 3
    if (level === this.level) return
    this.level = level
    const crowd = level === CROWD_LEVEL
    const geoLevel = crowd ? 3 : level
    for (const { mesh, geos } of this.meshes) {
      const g = geos[Math.min(geoLevel, geos.length - 1)]
      mesh.visible = !!g && (!crowd || this.extras.includes(mesh))
      if (!g) continue
      // bakes after load can add attributes (vertex colours) to the full geometry: share them too
      for (const [name, attr] of Object.entries(geos[0]!.attributes)) if (g.getAttribute(name) !== attr) g.setAttribute(name, attr)
      mesh.geometry = this.swap ? this.swap(g, geos[0]!) : g
    }
    if (this.crowd) this.crowd.visible = crowd
    for (const l of this.lids) l.visible = geoLevel < 3
  }
}

// ---- face: blinking, eyes, brows (MASTER_PLAN 1.4) ----
//
// The model's head has no face rig, so addHangBones adds one at load: an eye bone per eyeball, upper and
// lower lid bones (the lid skin rolls about the eye's centre, sliding over the eyeball), and a brow bone
// per side (pivot at the outer end: turning it lowers or lifts the inner end). FaceRig drives them:
// blinks every 3-6 s (sometimes twice), eyes that lead the head's look with small darts, and four
// expressions picked from the captain's state.

interface FaceBone {
  bone: THREE.Object3D
  rest: THREE.Quaternion
  pos: THREE.Vector3
  x: THREE.Vector3
  y: THREE.Vector3
  z: THREE.Vector3
  close: number
  side: number
  scale: number
}

class FaceRig {
  private eyes: FaceBone[] = []
  private lidsUp: FaceBone[] = []
  private lidsLo: FaceBone[] = []
  private brows: FaceBone[] = []
  private cur: ExprShape = { ...EXPRESSIONS.neutral }
  private hold = 0 // seconds the wince is held after a hit
  private held: FaceExpr = 'neutral'
  private blinkT = 0
  private nextBlink = 1 + Math.random() * 3
  private blinks = 0
  private lastHits = 0
  private eyeYaw = 0
  private eyePitch = 0
  private dartYaw = 0
  private dartPitch = 0
  private nextDart = 0.5
  private q = new THREE.Quaternion()
  private q2 = new THREE.Quaternion()

  static find(root: THREE.Object3D): FaceRig | null {
    const f = new FaceRig()
    root.traverse((o) => {
      const d = o.userData.face as { kind: string; x: number[]; y: number[]; z: number[]; close?: number; side?: number } | undefined
      if (!d) return
      const fb: FaceBone = {
        bone: o,
        rest: o.quaternion.clone(),
        pos: o.position.clone(),
        x: new THREE.Vector3().fromArray(d.x),
        y: new THREE.Vector3().fromArray(d.y),
        z: new THREE.Vector3().fromArray(d.z),
        close: d.close ?? 0,
        side: d.side ?? 1,
        scale: o.parent ? 1 / (o.parent.getWorldScale(new THREE.Vector3()).x || 1) : 1,
      }
      if (d.kind === 'eye') f.eyes.push(fb)
      if (d.kind === 'lidUp') f.lidsUp.push(fb)
      if (d.kind === 'lidLo') f.lidsLo.push(fb)
      if (d.kind === 'brow') f.brows.push(fb)
    })
    return f.eyes.length || f.lidsUp.length || f.brows.length ? f : null
  }

  update(dt: number, s: CaptainState, headLook: number, casting: boolean, glance = 0, exert = 0): void {
    // a hit makes the eyes shut for a moment (a startle blink), unless one is already under way
    if (s.hits !== this.lastHits) {
      if (s.hits > this.lastHits && this.blinkT < this.nextBlink) this.blinkT = Math.max(this.blinkT, this.nextBlink - LIFE.blink.startle)
      this.lastHits = s.hits
    }
    const fighting = s.comboStep >= 0 || s.blocking || casting || s.foeDist < 6
    // expression (a wince is held a moment after the hit)
    let want = pickExpression(s, casting)
    this.hold = Math.max(0, this.hold - dt)
    if (want === 'wince' && this.held !== 'wince') this.hold = 0.45
    if (this.hold > 0 && want !== 'dead') want = 'wince'
    this.held = want
    const to = EXPRESSIONS[want]
    const k = 1 - Math.exp(-14 * dt)
    this.cur.knit += (to.knit - this.cur.knit) * k
    this.cur.lift += (to.lift - this.cur.lift) * k
    this.cur.narrow += (to.narrow - this.cur.narrow) * k

    // blink: 0.06 s down, 0.1 s up; every 3-6 s, one in six a double blink
    this.blinkT += dt
    let blink = 0
    if (this.blinkT > this.nextBlink) {
      const t = this.blinkT - this.nextBlink
      blink = t < 0.06 ? t / 0.06 : t < 0.16 ? 1 - (t - 0.06) / 0.1 : 0
      if (t >= 0.16) {
        this.blinkT = 0
        this.blinks++
        // (quicker when winded or fighting: life-motion.ts blinkGap)
        this.nextBlink = Math.random() < 0.17 && this.blinks % 2 === 1 ? 0.12 : blinkGap(exert, fighting, Math.random())
      }
    }
    blink = blink * blink * (3 - 2 * blink)

    // eyes: lead where the player looks (the head is still catching up), plus small darts
    this.nextDart -= dt
    if (this.nextDart <= 0) {
      this.nextDart = 0.6 + Math.random() * 1.9
      this.dartYaw = (Math.random() - 0.5) * 0.16
      this.dartPitch = (Math.random() - 0.5) * 0.08
    }
    const lead = Math.max(-0.45, Math.min(0.45, (s.lookYaw - headLook) * 0.8 + s.lookYaw * 0.12 + glance))
    const ke = 1 - Math.exp(-28 * dt)
    const busy = s.alive ? 1 : 0
    this.eyeYaw += ((lead + this.dartYaw) * busy - this.eyeYaw) * ke
    this.eyePitch += ((this.dartPitch - (want === 'effort' ? 0.05 : 0)) * busy - this.eyePitch) * ke
    for (const e of this.eyes) {
      this.q.setFromAxisAngle(e.y, this.eyeYaw)
      this.q2.setFromAxisAngle(e.x, -this.eyePitch)
      e.bone.quaternion.copy(e.rest).premultiply(this.q.multiply(this.q2))
    }
    // lids: narrowed by the expression, closed by a blink, following the eyes up and down a little
    const shut = Math.max(-0.3, Math.min(1, this.cur.narrow + (1 - Math.max(0, this.cur.narrow)) * blink))
    for (const l of this.lidsUp) {
      this.q.setFromAxisAngle(l.x, l.close * shut - this.eyePitch * 0.5)
      l.bone.quaternion.copy(l.rest).premultiply(this.q)
    }
    for (const l of this.lidsLo) {
      this.q.setFromAxisAngle(l.x, -l.close * Math.max(0, shut) - this.eyePitch * 0.25)
      l.bone.quaternion.copy(l.rest).premultiply(this.q)
    }
    for (const b of this.brows) {
      this.q.setFromAxisAngle(b.z, b.side * this.cur.knit)
      b.bone.quaternion.copy(b.rest).premultiply(this.q)
      // lowered brows also come forward a little (over the brow ridge, not into it)
      b.bone.position
        .copy(b.pos)
        .addScaledVector(b.y, this.cur.lift * b.scale)
        .addScaledVector(b.z, Math.max(0, -this.cur.lift) * 0.6 * b.scale)
    }
  }
}

// Lid shells: per model, one cap per lid (bone-local geometry, shared by clones), skin-coloured from the
// face texture, with a darker lash line along the edge.
const lidCache = new Map<string, THREE.BufferGeometry>()
/** Least-squares sphere through points (x² + y² + z² + Dx + Ey + Fz + G = 0); null if they are degenerate. */
export function fitSphere(pts: readonly THREE.Vector3[]): { c: THREE.Vector3; r: number } | null {
  if (pts.length < 4) return null
  const o = mean(pts as THREE.Vector3[])
  const A = Array.from({ length: 4 }, () => [0, 0, 0, 0])
  const b = [0, 0, 0, 0]
  for (const q of pts) {
    const x = q.x - o.x, y = q.y - o.y, z = q.z - o.z
    const row = [x, y, z, 1]
    const rhs = -(x * x + y * y + z * z)
    for (let i = 0; i < 4; i++) {
      b[i] += row[i] * rhs
      for (let j = 0; j < 4; j++) A[i][j] += row[i] * row[j]
    }
  }
  // Gaussian elimination with partial pivoting
  for (let c = 0; c < 4; c++) {
    let p = c
    for (let r = c + 1; r < 4; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
    if (Math.abs(A[p][c]) < 1e-14) return null
    ;[A[c], A[p]] = [A[p], A[c]]
    ;[b[c], b[p]] = [b[p], b[c]]
    for (let r = 0; r < 4; r++) {
      if (r === c) continue
      const f = A[r][c] / A[c][c]
      for (let k = c; k < 4; k++) A[r][k] -= f * A[c][k]
      b[r] -= f * b[c]
    }
  }
  const [D, E, F, G] = b.map((v, i) => v / A[i][i])
  const cx = -D / 2, cy = -E / 2, cz = -F / 2
  const r2 = cx * cx + cy * cy + cz * cz - G
  if (!(r2 > 0)) return null
  return { c: new THREE.Vector3(cx + o.x, cy + o.y, cz + o.z), r: Math.sqrt(r2) }
}

function lidShellGeometry(lid: THREE.Object3D): THREE.BufferGeometry {
  const f = lid.userData.face as { kind: string; edge: number; eyeR: number; x: number[]; y: number[]; z: number[]; uv: number[]; col: number[] }
  const X = new THREE.Vector3().fromArray(f.x)
  const Y = new THREE.Vector3().fromArray(f.y)
  const Z = new THREE.Vector3().fromArray(f.z)
  const scale = 1 / (lid.parent?.getWorldScale(new THREE.Vector3()).x || 1)
  const r = f.eyeR * 1.06 * scale
  const up = f.kind === 'lidUp'
  // elevation band: from the lid's edge away from the eye's middle (into the socket)
  const e0 = f.edge
  const e1 = up ? f.edge + 1.2 : f.edge - 0.9
  const AZ = 1.25 // half-width around the eye (radians)
  const NA = 14
  const NE = 6
  const pos: number[] = []
  const nor: number[] = []
  const col: number[] = []
  const uvs: number[] = []
  const idx: number[] = []
  const p = new THREE.Vector3()
  for (let j = 0; j <= NE; j++) {
    const t = j / NE
    const el = e0 + (e1 - e0) * t
    const shade = t < 0.15 ? 0.35 + t * 4 : 1 // lash line: darker along the edge
    for (let i = 0; i <= NA; i++) {
      const az = -AZ + (2 * AZ * i) / NA
      // the edge curves: down toward the corners for the upper lid, up for the lower
      const e = el + (up ? -1 : 1) * 0.35 * (az / AZ) * (az / AZ) * (1 - t)
      p.set(0, 0, 0)
        .addScaledVector(X, Math.sin(az) * Math.cos(e))
        .addScaledVector(Y, Math.sin(e))
        .addScaledVector(Z, Math.cos(az) * Math.cos(e))
      nor.push(p.x, p.y, p.z)
      pos.push(p.x * r, p.y * r, p.z * r)
      col.push(f.col[0] * shade, f.col[1] * shade, f.col[2] * shade)
      uvs.push(f.uv[0], f.uv[1])
    }
  }
  for (let j = 0; j < NE; j++)
    for (let i = 0; i < NA; i++) {
      const a = j * (NA + 1) + i
      const b = a + NA + 1
      idx.push(a, b, a + 1, a + 1, b, b + 1)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  return g
}

/** All four lid shells as one skinned mesh on the lid bones (one draw call per captain). */
function addLidShells(root: THREE.Object3D, id: ElementId): void {
  const lids: THREE.Bone[] = []
  root.traverse((o) => {
    const k = (o.userData.face as { kind?: string } | undefined)?.kind
    if (k === 'lidUp' || k === 'lidLo') lids.push(o as THREE.Bone)
  })
  if (lids.length === 0) return
  root.updateMatrixWorld(true)
  const toRoot = root.matrixWorld.clone().invert()
  const lidKey = lookKey(id)
  let g = lidCache.get(lidKey)
  if (!g) {
    const pos: number[] = []
    const nor: number[] = []
    const col: number[] = []
    const uvs: number[] = []
    const si: number[] = []
    const sw: number[] = []
    const idx: number[] = []
    const p = new THREE.Vector3()
    lids.forEach((lid, b) => {
      const part = lidShellGeometry(lid)
      const m = toRoot.clone().multiply(lid.matrixWorld)
      const nm = new THREE.Matrix3().getNormalMatrix(m)
      const base = pos.length / 3
      const P = part.getAttribute('position')
      const N = part.getAttribute('normal')
      const Cl = part.getAttribute('color')
      for (let i = 0; i < P.count; i++) {
        p.fromBufferAttribute(P, i).applyMatrix4(m)
        pos.push(p.x, p.y, p.z)
        p.fromBufferAttribute(N, i).applyMatrix3(nm).normalize()
        nor.push(p.x, p.y, p.z)
        col.push(Cl.getX(i), Cl.getY(i), Cl.getZ(i))
        uvs.push(part.getAttribute('uv').getX(i), part.getAttribute('uv').getY(i))
        si.push(b, 0, 0, 0)
        sw.push(1, 0, 0, 0)
      }
      for (const k of Array.from(part.getIndex()!.array as ArrayLike<number>)) idx.push(base + k)
      part.dispose()
    })
    g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4))
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4))
    g.setIndex(idx)
    lidCache.set(lidKey, g)
  }
  // the captain's own face skin material (same texture, sheen and lighting), seen from both sides
  let skin: THREE.Material | null = null
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh && !skin && (m.material as THREE.Material).name?.includes('face_skin')) skin = m.material as THREE.Material
  })
  const mat = skin ? (skin as THREE.Material).clone() : new THREE.MeshStandardMaterial({ color: 0xc89a7c, roughness: 0.55 })
  ;(mat as THREE.MeshStandardMaterial).vertexColors = true
  // Trial (16 Dec close-ups): one texel for the whole shell, so a normal map read at a single point has no
  // slope to work from, and with the sheen and full shine the smooth cap lit a closed lid pale grey-pink.
  // The samurai's own lids are left as they were.
  if (TRIAL_LOOK) {
    const pm = mat as THREE.MeshPhysicalMaterial
    pm.normalMap = null
    if (pm.isMeshPhysicalMaterial) {
      pm.sheen = 0
      pm.specularIntensity = 0.3
    }
    pm.roughness = Math.max(pm.roughness, 0.8)
  }
  mat.side = THREE.DoubleSide
  mat.name = `${id}_lid`
  const mesh = new THREE.SkinnedMesh(g, mat)
  mesh.name = 'lid_shells'
  mesh.frustumCulled = false
  root.add(mesh)
  mesh.updateMatrixWorld(true)
  // like glTF meshes: bind at the mesh's own world matrix, bones at their current (rest) pose
  mesh.bind(new THREE.Skeleton(lids, lids.map((l) => l.matrixWorld.clone().invert())), mesh.matrixWorld.clone())
}

// Multiplies the near-black hair texture into a dark warm brown.
const HAIR_BROWN = [1.7, 1.2, 0.85]

/** Blood under thin skin: warmer ears, cheeks and nose tip, baked into the face's vertex colours. */
function warmFace(root: THREE.Object3D): void {
  root.updateMatrixWorld(true)
  const head = root.getObjectByName('Head')
  const eye = root.getObjectByName('eye_l')
  if (!head || !eye) return
  const hp = head.getWorldPosition(new THREE.Vector3())
  const ey = eye.getWorldPosition(new THREE.Vector3())
  const v = new THREE.Vector3()
  const bump = (x: number, c: number, w: number) => Math.max(0, 1 - Math.abs(x - c) / w)
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || !meshMat(m).includes('face_skin')) return
    const g = m.geometry
    const col = g.getAttribute('color') as THREE.BufferAttribute | undefined
    if (!col || g.userData.warm) return
    g.userData.warm = true
    for (let i = 0; i < col.count; i++) {
      m.getVertexPosition(i, v)
      m.localToWorld(v)
      const ax = Math.abs(v.x - hp.x)
      const dy = v.y - ey.y
      const ear = ax > 0.068 && dy > -0.05 && dy < 0.02 ? 1 : 0
      const cheek = bump(ax, 0.045, 0.02) * bump(dy, -0.03, 0.02) * (v.z > ey.z - 0.01 ? 1 : 0)
      const nose = bump(ax, 0, 0.012) * bump(dy, -0.04, 0.012) * (v.z > ey.z + 0.025 ? 1 : 0)
      const k = Math.min(1, ear * 1 + cheek * 0.7 + nose * 0.6)
      if (k <= 0) continue
      col.setXYZ(i, col.getX(i) * (1 + 0.07 * k), col.getY(i) * (1 - 0.03 * k), col.getZ(i) * (1 - 0.05 * k))
    }
    col.needsUpdate = true
  })
}
