// The two of the watch: the townsfolk's own system with guards alone in it, our sentries in place of its mind. So they are
// dressed, lit, drawn and walk like the other soldiers of the city, and what makes those finer makes these finer too. Only
// the free arm is ours: it holds a lantern out.
import type * as THREE from 'three'
import { createLivingCitizensSystem, type CitizenCollider, type CitizenWaypoint, type LivingCitizensSystem } from '../../bases/city-details/living-citizens/index.ts'
import { TEXELS } from '../../bases/city-details/living-citizens/material.ts'
import { ARM, BONE, BONES, P, RigSolver, type Cloth, type Pose } from '../../bases/city-details/living-citizens/rig.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { Point } from '../../bases/layout/index.ts'
import { WALK, type Sentry } from './rules.ts'
import { Stride } from './stride.ts'

interface Mind {
  x: number; z: number; yaw: number; speed: number; vx: number; vz: number
  state: 'idle' | 'walk'; stateT: number; clock: number; walked: number
}
interface Figure { mind: Mind; outfit: { height: number; breadth: number }; crew: { data: Float32Array }; row: number }
type PoseFigure = (f: Figure, dt: number) => void
/** What we use of the system's inside; the test fails if it changes there. */
interface Inside { brain: { update: (dt: number) => void }; figures: Figure[]; solver: RigSolver; pose: PoseFigure }
/** A `RigSolver`'s own way to solve one arm. */
type SolveArm = (p: Pose, o: number, up: string, lo: string, hand: string, prop: string) => void

/** The lantern arm: the hand out in front of the left hip, the elbow beside the body, the fist round the ring. */
const HOLD: Readonly<Record<keyof typeof ARM, number>> = {
  x: 0.31, y: 1.13, z: 0.3, follow: 1, ex: 0.8, ey: -0.6, ez: -0.35, wrist: 0, ax: 0.15, ay: 0, az: 1, grip: 1,
}

export class Guards {
  readonly group: THREE.Group
  /** the circles others step round */
  readonly rings: CitizenCollider[]
  private readonly system: LivingCitizensSystem
  private readonly figures: readonly Figure[]
  /** the list the system draws from: whoever is not on duty is not in it */
  private readonly drawn: Figure[]
  private readonly sentries: readonly Sentry[]
  /** their walk, recorded once; before that nobody is shown */
  private stride: Stride | null = null
  /** strides walked, and how much of them walks (0 stands .. 1) */
  private readonly phase: Float64Array
  private readonly walks: Float64Array

  constructor(o: { faction: FactionId; seed: number; sentries: readonly Sentry[]; fine: boolean; shadows: boolean }) {
    const { sentries } = o
    this.sentries = sentries
    this.phase = new Float64Array(sentries.length)
    this.walks = new Float64Array(sentries.length)
    this.system = createLivingCitizensSystem({
      faction: o.faction, seed: o.seed + 8117, maxCount: sentries.length, quality: o.fine ? 'high' : 'low', castShadow: o.shadows, workProps: false, sparks: false,
      waypoints: sentries.map((s, i): CitizenWaypoint => ({ id: `night-${i}`, x: s.x, z: s.z, role: 'guard', activity: 'idle', patrol: `night-${i}` })),
    })
    this.group = this.system.group
    this.group.name = 'night-watch-guards'
    const inside = this.system as unknown as Inside
    const { figures, solver, brain } = inside
    const arm = (solver as unknown as { arm?: SolveArm } | undefined)?.arm
    if (typeof brain?.update !== 'function' || figures?.length !== sentries.length || !arm || typeof inside.pose !== 'function') {
      this.system.dispose()
      throw new Error('living-citizens has changed inside')
    }
    this.figures = [...figures]
    this.drawn = figures
    figures.length = 0
    this.rings = sentries.map(() => ({ kind: 'citizen', x: 0, z: 0, radius: 0.32 }))
    brain.update = (dt) => this.follow(dt)
    // (looked up at each call: others may lay a finer walk over everybody's)
    solver.solve = function (this: RigSolver, p: Pose, cloth: Cloth, speed: number, dt: number): void {
      RigSolver.prototype.solve.call(this, p, cloth, speed, dt)
      p[P.aL + ARM.x] = HOLD.x
      p[P.aL + ARM.y] = HOLD.y
      p[P.aL + ARM.z] = HOLD.z
      p[P.aL + ARM.follow] = HOLD.follow
      p[P.aL + ARM.ex] = HOLD.ex
      p[P.aL + ARM.ey] = HOLD.ey
      p[P.aL + ARM.ez] = HOLD.ez
      p[P.aL + ARM.wrist] = HOLD.wrist
      p[P.aL + ARM.ax] = HOLD.ax
      p[P.aL + ARM.ay] = HOLD.ay
      p[P.aL + ARM.az] = HOLD.az
      p[P.aL + ARM.grip] = HOLD.grip
      arm.call(this, p, P.aL, 'armL', 'foreL', 'handL', 'propL')
    }
    this.follow(1e-3)
  }

