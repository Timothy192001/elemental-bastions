// Puts the walk on everybody the townsfolk's system draws: the city's people, the watch on the walls, and the crowds and
// patrols other features add. That system stands, works and talks as before; only its own walk is left out for ours.
import { SLOT, type Outfit } from '../../bases/city-details/living-citizens/look.ts'
import { RigSolver, type Cloth, type Pose } from '../../bases/city-details/living-citizens/rig.ts'
import type { LivingCitizensSystem } from '../../bases/city-details/living-citizens/index.ts'
import type { CitizenRole } from '../../bases/city-details/living-citizens/types.ts'
import { advance, newStride, walkOver, type Stride, type Walker } from './gait.ts'

interface Mind { readonly id: number; readonly role: CitizenRole; yaw: number; speed: number; vx: number; vz: number; clock: number }
export interface Figure { readonly mind: Mind; readonly outfit: Outfit }
/** What we use of the system's inside; the test fails if it changes there. */
interface Inside { pose: (f: Figure, dt: number) => void }

const strides = new WeakMap<Figure, Stride>()
/** the one being posed now */
const now = { on: false, along: 1, across: 0, forward: 0, dt: 0 }
const walker: Walker = { role: 'villager', manner: 0, basket: false, clock: 0, speed: 0 }
let stride: Stride = newStride()

function meet(f: Figure, dt: number): void {
  const { mind: m, outfit } = f
  let s = strides.get(f)
  const manner = (m.id * 0.618034 + 0.31) % 1
  if (!s) strides.set(f, (s = newStride(manner)))
  const v = m.speed > 1e-4 ? m.speed : 1
  const sin = Math.sin(m.yaw)
  const cos = Math.cos(m.yaw)
  walker.role = m.role
  walker.manner = manner
  walker.basket = outfit.shown[SLOT.basket]
  walker.clock = m.clock
  walker.speed = m.speed / outfit.height
  now.along = (m.vx * sin + m.vz * cos) / v
  now.across = (m.vx * cos - m.vz * sin) / v
  now.dt = dt
  now.forward = m.speed * Math.max(0, now.along)
  stride = s
}

/** Until the returned function is called. `any`: one system, whose class is the same for all. */
export function wearGait(any: LivingCitizensSystem): () => void {
  const people = Object.getPrototypeOf(any) as Inside
  const { pose } = people
  const { solve } = RigSolver.prototype
  if (typeof pose !== 'function' || typeof solve !== 'function') throw new Error('living-citizens has changed inside')
  let live = true
  const posed = (people.pose = function (this: Inside, f: Figure, dt: number): void {
    if (!live) return pose.call(this, f, dt)
    const { mind } = f
    const { speed } = mind
    meet(f, dt)
    // (told that they stand, the system adds no walk of its own)
    now.on = true
    mind.speed = 0
    try {
      pose.call(this, f, dt)
    } finally {
      mind.speed = speed
      now.on = false
    }
  })
  const solved = (RigSolver.prototype.solve = function (this: RigSolver, p: Pose, cloth: Cloth, speed: number, dt: number): void {
    if (!now.on) return solve.call(this, p, cloth, speed, dt)
    advance(stride, walker.speed, now.dt, now.along, now.across)
    walkOver(p, walker, stride)
    solve.call(this, p, cloth, now.forward, dt)
  })
  return () => {
    live = false
    // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
    if (people.pose === posed) people.pose = pose
    if (RigSolver.prototype.solve === solved) RigSolver.prototype.solve = solve
  }
}
