/**
 * From the game to a body of the 100-clip motion library: reads what a fighter is doing (`CaptainState`, the same one the
 * captains' own animator reads) and says it in the graph's words: how fast and which way, which clip on which second, and
 * what has just happened (a jump, a hit, a fall). Knows every kata and combo of the game and which of the 100 roles shows
 * it best; where a role has no exported clip the kata itself plays. Pure, tested in motion-drive.test.ts.
 */
import { CUT_HIT } from './attack-flow.ts'
import type { CaptainState } from './captain.ts'
import { COMBOS } from './combo.ts'
import type { ElementId } from './elements.ts'
import { CALM_CLIP } from './calm-stance.ts'
import type { HandShape } from './hand-pose.ts'
import type { MotionBody } from './motion-body.ts'
import { clamp, wrap } from './motion-math.ts'
import { idleRole, isRole, type ExtraId, type RoleId } from './motion-roles.ts'
import type { MotionClip, MotionEvent, MotionInput, MotionPlace, MoveShow } from './motion-types.ts'
import { KATA_HIT, LEG_CLIPS } from './move-anim.ts'
import { MOVE, type FlightKind } from './move.ts'
import { POUND_CLIP } from './pound-pose.ts'
import { REACT } from './react.ts'

export const DRIVE = {
  /** the Ground Pound. In the air captain.ts poses the coil and the drive (pound-pose.ts) over the fall, so no clip
   *  plays there (the export's drop is a somersault that carries the hips a metre up); the landing is our own clip. `walk`: this long after the blow the legs may go */
  impact: { to: 33 / 30, walk: 0.5 },
  /** how much a clip may be slowed or hurried on its way to the strike; past that its lead-in is cut or it waits */
  pace: [0.7, 1.7],
  /** a strike swings into the blow and settles out of it: this much faster at the blow than at the ends */
  whip: 0.42,
  /** an exported clip whose wind-up would be cut by more than this share leaves the kata to play, which strikes early */
  rushed: 0.45,
  /** above this speed (m/s) an arm move leaves the legs to the walk, wholly by the second number */
  legs: [0.9, 2.2],
  /** how fast the legs are given and taken back (per second) */
  legsEase: 9,
  /** a foe this near (m), or a fight this fresh (s), keeps the body ready */
  foe: 15,
  calm: 4,
  /** seconds from ready to at ease, and back */
  relax: 1.2,
  rouse: 0.25,
  /** the look fades out between these angles (radians): a target behind is not looked at over the shoulder */
  behind: [1.05, 1.75],
  /** how hard a clean hit, one bounced off a block and a stun read (0..1) */
  hit: [0.35, 0.6],
  recoil: 0.45,
  stun: 0.7,
  /** a blow that sends a body up faster than this (m/s), so soon after it (s), has thrown it off its feet */
  flung: [2.4, 0.2],
  /** a bot's only blow (`SWING` in game.ts), the same for every element */
  swing: { dur: 0.46, hitAt: 0.18 },
  /** a slab ridden into a turn: the body leans past the first share of it, until it is back under the second */
  lean: [0.35, 0.25],
  /** a blow let go this soon after gathering power (s), when it was gathered this long, is the charged one */
  charged: [0.12, 0.35],
  /** seconds after a roll's own time that it takes to stand up again */
  rollOut: 0.22,
  /** a wish holds this long (s) without being told again; faster than this (m/s) an untold one is a sprint */
  wish: 0.25,
  sprint: 6.4,
} as const

/** How strongly a body answers a blow of that weight (0..1): from a flinch to the whole body. */
export const hitStrength = (weight: number): number => DRIVE.hit[0] + DRIVE.hit[1] * Math.min(1, Math.max(0, weight))

// ---------------------------------------------------------------------------------------------- the game's katas

type PerElement = Record<ElementId, RoleId>
const each = (earth: RoleId, water: RoleId, fire: RoleId, air: RoleId): PerElement => ({ earth, water, fire, air })

