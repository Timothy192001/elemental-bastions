// Walking about a base (pure: no DOM, no three.js). The run is the match's own (move.ts: push-off, carved turns, a
// braking stop) and so is the way the body turns (body-physics.ts), so the fighters' walk, idle and turn clips fit it
// as they are. Added here: walls to slide along, the camera, the prompts.
import { runFacing } from '../../game/body-physics.ts'
import type { CaptainState } from '../../game/captain.ts'
import { MOVE_FEEL } from '../../game/move-feel.ts'
import { type MoveIntent, type MoveState, makeMoveState, stepMove } from '../../game/move.ts'
import { YAW_EASE, easeYaw, wrapAngle, yawRate } from '../../game/smooth.ts'
import { type BaseCollider, type Contact, type Shape, buildShapes, moveCircle, pushOut, slideAlong, touching } from './collide.ts'
import { type InteractionEvents, type InteractionPoint, Interactions } from './interact.ts'
import { type CameraSpot, type Orbit, fitOrbit, makeOrbit, orbitSpot, turnOrbit } from './orbit.ts'

const WALK = 1.6
const RUN = 3.9

export const WALKER = {
  /** the walker's own size (m) */
  radius: 0.4,
  /** with the stick all the way over: somebody at home, walking at their ease (m/s) */
  speed: WALK,
  /** how many times as fast a sprint is; only asked for on purpose (Shift, or the stick at its rim) */
  sprint: (RUN * MOVE_FEEL.sprint) / WALK,
  /** a fighter's run (m/s): the pace on the walls in Defend, and what a footstep's weight is measured by */
  run: RUN,
  /** how fast the pace asked for grows from the walk to the sprint, and falls back (m/s each second) */
  hurry: 7,
  ease: 9.5,
  /** the longest step of the rules, and the longest frame they make up for (s) */
  step: 1 / 60,
  frameMost: 0.1,
} as const

/** What the hands do in a frame. */
export interface WalkerInput {
  /** the stick after its curve: right and ahead, at most 1 long */
  moveX: number
  moveY: number
  sprint: boolean
  /** pixels of look drag (right, down) and of wheel since the last frame */
  lookX: number
  lookY: number
  wheel: number
  /** the button went down since the last frame */
  interact: boolean
}

export function noInput(): WalkerInput {
  return { moveX: 0, moveY: 0, sprint: false, lookX: 0, lookY: 0, wheel: 0, interact: false }
}

export interface WalkerState {
  x: number
  z: number
  /** the way the body faces, and how fast it turns (rad/s, + = to its right) */
  yaw: number
  turnRate: number
  /** m/s really covered over the ground: walking at a wall is standing */
  speed: number
  /** m/s a full stick asks for now: between the walk and the sprint while one grows out of the other */
  pace: number
  mv: MoveState
}

export function makeWalkerState(x = 0, z = 0, yaw = 0): WalkerState {
  return { x, z, yaw, turnRate: 0, speed: 0, pace: WALKER.speed, mv: makeMoveState() }
}

/** The stick as a wish over the ground, seen from the camera (length kept, at most 1). */
export function stickToWorld(moveX: number, moveY: number, camYaw: number): [number, number] {
  const k = 1 / Math.max(1, Math.hypot(moveX, moveY))
  const sin = Math.sin(camYaw)
  const cos = Math.cos(camYaw)
  return [(moveY * sin - moveX * cos) * k, (moveY * cos + moveX * sin) * k]
}

const intent: MoveIntent = { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }

/** One step of the rules: `wantX, wantZ` is the velocity asked for (m/s). */
function tick(w: WalkerState, shapes: readonly Shape[], wantX: number, wantZ: number, dt: number): void {
  let walls: Contact[] = touching(shapes, w.x, w.z, WALKER.radius)
  // ask only for what the walls leave: along one it runs as fast as the stick points along it
  const [goX, goZ] = slideAlong(wantX, wantZ, walls)
  intent.wantX = goX
  intent.wantZ = goZ
  intent.faceX = Math.sin(w.yaw)
  intent.faceZ = Math.cos(w.yaw)
  stepMove(w.mv, intent, dt)
  const to = moveCircle(shapes, w.x, w.z, w.mv.vx * dt, w.mv.vz * dt, WALKER.radius)
  w.x = to.x
  w.z = to.z
  walls = touching(shapes, w.x, w.z, WALKER.radius)
  ;[w.mv.vx, w.mv.vz] = slideAlong(w.mv.vx, w.mv.vz, walls)
  // stopped by a wall it still turns to where the stick points
  const held = Math.hypot(goX, goZ) < 0.3 && Math.hypot(wantX, wantZ) >= 0.3
  const face = held ? Math.atan2(wantX, wantZ) : runFacing(w.mv.vx, w.mv.vz, goX, goZ)
  if (face !== null) w.yaw = easeYaw(w.yaw, face, dt, yawRate(YAW_EASE.bot, Math.hypot(w.mv.vx, w.mv.vz)))
}

