// The player on the walls (pure). The run, jump and braking are the match's own (`move.ts`); added here is the ground they
// happen on: stairs taken at a run, a rail to vault, a drop into the yard. Nothing is ever moved to a height: feet follow
// the floor under them, and where there is none within a step's reach the body falls.
import { runFacing } from '../../../game/body-physics.ts'
import type { CaptainState } from '../../../game/captain.ts'
import { type MoveIntent, type MoveState, makeMoveState, stepMove } from '../../../game/move.ts'
import { YAW_EASE, easeYaw, wrapAngle, yawRate } from '../../../game/smooth.ts'
import { type CameraSpot, type Orbit, WALKER, type WalkerInput, fitOrbit, makeOrbit, orbitSpot, stickToWorld, turnOrbit } from '../../walker/index.ts'
import { RAMPART, type RampartSpace } from './rampartWalkway.ts'

export interface RampartInput extends WalkerInput {
  /** Jump went down since the last frame */
  jump?: boolean
}

export interface RampartWalkerState {
  x: number
  y: number
  z: number
  yaw: number
  turnRate: number
  /** m/s really covered over the ground */
  speed: number
  mv: MoveState
}

export class RampartWalker {
  readonly state: RampartWalkerState
  readonly orbit: Orbit
  readonly space: RampartSpace
  /** looks this way whatever the feet do (aiming a throw), or null */
  face: number | null = null
  private readonly intent: MoveIntent = { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }

  constructor(space: RampartSpace, spawn: { x: number; z: number; y?: number; yaw?: number }) {
    this.space = space
    const yaw = spawn.yaw ?? 0
    const y = space.floorAt(spawn.x, spawn.z, spawn.y ?? 0)
    this.state = { x: spawn.x, y, z: spawn.z, yaw, turnRate: 0, speed: 0, mv: makeMoveState() }
    this.orbit = makeOrbit(yaw)
  }

  update(dt: number, input: RampartInput): void {
    const time = Math.min(WALKER.frameMost, dt)
    if (!(time > 0)) return
    const s = this.state
    turnOrbit(this.orbit, input.lookX, input.lookY, input.wheel, time)
    const [wx, wz] = stickToWorld(input.moveX, input.moveY, this.orbit.yaw)
    // (a fight: the match's run, not the walk about the base)
    const v = input.sprint ? WALKER.speed * WALKER.sprint : WALKER.run
    const n = Math.ceil(time / WALKER.step - 1e-6)
    const yaw = s.yaw
    let way = 0
    for (let i = 0; i < n; i++) {
      const { x, z } = s
      this.tick(wx * v, wz * v, !!input.jump && i === 0, time / n)
      way += Math.hypot(s.x - x, s.z - z)
    }
    s.speed = way / time
    s.turnRate = -wrapAngle(s.yaw - yaw) / time
    fitOrbit(this.orbit, this.space.cameraShapes(s.y), s.x, s.z, time)
  }

  /** At a cannon: walks to its gunner's place and turns with the barrel. The camera is the cannon's. */
  stand(spot: { x: number; z: number; yaw: number }, dt: number): void {
    const time = Math.min(WALKER.frameMost, dt)
    if (!(time > 0)) return
    const s = this.state
    const { x, z } = s
    const n = Math.ceil(time / WALKER.step - 1e-6)
    for (let i = 0; i < n; i++) {
      const dx = spot.x - s.x
      const dz = spot.z - s.z
      const d = Math.hypot(dx, dz)
      const v = d < 0.03 ? 0 : Math.min(WALKER.run, d * 7) / d
      this.face = spot.yaw
      this.tick(dx * v, dz * v, false, time / n)
    }
    this.face = null
    // (hopping off, the look goes on from where the barrel pointed)
    this.orbit.yaw = spot.yaw
    s.speed = Math.hypot(s.x - x, s.z - z) / time
    s.turnRate = 0
  }

  private tick(wantX: number, wantZ: number, jump: boolean, dt: number): void {
    const { state: s, space, intent: it } = this
    const r = WALKER.radius
    const [goX, goZ] = space.slide(s.x, s.z, s.y, wantX, wantZ, r)
    it.wantX = goX
    it.wantZ = goZ
    it.faceX = Math.sin(s.yaw)
    it.faceZ = Math.cos(s.yaw)
    it.jump = jump
    const floor = s.y - s.mv.y
    stepMove(s.mv, it, dt)
    s.y = floor + s.mv.y
    const to = space.move(s.x, s.z, s.y, s.mv.vx * dt, s.mv.vz * dt, r, !s.mv.grounded)
    s.x = to.x
    s.z = to.z
    ;[s.mv.vx, s.mv.vz] = space.slide(s.x, s.z, s.y, s.mv.vx, s.mv.vz, r)
    const under = space.floorAt(s.x, s.z, s.y)
    if (s.mv.grounded && s.y - under <= RAMPART.step) {
      s.y = under
      s.mv.y = 0
    } else {
      if (s.mv.grounded) {
        // walked over an edge
        s.mv.grounded = false
        s.mv.vy = 0
      }
      // (a floor that rose above the feet in the air is a stair being landed on)
      s.y = Math.max(s.y, under)
      s.mv.y = s.y - under
    }
    const held = Math.hypot(goX, goZ) < 0.3 && Math.hypot(wantX, wantZ) >= 0.3
    const face = this.face ?? (held ? Math.atan2(wantX, wantZ) : runFacing(s.mv.vx, s.mv.vz, goX, goZ))
    if (face !== null) s.yaw = easeYaw(s.yaw, face, dt, yawRate(YAW_EASE.bot, Math.hypot(s.mv.vx, s.mv.vz)))
  }

  cameraSpot(): CameraSpot {
    return orbitSpot(this.orbit, this.state.x, this.state.y, this.state.z)
  }

  /** For a captain's animator (`BaseHero.state`), standing in a group at the walker's feet. */
  locomotion(out: Pick<CaptainState, 'speed' | 'grounded' | 'vy' | 'turnRate' | 'lookYaw'>): void {
    const s = this.state
    out.speed = s.speed
    out.grounded = s.mv.grounded
    out.vy = s.mv.vy
    out.turnRate = s.turnRate
    out.lookYaw = wrapAngle(this.orbit.yaw - s.yaw)
  }
}