/** Which of the 100 roles shows a kata of the game (one for all, or one per element). */
export const KATA_ROLE: Record<string, RoleId | PerElement> = {
  // strikes
  Kata_Punch: each('earth.gauntlets.hook', 'water.whip.1', 'fire.jab.l', 'air.push'),
  Punch_Cross: each('earth.gauntlets.uppercut', 'water.whip.2', 'fire.jab.r', 'air.blade'),
  Melee_Hook: each('earth.gauntlets.hook', 'water.whip.2', 'fire.arc.l', 'air.blade'),
  Kata_Palm: each('earth.slab', 'water.whip.3', 'fire.ball', 'air.push'),
  Kata_Chop: each('earth.gauntlets.hammer', 'water.whip.4', 'fire.arc.r', 'air.blade'),
  Kata_Cannon: each('earth.slab', 'water.jet', 'fire.ball', 'air.push'),
  Kata_Barrage: each('earth.gauntlets.hammer', 'ice.spikes', 'fire.jab.r', 'air.blade'),
  Kata_StompPunch: each('earth.fissure', 'ice.spikes', 'fire.ball', 'air.slam'),
  // kicks
  Kata_FrontKick: 'fire.kick',
  Kata_SpinKick: 'fire.kick',
  Kata_FlyKick: each('fire.kick', 'fire.kick', 'fire.kick', 'air.leap'),
  Kata_AxeKick: 'fire.kick',
  Kata_Gust: each('earth.stomp', 'fire.kick', 'fire.kick', 'air.push'),
  // raised, thrown and driven through the ground
  Kata_Sweep: each('earth.gauntlets.hook', 'water.jet.sweep', 'fire.arc.r', 'air.cyclone'),
  Kata_Rise: each('earth.pillar', 'water.ring', 'fire.arc.l', 'air.leap'),
  Kata_LiftThrow: each('earth.boulder', 'water.tide.sphere', 'fire.ball', 'air.vacuum'),
  Kata_GroundWave: each('earth.fissure', 'ice.spikes', 'fire.arc.l', 'air.slam'),
  Kata_WaterJet: 'water.jet',
  Kata_Tide: 'water.tide.surge',
  Kata_AirThrow: each('earth.boulder', 'ice.spikes', 'fire.ball', 'air.blade'),
  // the skill moves
  Kata_FireWall: 'guard.fire',
  Kata_WaterWall: 'ice.wall',
  Kata_EarthWall: 'earth.wall',
  Kata_AirWall: 'air.deflect',
  Kata_Lightning: 'fire.lightning',
  Kata_IcePrison: 'ice.prison',
  Kata_PillarRise: 'earth.pillar',
  Kata_Updraft: 'air.cyclone',
  Kata_Heal: 'water.heal',
  Kata_Armour: 'earth.shield',
}

/** The role for a kata thrown by a bender of `el`, or null for a name the game does not know. */
export function kataRole(kata: string, el: ElementId): RoleId | null {
  const r = KATA_ROLE[kata]
  return r === undefined ? null : typeof r === 'string' ? r : r[el]
}

/** The five blows of each element's combo (combo.ts): the stone gauntlets, the whips' open hands, flame jabs, the wind's
 *  palms; where a kick comes, COMBO_EXTRA has it and this is what plays without one. (Where an export brings none of them, the game's own cuts play: `CUTS` in captain.ts.) */
export const COMBO_ROLE: Record<ElementId, readonly RoleId[]> = {
  earth: ['earth.gauntlets.hook', 'earth.gauntlets.uppercut', 'earth.gauntlets.hook', 'earth.stomp', 'earth.gauntlets.hammer'],
  water: ['water.whip.1', 'water.whip.2', 'water.whip.3', 'water.whip.2', 'water.whip.4'],
  fire: ['fire.jab.l', 'fire.jab.r', 'fire.arc.r', 'fire.arc.l', 'fire.kick'],
  air: ['air.blade', 'air.push', 'air.deflect', 'air.push', 'air.leap'],
}

/** The kicks and walls beside the 100 that show a kata, or a blow of the combo (by its number), better than its role
 *  does. Without them in the export, the role plays. */
export const KATA_EXTRA: Partial<Record<ElementId, Record<string, ExtraId>>> = {
  fire: { Kata_SpinKick: 'fire.roundhouse', Kata_AxeKick: 'fire.axe', Kata_FlyKick: 'fire.tornado', Kata_FireWall: 'fire.wall' },
  air: { Kata_SpinKick: 'air.crescent', Kata_AxeKick: 'air.crescent', Kata_FrontKick: 'air.snap', Kata_FlyKick: 'air.double' },
}
export const COMBO_EXTRA: Partial<Record<ElementId, Record<number, ExtraId>>> = {
  // (a kick is a kick: the export draws them for Fire and Air, and Earth and Water throw them too, in their own element:
  // motion-hooks.ts `ownCue`)
  earth: { 2: 'air.snap', 3: 'fire.axe' },
  water: { 2: 'air.crescent', 3: 'fire.heel' },
  fire: { 2: 'fire.roundhouse', 3: 'fire.heel' },
  air: { 1: 'air.snap', 3: 'air.crescent', 4: 'air.double' },
}

/** Loops held for as long as something lasts: first the game's own, then the role that comes nearest. */
export const HOLD: Record<FlightKind | 'gather' | 'gatherAir' | 'slide', readonly [string, RoleId]> = {
  jet: ['Kata_Fly_Jet_Loop', 'fire.dash'],
  glide: ['Kata_Fly_Glide_Loop', 'air.scooter'],
  spout: ['Kata_Fly_Spout_Loop', 'water.surf'],
  surf: ['Kata_Fly_Surf_Loop', 'stone.ride.surf'],
  gather: ['Kata_Horse_Loop', 'idle.earth'],
  gatherAir: ['Kata_Charge_Air_Loop', 'apex'],
  slide: ['stone.ride.surf', 'stone.ride.surf'],
}

