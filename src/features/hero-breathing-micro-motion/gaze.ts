// Whom or what the hero looks at for a moment (pure): somebody near, a door they could go through, the camera when it is in
// front of them. A look, then a while of looking ahead again. Angles are from the way the body faces, + = to its left.
import { makeRng } from '../../bases/core/index.ts'
import { clamp, springTo, wrap, type Spring } from '../../game/motion-math.ts'

const DEG = Math.PI / 180

export const GAZE = {
  /** how near somebody, and a door, has to be (m), and how far to the side they may stand: to look, and to go on looking */
  person: 4.5,
  thing: 3.6,
  side: 75 * DEG,
  hold: 90 * DEG,
  /** seconds a look lasts, and until the next */
  look: [2, 3.6],
  rest: [1.6, 4],
  /** how much of the way the head goes, standing and on the move; how far it turns by this at most; how soon (s) */
  share: [0.75, 0.4],
  most: 34 * DEG,
  /** head against chest, with whatever the library has turned it by already */
  neck: 58 * DEG,
  ease: 0.75,
} as const

export interface Spot {
  x: number
  z: number
  kind: 'person' | 'thing'
}

export type Looking = Spot['kind'] | 'camera' | null

export class Gaze {
  at: Looking = null
  /** the head's own turn on top of the library's (radians) */
  turn = 0
  private x = 0
  private z = 0
  private left = 0.8
  private readonly spring: Spring = { x: 0, v: 0 }
  private readonly rng: () => number

  constructor(seed = 1) {
    this.rng = makeRng(seed)
  }

  /**
   * `me`: where the body stands and faces; `camera`: where the camera is, from the way the body faces (null: not to be looked
   * at); `free`: nothing else has the eyes (a foe does); `head`, `chest`: where the library has them facing now.
   */
  update(dt: number, me: { x: number; z: number; yaw: number }, spots: readonly Spot[], camera: number | null, free: boolean, moving: boolean, head: number, chest: number): number {
    if (!(dt > 0)) return this.turn
    this.left -= dt
    let to = this.where(me, spots, camera)
    if (!free || to === null || this.left <= 0) {
      if (this.at && (!free || this.left <= 0 || to === null)) this.wait(GAZE.rest)
      this.at = to = null
      if (free && this.left <= 0) to = this.pick(me, spots, moving ? null : camera)
    }
    let want = 0
    if (to !== null) {
      const share = GAZE.share[moving ? 1 : 0]
      want = clamp(wrap(to - head) * share, -GAZE.most, GAZE.most)
      want = clamp(head + want, chest - GAZE.neck, chest + GAZE.neck) - head
      // (past the neck's end already: that is the library's look, and it stays)
      if (want * wrap(to - head) < 0) want = 0
    }
    return (this.turn = springTo(this.spring, want, GAZE.ease, dt))
  }

  /** Where what is looked at is now; null once it is gone, far off or behind. */
  private where(me: { x: number; z: number; yaw: number }, spots: readonly Spot[], camera: number | null): number | null {
    if (!this.at) return null
    if (this.at === 'camera') return camera !== null && Math.abs(camera) < GAZE.hold ? camera : null
    // (people walk: the nearest of its kind to where it was)
    let best: Spot | null = null
    let near = 0.8
    for (const s of spots) {
      const d = Math.hypot(s.x - this.x, s.z - this.z)
      if (s.kind !== this.at || d >= near) continue
      near = d
      best = s
    }
    if (!best) return null
    this.x = best.x
    this.z = best.z
    const a = angleTo(me, best)
    return Math.abs(a) < GAZE.hold && Math.hypot(best.x - me.x, best.z - me.z) < GAZE.person * 1.25 ? a : null
  }

  private pick(me: { x: number; z: number; yaw: number }, spots: readonly Spot[], camera: number | null): number | null {
    let best: Spot | null = null
    let least = Infinity
    for (const s of spots) {
      const d = Math.hypot(s.x - me.x, s.z - me.z)
      // (who stands in the hero has no direction; people before doors)
      if (d < 0.4 || d > GAZE[s.kind] || Math.abs(angleTo(me, s)) > GAZE.side) continue
      const rank = d + (s.kind === 'thing' ? GAZE.person : 0)
      if (rank < least) {
        least = rank
        best = s
      }
    }
    if (best) {
      this.at = best.kind
      this.x = best.x
      this.z = best.z
      this.wait(GAZE.look)
      return angleTo(me, best)
    }
    if (camera !== null && Math.abs(camera) < GAZE.side) {
      this.at = 'camera'
      this.wait(GAZE.look)
      return camera
    }
    // nothing there: look about again soon
    this.left = 0.4
    return null
  }

  private wait([a, b]: readonly [number, number]): void {
    this.left = a + (b - a) * this.rng()
  }
}

/** Where a place is from the way a body faces (radians, + = to its left). */
export function angleTo(me: { x: number; z: number; yaw: number }, at: { x: number; z: number }): number {
  return wrap(Math.atan2(at.x - me.x, at.z - me.z) - me.yaw)
}
