// The hero on foot (pure: no DOM, no three.js): the match's own movement (move.ts: push-off, carved turns, a braking
// stop, jump, boost and flip) at Trial 2's pace, with the city's walls to slide along and its stairs underfoot.
import { FIGHT } from '../../../game/bending-fight.ts'
import { runFacing } from '../../../game/body-physics.ts'
import type { CaptainState } from '../../../game/captain.ts'
import { type FlipAim, type MoveIntent, type MoveState, dodgeDuration, isDodging, leaveGround, makeMoveState, stepFlipAim, stepMove } from '../../../game/move.ts'
import { YAW_EASE, easeYaw, wrapAngle, yawRate } from '../../../game/smooth.ts'
import { type Contact, type Shape, WALKER, moveCircle, pushOut, slideAlong, stickToWorld, touching } from '../../walker/index.ts'
import { GROUND, type HubGround } from './ground.ts'

export const HUB_PACE = { walk: FIGHT.walk, sprint: FIGHT.sprint, radius: WALKER.radius } as const

export interface HubInput {
  /** the stick after its curve: right and ahead, at most 1 long */
  moveX: number
  moveY: number
  sprint: boolean
  /** Jump went down (once a press) */
  jump: boolean
}

/** What happened in a frame, for sounds and dust. */
export interface HubMoves {
  jumped: boolean
  boosted: boolean
  flipped: boolean
  /** the fall speed of a landing (m/s), 0 = none */
  landed: number
}

export class HubWalker {
  x: number
  z: number
  yaw: number
  /** the ground under the feet, over the city's floor (m); the feet are at `base + mv.y` */
  base: number
  readonly mv: MoveState = makeMoveState()
  /** m/s really covered over the ground, and how fast the body turns (rad/s, + = to its right) */
  speed = 0
  turnRate = 0
  readonly moves: HubMoves = { jumped: false, boosted: false, flipped: false, landed: 0 }
  /** metres walked on the ground since the start */
  way = 0
  private readonly ground: HubGround
  private readonly aim: FlipAim = { dir: 'front', t: 0 }
  private readonly it: MoveIntent = { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }
  private readonly walls: Shape[] = []

  constructor(ground: HubGround, at: { x: number; z: number; yaw: number; y?: number }) {
    this.ground = ground
    const y = at.y ?? 0
    const free = pushOut(ground.wallsFor(at.x, at.z, y), at.x, at.z, HUB_PACE.radius)
    this.x = free.x
    this.z = free.z
    this.yaw = at.yaw
    this.base = ground.heightAt(free.x, free.z, y)
  }

  /** The feet over the city's floor (m). */
  get feet(): number {
    return this.base + this.mv.y
  }

  /** One frame seen from `camYaw`. `heading`: a wish over the ground (world, at most 1 long) instead of the stick. */
  update(dt: number, input: HubInput, camYaw: number, heading: readonly [number, number] | null = null): void {
    const m = this.moves
    m.jumped = m.boosted = m.flipped = false
    m.landed = 0
    const time = Math.min(WALKER.frameMost, dt)
    if (!(time > 0)) return
    const [wx, wz] = heading ?? stickToWorld(input.moveX, input.moveY, camYaw)
    const n = Math.ceil(time / WALKER.step - 1e-6)
    const yaw = this.yaw
    let way = 0
    // (stepMove clears its own happenings each tick: the frame remembers them)
    let rolled = false
    for (let i = 0; i < n; i++) {
      const x = this.x
      const z = this.z
      this.tick(wx, wz, input, i === 0 && input.jump, camYaw, time / n)
      const went = Math.hypot(this.x - x, this.z - z)
      way += went
      if (this.mv.grounded) this.way += went
      m.jumped ||= this.mv.jumped
      m.boosted ||= this.mv.doubleJumped
      m.flipped ||= this.mv.flipped
      if (this.mv.landed) m.landed = Math.max(m.landed, this.mv.landFall)
      rolled ||= this.mv.landRolled || this.mv.dodged
    }
    this.rolled = rolled
    this.speed = way / time
    this.turnRate = -wrapAngle(this.yaw - yaw) / time
  }

  private rolled = false