/** ... but these the other way round where an export brings the role as a loop: the game's own hardly move in it, and a
 *  body that rides water or stone would stand stiff on top of it. */
const RIDES: ReadonlySet<string> = new Set(['spout', 'surf'])

/** Roles whose blow is in the legs: they keep them, however fast the figure is carried. */
export const LEG_ROLES: ReadonlySet<string> = new Set<RoleId | ExtraId>([
  'fire.roundhouse', 'fire.heel', 'fire.sweep', 'fire.axe', 'fire.tornado', 'air.crescent', 'air.snap', 'air.double', 'air.butterfly',
  'fire.kick', 'earth.stomp', 'air.leap', 'air.slam', 'air.cyclone', 'air.scooter', 'water.surf', 'fire.dash', 'fire.finisher', 'earth.finisher', 'water.finisher',
  'stone.ride.mount', 'stone.ride.surf', 'stone.ride.leanL', 'stone.ride.leanR', 'stone.ride.dismount', 'dodge.spin', 'backflip', 'duck', 'land.roll',
])
/** Whether a clip needs its own legs under it (a kick, a stomp, a deep crouch). */
export const needsLegs = (clip: string): boolean => LEG_ROLES.has(clip) || LEG_CLIPS.has(clip)

const FIST = /^(fire\.(jab|kick|dash)|earth\.(gauntlets|stomp|splitstone|fissure|finisher)|stone\.spikes|knock|breakfree)/
const LOOSE = /^(stone\.ride|walk|jog|sprint|start|stop|pivot|land|jump|apex|dash|duck|backflip|kipup|recover|hit|dodge)/
const OPEN_KATA = /Palm|Cannon|Barrage|Heal|Wall|IcePrison|Updraft|PillarRise|Rise|LiftThrow|Tide|WaterJet|Lightning|Chop|AirThrow|Charge_Air|Fly_(Jet|Glide|Spout)/

/** The hands of a role or a kata, for bodies whose clip leaves the fingers alone. */
export function handShape(clip: string): HandShape {
  if (isRole(clip)) return FIST.test(clip) ? 'fist' : LOOSE.test(clip) ? 'loose' : 'palm'
  return OPEN_KATA.test(clip) ? 'palm' : /Fly_Surf|Loop$/.test(clip) ? 'loose' : 'fist'
}
/** Hands on guard, nothing under way. */
const IDLE_HAND: Record<ElementId, HandShape> = { earth: 'fist', fire: 'fist', water: 'palm', air: 'palm' }

// ---------------------------------------------------------------------------------------------- strikes on time

/** How a clip is played so that its strike lands exactly `lead` seconds after the start. */
export interface StrikePlan {
  /** seconds the first frame is held before the clip moves (a clip that would strike too soon) */
  wait: number
  /** where in the clip it begins (a long wind-up is cut, never rushed) */
  from: number
  strike: number
  lead: number
  /** where in the clip it is let go, and when */
  end: number
  over: number
}

/**
 * `strike` and `length` are the clip's own; `lead` is when the game's blow lands. With `total` the clip is done by then
 * (a combo's next blow is waiting), without it the clip runs out at its own pace.
 */
export function strikePlan(strike: number, length: number, lead: number, total = 0): StrikePlan {
  const [lo, hi] = DRIVE.pace
  const at = Math.max(0.02, lead)
  const s = clamp(strike, 0, length)
  const from = Math.max(0, s - at * hi)
  const wait = Math.max(0, at - Math.max(1 / 30, (s - from) / lo))
  const left = length - s
  const rest = total > 0 ? Math.max(0.03, total - at) : Math.max(0.05, left)
  return { wait, from, strike: s, lead: at, end: s + Math.min(left, rest * hi), over: at + rest }
}

/** The clip's second, `t` seconds after the start: never backwards, and exactly `strike` at `lead`. */
export function strikeTime(p: StrikePlan, t: number): number {
  const a = DRIVE.whip
  if (t <= p.lead) {
    const u = clamp((t - p.wait) / Math.max(1e-3, p.lead - p.wait), 0, 1)
    return p.from + (p.strike - p.from) * ((1 - a) * u + a * u * u)
  }
  const w = clamp((t - p.lead) / Math.max(1e-3, p.over - p.lead), 0, 1)
  return p.strike + (p.end - p.strike) * ((1 + a) * w - a * w * w)
}

// ---------------------------------------------------------------------------------------------- one fighter

/** The figure's place, with what the game knows of its way over the ground. */
export interface DrivePlace extends MotionPlace {
  /** how fast it really goes (m/s, in the world) */
  vx: number
  vz: number
  /** where it wants to go (in the world, each -1..1) */
  wishX: number
  wishZ: number
  sprint: boolean
}

/** A body that strafes on its own clips faces its foe with the whole figure: game.ts turns no hips and runs no stride
 *  backwards for it (`Fighter.hipYaw` stays 0), and does not bank it into turns. */
