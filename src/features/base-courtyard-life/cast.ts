// The bodies: the townsfolk's own system (`living-citizens`), so ours are dressed, lit and drawn as everybody else in the
// yard is, and whoever makes that look finer makes ours finer too. Its mind is taken out for the one in `life.ts`, and a
// person at something of ours is posed by `poses.ts` instead.
import type * as THREE from 'three'
import { createLivingCitizensSystem, type CitizenWaypoint, type LivingCitizensSystem } from '../../bases/city-details/living-citizens/index.ts'
import type { Doing, Going } from '../../bases/city-details/living-citizens/poses.ts'
import type { Cloth, Pose, RigSolver } from '../../bases/city-details/living-citizens/rig.ts'
import { TEXELS } from '../../bases/city-details/living-citizens/material.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { gripPose, lookPose, sparPose, type Look, type Steps } from './poses.ts'
import { SHAPE_SIZE, type Shape } from './spar.ts'

/** One of ours. The first part is the system's own record of a person, which it draws from. */
export interface Mind {
  id: number
  role: 'recruit' | 'merchant'
  x: number
  z: number
  yaw: number
  speed: number
  vx: number
  vz: number
  state: 'idle' | 'walk' | 'work'
  stateT: number
  clock: number
  walked: number
  attending: boolean
  partner: number
  speaking: boolean
}

export interface Person {
  mind: Mind
  /** what they are at that the system does not know */
  look: Look | 'spar' | null
  shape: Shape
  /** hands on the shafts, 0..1, where those are (in the figure's own space, unscaled), and the way they run */
  grip: number
  grips: Float64Array
  gripX: number
  gripZ: number
}

interface Figure {
  mind: Mind
  outfit: { height: number; breadth: number }
  crew: { data: Float32Array }
  row: number
  pose: Pose
  gap: Pose
  gapT: number
  shown: Pose
  doing: string
  doingT: number
  cloth: Cloth
}

/** What we use of the system's inside; the test fails if it changes there. */
interface Inside {
  brain: { update: (dt: number, player: { x: number; z: number } | null) => void }
  figures: Figure[]
  solver: RigSolver
  pose: (f: Figure, dt: number) => void
}

/** Seconds one thing flows over into the next, as the system has it. */
const BLEND = 0.5
const held = new Float64Array(6)

export class Cast {
  readonly group: THREE.Group
  readonly people: Person[]
  private readonly system: LivingCitizensSystem
  private readonly sizes: { height: number; breadth: number }[]

  constructor(o: {
    faction: FactionId; seed: number; recruits: number; merchants: number; fine: boolean; shadows: boolean
    groundAt: (x: number, z: number) => number
    think: (dt: number) => void
  }) {
    const of = (role: 'recruit' | 'merchant', n: number): CitizenWaypoint[] =>
      Array.from({ length: n }, (_, i) => ({ id: `${role}-${i}`, x: i, z: 0, yaw: 0, role, activity: 'work' }))
    this.system = createLivingCitizensSystem({
      // (another seed than the city's own people, or they would meet their doubles)
      faction: o.faction, seed: o.seed + 2741, waypoints: [...of('recruit', o.recruits), ...of('merchant', o.merchants)],
      maxCount: o.recruits + o.merchants, quality: o.fine ? 'high' : 'low', castShadow: o.shadows, workProps: false, sparks: false,
      groundAt: o.groundAt,
    })
    this.group = this.system.group
    this.group.name = 'base-courtyard-life'
    const inside = this.system as unknown as Inside
    if (typeof inside.brain?.update !== 'function' || typeof inside.pose !== 'function' || !inside.figures || !inside.solver) {
      throw new Error('living-citizens has changed inside')
    }
    inside.brain.update = o.think
    this.people = inside.figures.map(({ mind }): Person => ({
      mind, look: null, shape: new Float64Array(SHAPE_SIZE), grip: 0, grips: new Float64Array(6), gripX: 0, gripZ: 1,
    }))
    this.sizes = inside.figures.map((f) => ({ ...f.outfit }))
    const byMind = new Map(inside.figures.map((f, i) => [f, this.people[i]]))
    // (whatever stands on the prototype by then, another feature's walk too)
    const usual = Object.getPrototypeOf(this.system) as Inside
    const doing: Doing = { role: 'recruit', t: 0, clock: 0, manner: 0, speaking: false, basket: false }
    const going: Going = { state: 'idle', attending: false, speed: 0, walked: 0, along: 1, across: 0 }
    const steps: Steps = { walked: 0, speed: 0, along: 1, across: 0 }
    inside.pose = (f, dt) => {
      const p = byMind.get(f)!
      const m = f.mind
      const { solver } = inside
      const { height, breadth } = f.outfit
      // (nobody there: see `show`)
      if (!height) return
      if (!p.look || m.attending) {
        usual.pose.call(this.system as unknown as Inside, f, dt)
        if (p.grip > 0) {
          const g = p.grips
          for (let i = 0; i < 6; i += 3) {
            held[i] = g[i] / breadth
            held[i + 1] = g[i + 1] / height
            held[i + 2] = g[i + 2] / height
          }
          gripPose(f.shown, p.grip, held, p.gripX, p.gripZ, 0.1 * Math.min(1, m.speed / 0.6))
          solver.solve(f.shown, f.cloth, m.speed, dt)
          solver.write(f.crew.data, f.row * TEXELS * 4)
        }
        return
      }
      if (f.doing !== p.look) {
        f.gap.set(f.shown)
        f.gapT = 0
        f.doing = p.look
        f.doingT = 0
      } else f.doingT += dt
      const v = m.speed || 1
      const s = Math.sin(m.yaw)
      const c = Math.cos(m.yaw)
      const ahead = (m.vx * s + m.vz * c) / v
      const across = (m.vx * c - m.vz * s) / v
      if (p.look === 'spar') {
        steps.walked = m.walked / height
        steps.speed = m.speed
        steps.along = ahead
        steps.across = across
        sparPose(f.pose, p.shape, steps, m.clock)
      } else {
        doing.role = m.role
        doing.t = f.doingT
        doing.clock = m.clock
        doing.manner = (m.id * 0.618034 + 0.31) % 1
        going.speed = m.speed
        going.walked = m.walked / height
        going.along = ahead
        going.across = across
        lookPose(f.pose, p.look, doing, going)
      }
      f.gapT += dt
      const k = Math.min(1, f.gapT / BLEND)
      const e = k * k * (3 - 2 * k)
      for (let i = 0; i < f.shown.length; i++) f.shown[i] = f.gap[i] + (f.pose[i] - f.gap[i]) * e
      solver.solve(f.shown, f.cloth, m.speed * Math.max(0, ahead), dt)
      solver.write(f.crew.data, f.row * TEXELS * 4)
    }
  }

  /** Somebody without a place is not drawn. (Told by hand: the system draws whoever it has cast.) */
  show(i: number, on: boolean): void {
    const f = (this.system as unknown as Inside).figures[i]
    f.outfit.height = on ? this.sizes[i].height : 0
    f.outfit.breadth = on ? this.sizes[i].breadth : 0
  }

  shown(i: number): boolean {
    return (this.system as unknown as Inside).figures[i].outfit.height > 0
  }

  update(dt: number, player: { x: number; z: number } | null): void {
    this.system.update(dt, player)
  }

  info() {
    return this.system.info()
  }

  dispose(): void {
    this.system.dispose()
  }
}