  private tick(wx: number, wz: number, input: HubInput, jump: boolean, camYaw: number, dt: number): void {
    const { mv, it } = this
    const shapes = this.ground.wallsFor(this.x, this.z, this.feet, this.walls)
    // up or down a slope the feet cover its length, not its shadow on the floor
    const steep = mv.grounded ? this.ground.slopeAt(this.x, this.z, this.feet) : 0
    const v = (input.sprint ? HUB_PACE.sprint : HUB_PACE.walk) / Math.hypot(1, steep)
    const wantX = wx * v
    const wantZ = wz * v
    let walls: Contact[] = touching(shapes, this.x, this.z, HUB_PACE.radius)
    const [goX, goZ] = slideAlong(wantX, wantZ, walls)
    it.wantX = goX
    it.wantZ = goZ
    it.jump = jump
    it.faceX = Math.sin(this.yaw)
    it.faceZ = Math.cos(this.yaw)
    it.flip = stepFlipAim(this.aim, input.moveY, input.moveX, dt)
    const turned = it.flip !== 'front'
    it.flipX = turned ? Math.sin(camYaw) : undefined
    it.flipZ = turned ? Math.cos(camYaw) : undefined
    stepMove(mv, it, dt)
    const to = moveCircle(shapes, this.x, this.z, mv.vx * dt, mv.vz * dt, HUB_PACE.radius)
    this.x = to.x
    this.z = to.z
    walls = touching(shapes, this.x, this.z, HUB_PACE.radius)
    ;[mv.vx, mv.vz] = slideAlong(mv.vx, mv.vz, walls)
    this.settle()
    // off the ground for a flip to the back or the side the body turns to the view, as in a match
    const flips = !mv.grounded && mv.airJumpsUsed > 0 && turned
    const held = Math.hypot(goX, goZ) < 0.3 && Math.hypot(wantX, wantZ) >= 0.3
    const face = flips ? camYaw : held ? Math.atan2(wantX, wantZ) : runFacing(mv.vx, mv.vz, goX, goZ)
    if (face !== null) this.yaw = easeYaw(this.yaw, face, dt, yawRate(YAW_EASE.bot, Math.hypot(mv.vx, mv.vz)))
  }

  /** The ground changed under the feet: follow a stair, fall off a ledge, or come down on something higher. */
  private settle(): void {
    const { mv } = this
    const feet = this.feet
    const under = this.ground.heightAt(this.x, this.z, feet)
    if (under === this.base) return
    if (mv.grounded) {
      if (under < feet - GROUND.drop) leaveGround(mv, feet - under)
      else mv.y = 0
    } else mv.y = Math.max(0, feet - under)
    this.base = under
  }

  /** Put down somewhere else, standing. */
  place(x: number, z: number, y: number, yaw: number): void {
    Object.assign(this.mv, makeMoveState())
    const free = pushOut(this.ground.wallsFor(x, z, y), x, z, HUB_PACE.radius)
    this.x = free.x
    this.z = free.z
    this.base = this.ground.heightAt(free.x, free.z, y)
    this.yaw = yaw
    this.speed = this.turnRate = 0
  }

  /** Tells the hero's animator what the body does. `floorY`: the world's height of the city's floor. */
  fill(s: CaptainState, camYaw: number, floorY: number): void {
    const { mv, moves } = this
    s.speed = this.speed
    s.grounded = mv.grounded
    s.vy = mv.vy
    s.turnRate = this.turnRate
    s.lookYaw = wrapAngle(camYaw - this.yaw)
    s.baseY = floorY + this.base
    s.height = mv.y
    s.jumped = moves.jumped
    s.doubleJumped = moves.boosted
    s.flipped = moves.flipped
    s.flipDir = mv.flipDir
    s.landed = moves.landed > 0
    s.heavyLanding = mv.landImpact >= 1
    s.landImpact = mv.landImpact
    s.landKind = mv.landKind
    s.landFall = mv.landFall
    s.crouching = mv.crouchT >= 0
    // a fall from the walls is rolled out
    s.dodging = isDodging(mv)
    s.dodged = this.rolled
    s.dodgeAir = mv.dodgeAir
    s.dodgeRoll = mv.dodgeRoll
    s.dodgeRolled = mv.dodgeRolled
    s.dodgeDur = dodgeDuration(mv)
    s.dodgeX = mv.dodgeDirX
    s.dodgeZ = mv.dodgeDirZ
  }
}