/** One frame of walking, seen from `camYaw`. */
export function stepWalker(w: WalkerState, input: WalkerInput, camYaw: number, shapes: readonly Shape[], dt: number): void {
  // (a sprint is worked up to from the walk, never carried over from before a stop)
  const goal = input.sprint && (input.moveX !== 0 || input.moveY !== 0) ? WALKER.speed * WALKER.sprint : WALKER.speed
  // Keep the first push from a walk gentle until the loaded toe lifts.
  walkAt(w, input, camYaw, shapes, goal, dt, w.pace < 2.1 ? 4.5 : WALKER.hurry, WALKER.ease)
}

/** The same at a pace of `goal` m/s for a full stick, reached by `hurry` and `ease` m/s each second (left out: at once). */
export function walkAt(
  w: WalkerState, input: WalkerInput, camYaw: number, shapes: readonly Shape[], goal: number, dt: number, hurry = Infinity, ease = Infinity,
): void {
  const time = Math.min(WALKER.frameMost, dt)
  if (!(time > 0)) return
  const [wx, wz] = stickToWorld(input.moveX, input.moveY, camYaw)
  const n = Math.ceil(time / WALKER.step - 1e-6)
  const yaw = w.yaw
  let way = 0
  for (let i = 0; i < n; i++) {
    const x = w.x
    const z = w.z
    w.pace = w.pace < goal ? Math.min(goal, w.pace + (hurry * time) / n) : Math.max(goal, w.pace - (ease * time) / n)
    tick(w, shapes, wx * w.pace, wz * w.pace, time / n)
    way += Math.hypot(w.x - x, w.z - z)
  }
  w.speed = way / time
  w.turnRate = -wrapAngle(w.yaw - yaw) / time
}

/** The part of a captain's state that walking decides. */
export type Locomotion = Pick<CaptainState, 'speed' | 'grounded' | 'vy' | 'turnRate' | 'lookYaw' | 'baseY'>

/** Tells a captain's animator what the walker does: hand it a `makeCaptainState()` each frame, then `update` the
 *  animator. Walk, idle, turns and the soft elbows are the animator's own; nothing is posed here. */
export function fillLocomotion(w: WalkerState, camYaw: number, groundY: number, out: Locomotion): void {
  out.speed = w.speed
  out.grounded = true
  out.vy = 0
  out.turnRate = w.turnRate
  out.lookYaw = wrapAngle(camYaw - w.yaw)
  out.baseY = groundY
}

export interface BaseWalkerOptions extends InteractionEvents {
  colliders: readonly BaseCollider[]
  points: readonly InteractionPoint[]
  spawn?: { x: number; z: number; yaw?: number }
  /** the ground's height (left out: flat at 0) */
  groundAt?: (x: number, z: number) => number
}

/** A base to walk about in: the walker, its camera and its prompts, one `update` a frame. */
export class BaseWalker {
  readonly state: WalkerState
  readonly orbit: Orbit
  readonly interactions: Interactions
  private shapes: Shape[]
  private readonly groundAt: (x: number, z: number) => number

  constructor(o: BaseWalkerOptions) {
    const yaw = o.spawn?.yaw ?? 0
    this.shapes = buildShapes(o.colliders)
    const at = pushOut(this.shapes, o.spawn?.x ?? 0, o.spawn?.z ?? 0, WALKER.radius)
    this.state = makeWalkerState(at.x, at.z, yaw)
    this.orbit = makeOrbit(yaw)
    this.groundAt = o.groundAt ?? (() => 0)
    this.interactions = new Interactions(o.points, o)
    fitOrbit(this.orbit, this.shapes, at.x, at.z, 0)
  }

  /** The buildings changed (one was put up or taken down). */
  setColliders(colliders: readonly BaseCollider[]): void {
    this.shapes = buildShapes(colliders)
    const s = this.state
    const at = pushOut(this.shapes, s.x, s.z, WALKER.radius)
    s.x = at.x
    s.z = at.z
  }

  get prompt(): InteractionPoint | null {
    return this.interactions.prompt
  }

  get groundY(): number {
    return this.groundAt(this.state.x, this.state.z)
  }

  update(dt: number, input: WalkerInput): void {
    const s = this.state
    turnOrbit(this.orbit, input.lookX, input.lookY, input.wheel, dt)
    stepWalker(s, input, this.orbit.yaw, this.shapes, dt)
    fitOrbit(this.orbit, this.shapes, s.x, s.z, dt)
    this.interactions.update(s.x, s.z, input.interact)
  }

  /** A tap on the prompt on screen. */
  tap(): boolean {
    return this.interactions.tap()
  }

  cameraSpot(): CameraSpot {
    return orbitSpot(this.orbit, this.state.x, this.groundY, this.state.z)
  }

  locomotion(out: Locomotion): void {
    fillLocomotion(this.state, this.orbit.yaw, this.groundY, out)
  }
}