  /** Records their walk, with whatever others have laid over everybody's by now (`npc-citizen-natural-gait` comes with
   *  the city's first frame). Some 250 poses, once: in the frame that follows the loading page. */
  record(): void {
    if (this.stride) return
    const inside = this.system as unknown as Inside
    const [f] = this.figures
    const { mind, row } = f
    const { data } = f.crew
    const at = row * TEXELS * 4
    const size = BONES.length * 12
    const was = { ...mind }
    const real = (Object.getPrototypeOf(inside) as Inside).pose
    // (where a walking head is furthest round to one side, and to the other: `poses.ts` `walk`)
    const half = Math.PI / 0.31
    this.stride = new Stride(size, (walks, clock, dt, out, to) => {
      const state = walks ? 'walk' : 'idle'
      mind.stateT = mind.state === state ? mind.stateT + dt : 0
      mind.speed = walks ? WALK.pace : 0
      Object.assign(mind, { state, clock, yaw: 0, vx: 0, vz: mind.speed, z: mind.z + mind.speed * dt, walked: mind.walked + mind.speed * dt })
      real.call(inside, f, dt)
      for (let i = 0; i < size; i++) out[to + i] = data[at + i]
    }, [half * 0.5, half * 1.5])
    Object.assign(mind, was)
    inside.pose = (g) => this.play(this.figures.indexOf(g))
  }

  private play(i: number): void {
    const { mind: m, crew, row } = this.figures[i]
    this.stride!.play(this.phase[i], 0.5 + 0.5 * Math.sin(m.clock * 0.31 + i * 2), this.walks[i], m.clock + i * 5.3, crew.data, row * TEXELS * 4)
  }

  show(i: number, on: boolean): void {
    const f = this.figures[i]
    const at = this.drawn.indexOf(f)
    if (on && at < 0) this.drawn.push(f)
    else if (!on && at >= 0) this.drawn.splice(at, 1)
  }

  update(dt: number, player: Point | null): void {
    this.system.update(dt, player)
  }

  private follow(dt: number): void {
    for (let i = 0; i < this.figures.length; i++) {
      const s = this.sentries[i]
      const { mind: m } = this.figures[i]
      const state = s.speed > 0.05 ? 'walk' : 'idle'
      // The step shortens as they slow down, so the foot that is down stays where it is.
      const k = Math.sqrt(Math.min(1, s.speed / WALK.pace))
      this.walks[i] += (k - this.walks[i]) * (1 - Math.exp(-9 * dt))
      if (this.stride) this.phase[i] = (this.phase[i] + (s.speed * dt) / (WALK.pace * this.stride.time * Math.max(0.35, this.walks[i]))) % 1
      m.x = this.rings[i].x = s.x
      m.z = this.rings[i].z = s.z
      m.yaw = s.yaw
      m.speed = s.speed
      m.vx = Math.sin(s.yaw) * s.speed
      m.vz = Math.cos(s.yaw) * s.speed
      m.walked = s.walked
      m.clock += dt
      m.stateT = m.state === state ? m.stateT + dt : 0
      m.state = state
    }
  }

  /** Where guard `i` holds the lantern, in the world: read off the very bones that are drawn. */
  hand(i: number, out: THREE.Vector3): THREE.Vector3 {
    const { mind: m, outfit, crew, row } = this.figures[i]
    // (what is held has its joint at 0: the bone's last column is its place)
    const at = (row * TEXELS + BONE.propL * 3) * 4 + 3
    const x = crew.data[at] * outfit.breadth
    const z = crew.data[at + 8] * outfit.height
    const s = Math.sin(m.yaw)
    const c = Math.cos(m.yaw)
    return out.set(m.x + c * x + s * z, crew.data[at + 4] * outfit.height, m.z - s * x + c * z)
  }

  info() {
    return this.system.info()
  }

  dispose(): void {
    this.system.dispose()
  }
}