export function ownLegs(cap: { animator: { motion: unknown } } | null | undefined): boolean {
  return !!cap && cap.animator.motion !== null
}

/** A move the drive times itself. */
interface Own {
  /** air: the Ground Pound's dive and blow · cast: a kata let go · combo: on the combo's own clock · hold: a loop, for as long as the state lasts */
  kind: 'cast' | 'combo' | 'hold' | 'air'
  key: string
  plan: StrikePlan | null
  t: number
  legs: boolean
}

export class MotionDrive {
  readonly body: MotionBody
  readonly place: DrivePlace = { x: 0, y: 0, z: 0, yaw: 0, ground: (x, z) => this.ground(x, z), vx: 0, vz: 0, wishX: 0, wishZ: 0, sprint: false }
  /** the element it bends with now (the Harmonist changes it) */
  element: ElementId
  /** the game's own clip for the combo blow under way and how far into it it goes, from captain.ts's `CUTS` */
  cut: { readonly clip: string; readonly to: number } | null = null

  /** for the medallion, the face and the hands */
  casting = false
  playing = ''
  hand: HandShape = 'relaxed'
  /** how much of the fingers the clip poses itself (0..1) */
  fingers = 0
  look = 0

  private readonly input: MotionInput = { vx: 0, vz: 0, wishX: 0, wishZ: 0, sprint: false, grounded: true, y: 0, vy: 0, bend: 'earth', ready: 1, guard: false, lookYaw: 0, lookPitch: 0, move: null }
  private readonly show: MoveShow = { clip: '', t: 0, serial: 0, legs: 0, lift: 0 }
  private own: Own | null = null
  private serial = 0
  private legs = 0
  private ready = 1
  private calm = 0
  private speed = 0
  private placed = false
  /** the figure's scale: everything below is in its own metres */
  private size = 1
  private wished = 0

  // what was seen last, so that each thing is told once
  private alive = true
  private hits = -1
  private staggers = 0
  private recoils = 0
  private guardHits = 0
  private parries = 0
  private down = false
  private stunned = false
  private sinceHit = 9
  /** in the air since a flip: the landing is caught in deep knees */
  private flew = false
  private flung = false
  private lastStep = -1
  /** seconds power has been gathered, and since it was let go */
  private gathered = 0
  private sinceGather = 9
  private lastDash = -1
  private pounding = false
  private dashSaid = 0
  private bendSerial = NaN
  private bendClip = ''
  /** 1 = leaning to its left, -1 = to its right */
  private leaning = 0
  private broken = NaN
  private found = new Map<string, { clip: string; strike: number; length: number } | null>()
  private version = -1
  private calmClip: MotionClip | null = null

  constructor(body: MotionBody, element: ElementId = 'earth') {
    this.body = body
    this.element = element
  }

  /** The clip that leads the upper body now, and its second: the effects an export marks go off by it. */
  get shown(): { readonly clip: MotionClip | null; readonly t: number } {
    return this.body.graph.shown
  }

  /** Where it wants to go (in the world, each -1..1), told by whoever steers it: starts, stops and turns are read from
   *  this. Without it the way the figure goes is taken for its wish. */
  wish(x: number, z: number, sprint = false): void {
    const p = this.place
    p.wishX = x
    p.wishZ = z
    p.sprint = sprint
    this.wished = DRIVE.wish
  }

