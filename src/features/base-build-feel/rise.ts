// Buildings on their way up: the real thing is moved, not a copy, so nothing is made, compiled or uploaded for it. Its shape
// is baked where it stands, so to grow about its own middle its root moves as it is scaled; once up, both are as if nothing
// had been.
import type { Building } from '../../bases/integration/city-details/construction.ts'
import { riseFrom, risePose, type Pose, type Start } from './rules.ts'

interface Set3 {
  set(x: number, y: number, z: number): unknown
}

/** What of a `THREE.Object3D` is moved. */
export interface Root {
  position: Set3
  scale: Set3
}

interface Slot {
  root: Root | null
  x: number
  z: number
  /** how tall it will be (m) */
  top: number
  /** seconds since it set out */
  age: number
  from: Start
  pose: Pose
}

export class Rising {
  private readonly slots: Slot[]
  private busy = 0

  constructor(plots: readonly { x: number; z: number }[]) {
    this.slots = plots.map(({ x, z }) => ({ root: null, x, z, top: 0, age: 0, from: { sunk: 0, wide: 1, tall: 1, time: 0 }, pose: { y: 0, wide: 1, tall: 1 } }))
  }

  /** How many are on their way. */
  get count(): number {
    return this.busy
  }

  going(plot: number): boolean {
    return this.slots[plot].root !== null
  }

  /** How high the building on a plot reaches at this moment, `top` being all of it. */
  height(plot: number, top: number): number {
    const { root, pose } = this.slots[plot]
    return root ? Math.max(0, pose.y + pose.tall * top) : top
  }

  /** `was`: how high the building before it reached until now (0: open ground). Gives the seconds it takes. */
  raise(plot: number, root: Root, b: Building, top: number, was: number): number {
    const s = this.slots[plot]
    const low = s.root ? -s.pose.y : 0
    if (!s.root) this.busy++
    s.root = root
    s.top = top
    s.age = 0
    riseFrom(s.from, b, top, was, low)
    this.stand(s)
    return s.from.time
  }

  /** Gives the plots that have come to rest as bits (1: the first plot). Sets numbers, makes nothing. */
  update(dt: number): number {
    let stood = 0
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]
      if (!s.root) continue
      s.age += dt
      this.stand(s)
      if (s.age < s.from.time) continue
      s.root = null
      this.busy--
      stood |= 1 << i
    }
    return stood
  }

  /** It is taken away, or has to be up at once. */
  end(plot: number): void {
    const s = this.slots[plot]
    if (!s.root) return
    s.age = s.from.time
    this.stand(s)
    s.root = null
    this.busy--
  }

  private stand(s: Slot): void {
    const { y, wide, tall } = risePose(s.pose, s.age / s.from.time, s.top, s.from)
    s.root!.position.set(s.x * (1 - wide), y, s.z * (1 - wide))
    s.root!.scale.set(wide, tall, wide)
  }
}