  /** Once a tick, before `update`: where the figure stands and how fast it goes, read off its node's world matrix. */
  follow(m: ArrayLike<number>, dt: number): void {
    if (dt <= 0) return
    const p = this.place
    // a figure drawn larger or smaller has longer or shorter metres of its own; they are the same ones all its life (a hit
    // squashes it for a moment, which must not shift the ground under its feet)
    const k = Math.cbrt(Math.abs(m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]))) || 1
    const fresh = !this.placed || Math.abs(k / this.size - 1) > 0.15
    if (fresh) this.size = k
    const x = m[12] / this.size
    const y = m[13] / this.size
    const z = m[14] / this.size
    const dx = x - p.x
    const dz = z - p.z
    const vx = dx / dt
    const vz = dz / dt
    const v = Math.sqrt(vx * vx + vz * vz)
    // put somewhere else, not run there
    const moved = fresh || Math.sqrt(dx * dx + dz * dz) > 1.5 + 30 * dt
    if (moved && this.placed) this.reset()
    this.placed = true
    const was = Math.sqrt(p.vx * p.vx + p.vz * p.vz)
    p.x = x
    p.y = y
    p.z = z
    p.yaw = Math.atan2(m[8], m[10])
    p.vx = moved ? 0 : vx
    p.vz = moved ? 0 : vz
    this.wished -= dt
    if (this.wished > 0) return
    const go = !moved && v > 0.04 && v > was - 6 * dt ? 1 / v : 0
    p.wishX = vx * go
    p.wishZ = vz * go
    p.sprint = go > 0 && v > DRIVE.sprint
  }

  /** Put somewhere else, or given to another fighter: nothing is under way and nothing was seen yet. */
  reset(): void {
    this.placed = false
    this.own = null
    this.hits = -1
    this.down = this.stunned = false
    this.alive = true
    this.lastStep = this.lastDash = -1
    this.pounding = false
    this.bendSerial = this.broken = NaN
    this.legs = this.fingers = this.look = this.leaning = 0
    this.sinceGather = 9
    this.body.event({ kind: 'reset' })
  }

  update(dt: number, s: CaptainState): void {
    if (dt <= 0) return
    const p = this.place
    this.groundAt = s.groundAt
    this.baseY = s.baseY
    const sin = Math.sin(p.yaw)
    const cos = Math.cos(p.yaw)
    this.speed = Math.sqrt(p.vx * p.vx + p.vz * p.vz)
    if (this.version !== this.body.lib.version) {
      this.version = this.body.lib.version
      this.found.clear()
      this.calmClip = null
    }
    if (this.hits < 0) this.seen(s)
    this.happenings(dt, s, sin, cos)
    this.moves(dt, s)
    this.mood(dt, s)

    const o = this.input
    // (the figure's left is (cos, -sin), forward (sin, cos))
    o.vx = p.vx * cos - p.vz * sin
    o.vz = p.vx * sin + p.vz * cos
    o.wishX = p.wishX * cos - p.wishZ * sin
    o.wishZ = p.wishX * sin + p.wishZ * cos
    o.sprint = p.sprint
    o.grounded = s.grounded
    o.y = p.y - p.ground(p.x, p.z)
    o.vy = s.vy / this.size
    o.bend = this.element
    o.ready = this.ready
    o.guard = s.blocking && s.alive && s.comboStep < 0
    o.crouch = s.crouching && s.alive
    o.calm = !!s.calm
    o.lookYaw = this.look
    o.lookPitch = 0
    this.body.update(dt, o, p)
  }

  private baseY = 0
  private groundAt: ((x: number, z: number) => number) | null = null
  /** the ground's height in the figure's own metres */
  private ground(x: number, z: number): number {
    return (this.groundAt ? this.groundAt(x * this.size, z * this.size) : this.baseY) / this.size
  }

  /** Take the counters as they are: a body that has just come to a fighter shows none of their old hits. */
  private seen(s: CaptainState): void {
    this.hits = s.hits
    this.staggers = s.staggers
    this.recoils = s.recoils
    this.guardHits = s.guardHits
    this.parries = s.parries
    this.down = s.downT >= 0
    this.alive = s.alive
    if (!s.alive) this.tell({ kind: 'die' })
  }

  private tell(e: MotionEvent): void {
    this.body.event(e)
  }

  // ---- what just happened ----

  private happenings(dt: number, s: CaptainState, sin: number, cos: number): void {
    this.sinceHit += dt
    if (s.alive !== this.alive) {
      this.alive = s.alive
      this.own = null
      this.tell(s.alive ? { kind: 'reset' } : { kind: 'die' })
    }
    if (!s.alive) {
      this.seenHits(s)
      return
    }
    const down = s.downT >= 0
    if (down && !this.down) {
      // fall, lie and kip-up take exactly as long as the game keeps them down
      const d = REACT.down
      this.breakMove(s)
      this.tell({ kind: 'knockdown', lie: d.lie, seconds: d.fall + d.lie + d.rise })
      this.sinceHit = 0
      this.seenHits(s)
    } else if (s.staggers > this.staggers) {
      this.breakMove(s)
      this.tell(s.hitSide === 'front' ? { kind: 'knockback', seconds: s.staggerLen } : { kind: 'hit', side: s.hitSide, strength: 1 })
      this.sinceHit = 0
    } else if (s.hits > this.hits) {
      this.tell({ kind: 'hit', side: s.hitSide, strength: hitStrength(s.hitWeight) })
      this.sinceHit = 0
    } else if (s.recoils > this.recoils) {
      this.tell({ kind: 'blocked', side: 'front', strength: DRIVE.recoil })
      this.sinceHit = 0
    } else if (s.stunned && !this.stunned && !down && this.sinceHit > 0.25) {
      this.breakMove(s)
      this.tell({ kind: 'hit', side: 'front', strength: DRIVE.stun })
      this.sinceHit = 0
    }
    if (s.parries > this.parries) this.tell({ kind: 'blocked', side: s.hitSide, strength: 0.4, parry: true })
    else if (s.guardHits > this.guardHits) this.tell({ kind: 'blocked', side: s.hitSide, strength: 1 })
    const up = !s.grounded && !down && s.vy > DRIVE.flung[0] && this.sinceHit < DRIVE.flung[1] && !s.jumped && !s.doubleJumped && !s.flipped
    if (up && !this.flung && s.hitSide !== 'back') this.tell({ kind: 'flung' })
    this.flung = up || (this.flung && !s.grounded)
    this.down = down
    this.stunned = s.stunned
    this.seenHits(s)

    // evading and leaving the ground
    if (s.dodged || s.dodgeRolled) {
      const p = Math.atan2(s.dodgeX * cos - s.dodgeZ * sin, s.dodgeX * sin + s.dodgeZ * cos)
      const rolls = s.dodgeRoll && !s.dodgeAir
      const left = s.dodgeDur - (s.dodgeRolled ? MOVE.stepDecide : 0)
      this.own = null
      // a water bender goes into the mist, once a dodge, where the export brings it
      const mist = this.element === 'water' && !s.dodgeAir && this.body.lib.real('water.mist')
      if (!mist) this.tell({ kind: 'evade', role: evadeRole(p, rolls), seconds: rolls ? left + DRIVE.rollOut : left })
      else if (s.dodged) this.tell({ kind: 'evade', role: 'water.mist', seconds: left })
    }
    if (s.dashT >= 0) {
      // the dash; a charge goes on after it (twice as long)
      if (this.lastDash < 0 || s.dashT < this.lastDash || (s.dashT > MOVE.dashTime + 0.02 && this.dashSaid === 1)) {
        const first = this.lastDash < 0 || s.dashT < this.lastDash
        this.dashSaid = first ? 1 : 2
        this.own = null
        this.tell({ kind: 'evade', role: s.dashBack ? 'dash.b' : 'dash.f', seconds: first ? MOVE.dashTime : MOVE.chargeTime - s.dashT })
      }
    }
    this.lastDash = s.dashT
    // the third: captain.ts opens the body and turns it over (flip-arc.ts), on top of the jump
    if (s.flipped) this.tell({ kind: 'jump', again: true, flip: true })
    // the second press: up again, and nothing more
    else if (s.doubleJumped) this.tell({ kind: 'jump', again: true })
    else if (s.jumped) this.tell({ kind: 'jump' })
    // the Ground Pound: down with everything, and the blow as the ground is there
    if (s.pounding && !this.pounding) this.own = null
    else if (!s.pounding && this.pounding && s.grounded) this.air(POUND_CLIP)
    this.pounding = s.pounding
    if (s.landed) this.tell({ kind: 'land', fall: landingFall(s, this.flew), roll: s.landKind === 'roll' })
    if (s.flipped) this.flew = true
    else if (s.grounded) this.flew = false
  }

  private seenHits(s: CaptainState): void {
    this.hits = s.hits
    this.staggers = s.staggers
    this.recoils = s.recoils
    this.guardHits = s.guardHits
    this.parries = s.parries
  }

  /** A blow that stops the fighter ends the move under way; the same one does not come back over the flinch. */
  private breakMove(s: CaptainState): void {
    this.own = null
    this.broken = s.bend ? s.bend.serial : NaN
  }

  // ---- which move ----

  /** The clip for a kata of the game: the exported role, or the kata itself, or the role's stand-in. */
  private clipFor(kata: string, role: RoleId | null, lead: number, beside?: ExtraId): { clip: string; strike: number; length: number } | null {
    const key = `${kata}|${role}|${beside ?? ''}`
    let f = this.found.get(key)
    if (f === undefined) {
      const { lib } = this.body
      const own = lib.named(kata)
      // (one that would have to be cut into too far to land in time leaves the blow to the role)
      const more = beside ? lib.extra(beside) : null
      // (a kick's first effect is its pivot or take-off: the blow is the one that says so)
      const blow = more ? (more.fx.find((e) => /kick|wall/.test(e.name))?.t ?? more.strike) : 0
      if (more && blow - lead * DRIVE.pace[1] <= blow * DRIVE.rushed) {
        f = { clip: beside!, strike: blow, length: more.clip.duration }
        this.found.set(key, f)
        return f
      }
      const shown = role ? lib.get(role) : null
      const real = !!role && lib.real(role)
      const late = shown ? shown.strike - lead * DRIVE.pace[1] : 0
      const rushed = !!shown && late > shown.strike * DRIVE.rushed
      const pick = shown && real && !(rushed && own) ? shown : (own ?? shown)
      f = pick ? { clip: pick === own ? kata : role!, strike: pick === own ? (CUT_HIT[kata] ?? KATA_HIT[kata] ?? pick.strike) : pick.strike, length: pick.clip.duration } : null
      this.found.set(key, f)
    }
    return f
  }

  private begin(kind: Own['kind'], key: string, clip: string, plan: StrikePlan | null): void {
    // (in the air and on a slide the legs belong to the pose; only gathering power can be walked with)
    this.own = { kind, key, plan, t: 0, legs: needsLegs(clip) || (kind === 'hold' && key !== 'gather') }
    this.show.clip = clip
    this.show.serial = ++this.serial
    this.show.lift = 0
    // a move started on the run leaves the legs to it at once; one from standing takes them
    this.legs = this.own.legs ? 0 : this.onTheMove()
  }

  /** The clip that ends the way through the air. */
  private air(name: string): boolean {
    if (!this.body.lib.named(name)) return false
    this.begin('air', name, name, null)
    this.own!.legs = true
    this.own!.t = this.show.t = 0
    this.legs = 0
    return true
  }

  /** One tick of it; false: over. */
  private airOn(own: Own, s: CaptainState, dt: number): boolean {
    this.show.t = own.t
    if (own.key === POUND_CLIP) {
      const I = DRIVE.impact
      own.t += dt
      return s.grounded && own.t < I.to && !(own.t > I.walk && this.speed > DRIVE.legs[0])
    }
    return false
  }

  /** 0 = standing: the move has the legs · 1 = carried along: the walk has them. */
  private onTheMove(): number {
    const [a, b] = DRIVE.legs
    return clamp((this.speed - a) / (b - a), 0, 1)
  }

  private moves(dt: number, s: CaptainState): void {
    const step = s.alive && this.alive ? s.comboStep : -1
    const held = !s.alive || s.downT >= 0 || s.staggered
    const [after, atLeast] = DRIVE.charged
    if (s.charging) {
      this.gathered = this.sinceGather > after ? dt : this.gathered + dt
      this.sinceGather = 0
    } else this.sinceGather += dt
    if (s.cast && !held && !s.pounding) {
      const big = this.element === 'earth' && s.cast === 'Kata_Cannon' && this.sinceGather <= after && this.gathered >= atLeast && this.body.lib.real('earth.slab.charged')
      // (a cast may name a role itself: the finishers, which only an export can bring)
      const role = isRole(s.cast) ? s.cast : big ? 'earth.slab.charged' : kataRole(s.cast, this.element)
      const f = role !== s.cast || this.body.lib.real(role) ? this.clipFor(s.cast, role, s.castLead, KATA_EXTRA[this.element]?.[s.cast]) : null
      if (f) this.begin('cast', s.cast, f.clip, strikePlan(f.strike, f.length, s.castLead))
    } else if (step >= 0 && !held && (step !== this.lastStep || this.own?.kind !== 'combo') && !((this.own?.kind === 'cast' || this.own?.kind === 'air') && step === this.lastStep)) {
      const blows = COMBOS[this.element]
      const hit = blows[step % blows.length]
      const bot = step === 0 && Math.abs(s.comboDur - DRIVE.swing.dur) < 1e-3
      const lead = bot ? DRIVE.swing.hitAt : (hit.hitAt / hit.dur) * s.comboDur
      const role = COMBO_ROLE[this.element][step % blows.length]
      const kata = this.cut?.clip ?? 'Kata_Punch'
      const f = this.clipFor(kata, role, lead, bot ? undefined : COMBO_EXTRA[this.element]?.[step % blows.length])
      // (some of the game's clips go on into another blow after the one that is meant)
      if (f) this.begin('combo', `${step}`, f.clip, strikePlan(f.strike, f.clip === kata && this.cut ? Math.min(f.length, this.cut.to) : f.length, lead, s.comboDur))
    }
    this.lastStep = step

    let own = this.own
    if (own && held) own = this.own = null
    if (own?.kind === 'combo') {
      if (step < 0) own = this.own = null
      else {
        own.t = s.comboT
        this.show.t = strikeTime(own.plan!, own.t)
      }
    } else if (own?.kind === 'cast') {
      // (the first tick shows the clip where it begins)
      this.show.t = strikeTime(own.plan!, own.t)
      if (own.t >= own.plan!.over) own = this.own = null
      else own.t += dt
    }
    else if (own?.kind === 'air' && !this.airOn(own, s, dt)) own = this.own = null
    // held for as long as it lasts: flight, gathering power, a slide
    if (!own || own.kind === 'hold') {
      const hold = held || s.comboStep >= 0 ? '' : s.flying && !s.dodging ? s.flying : s.sliding ? 'slide' : s.charging ? (s.grounded ? 'gather' : 'gatherAir') : ''
      if (!hold) own = this.own = null
      else if (own?.key !== hold) {
        const [clip, role] = HOLD[hold]
        const { lib } = this.body
        const ride = RIDES.has(hold) && lib.real(role) && lib.get(role).clip.loop
        this.begin('hold', hold, !ride && (isRole(clip) || lib.named(clip)) ? clip : role, null)
        own = this.own
      } else own.t += dt
      if (own) this.show.t = own.t
    }

    const o = this.input
    const b = s.bend
    if (b && s.alive && !(s.staggered && b.serial === this.broken) && s.downT < 0) {
      // a bending move on the game's own clock
      if (b.serial !== this.bendSerial || b.clip !== this.bendClip) {
        this.bendSerial = b.serial
        this.bendClip = b.clip
        this.serial++
      }
      this.own = null
      this.show.clip = b.clip
      this.show.t = b.t
      this.lean(b.clip, b.lean ?? 0)
      this.show.serial = this.serial
      this.show.legs = this.legs = b.legs ?? 0
      this.show.lift = b.lift
      o.move = this.show
    } else if (own) {
      const want = own.legs ? 0 : this.onTheMove()
      this.legs += (want - this.legs) * (1 - Math.exp(-DRIVE.legsEase * dt))
      this.show.legs = this.legs
      o.move = this.show
    } else {
      this.bendClip = ''
      this.bendSerial = NaN
      o.move = null
    }
  }

  /** Riding a slab round a bend: the surf clip gives way to the lean that fits, on the same beat of its loop. */
  private lean(clip: string, turn: number): void {
    const [into, out] = DRIVE.lean
    this.leaning = turn > (this.leaning > 0 ? out : into) ? 1 : turn < -(this.leaning < 0 ? out : into) ? -1 : 0
    if (!this.leaning) return
    const role: RoleId = this.leaning > 0 ? 'stone.ride.leanL' : 'stone.ride.leanR'
    const surf = this.clipOf(clip)
    if (surf?.role !== 'stone.ride.surf' || !this.body.lib.real(role)) return
    const lean = this.body.lib.get(role)
    const beat = this.show.t / surf.clip.duration
    // (one that leans in and comes up again in one clip stays down in the bend)
    this.show.t = lean.hold ? lean.hold[0] + (0.5 - 0.5 * Math.cos(beat * Math.PI * 2)) * (lean.hold[1] - lean.hold[0]) : beat * lean.clip.duration
    this.show.clip = role
  }

  // ---- how it carries itself ----

  private mood(dt: number, s: CaptainState): void {
    const move = this.input.move
    this.casting = !!move && this.own?.kind !== 'hold' && this.own?.kind !== 'air'
    this.playing = move ? move.clip : ''
    const busy = !!move || s.blocking || s.staggered || s.stunned || s.downT >= 0 || s.dodging || this.sinceHit < 1 || s.foeDist < DRIVE.foe
    this.calm = busy ? 0 : this.calm + dt
    const want = this.calm < DRIVE.calm && !s.calm ? 1 : 0
    const span = want > this.ready ? DRIVE.rouse : DRIVE.relax
    this.ready = want > this.ready ? Math.min(1, this.ready + dt / span) : Math.max(want, this.ready - dt / span)

    // a target behind the back is not looked at (its side would flip from frame to frame)
    const [a, b] = DRIVE.behind
    const yaw = wrap(s.lookYaw)
    const seen = 1 - clamp((Math.abs(yaw) - a) / (b - a), 0, 1)
    const aim = s.alive && !s.dodging && !s.flying ? yaw * seen : 0
    this.look += (aim - this.look) * (1 - Math.exp(-7 * dt))

    // the hands: the clip's own fingers when it has them, else a shape for HandRig
    if (!move && s.calm) this.calmClip ??= this.body.lib.named(CALM_CLIP)
    const c = move ? this.clipOf(move.clip) : (s.calm ? this.calmClip : null) ?? this.body.lib.get(idleRole(this.element))
    this.fingers += ((c?.clip.fingers ? 1 : 0) - this.fingers) * (1 - Math.exp(-14 * dt))
    this.hand = !s.alive ? 'relaxed' : move ? handShape(move.clip) : s.blocking ? IDLE_HAND[this.element] : this.speed > 4 ? 'loose' : this.ready > 0.35 ? IDLE_HAND[this.element] : 'relaxed'
  }

  private clipOf(name: string): MotionClip | null {
    return isRole(name) ? this.body.lib.get(name) : this.body.lib.named(name)
  }
}

/** The evasion that goes `angle` off the way the figure faces (radians, + = left): a roll tumbles, a step stays low. */
export function evadeRole(angle: number, rolls: boolean): RoleId {
  const a = Math.abs(wrap(angle))
  if (a <= Math.PI / 4) return rolls ? 'land.roll' : 'dash.f'
  if (a >= (Math.PI * 3) / 4) return rolls ? 'backflip' : 'dash.b'
  if (rolls) return 'dodge.spin'
  return wrap(angle) > 0 ? 'dash.l' : 'dash.r'
}

/** How hard a landing reads (m/s of fall): a run-out only dips, a ground pound always comes down with all its weight. */
export function landingFall(s: { landImpact: number; landKind: string; landFall?: number }, flip = false): number {
  // (the impact stops counting at the game's hard landing; a body feels a longer fall for what it was)
  const fall = Math.max(s.landImpact * MOVE.hardLandSpeed, s.landFall ?? 0)
  // (a flip is caught in deep knees, on the run a little less)
  if (flip && s.landKind !== 'heavy') return s.landKind === 'runout' ? fall * 0.75 : Math.max(fall, MOVE.hardLandSpeed * 1.3)
  return s.landKind === 'runout' ? fall * 0.45 : s.landKind === 'heavy' ? Math.max(fall, MOVE.hardLandSpeed * 1.4) : fall
}
