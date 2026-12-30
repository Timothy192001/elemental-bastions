// The way a body is drawn while the rules only nudge its fighter along: evenly, close by where they really are (pure, in place,
// makes nothing). README.md.
export const STEADY = {
  /** m/s: a fighter who goes so much faster or slower than the even way means it, and is drawn where they are again. A nudge
   *  is over before it gets there */
  off: 2.4,
  /** ... and so has one who has got this far (m) from where they are drawn */
  leash: 0.14,
  /** m/s: slower than this they stand, and a nudge may follow */
  rest: 0.05,
  /** Nudged along on the move: they brake and push off again (m/s each second, more than `push`), so often that what each time
   *  leaves behind, gone in `fade` seconds, comes to `often`; it is over once that is `rare`, and the body where the fighter is */
  push: 10,
  fade: 0.25,
  often: 1.5,
  rare: 0.3,
  near: 0.01,
  like: 0.15,
  /** seconds over which the nudges are evened out: there are six to twenty of them a second */
  even: 0.15,
  /** 1/s: how fast the drawn body closes up to the real one meanwhile, and once they have set off */
  close: 5,
  join: 14,
  /** m/s of the even way at which the feet begin to step along, and at which they stand still again */
  step: [0.14, 0.07],
  /** ... and they go on for so long (s) at least: at a crawl the next nudge is a while in coming */
  hold: 0.4,
  /** how much they want to get there (0..1): enough for a walk, too little for the lunge a run begins with (`motion-graph.ts`) */
  wish: 0.25,
  /** m/s: the slowest walk there is a stride for (`GRAPH.gait.creep`) */
  walk: 0.3,
  /** m in one tick (and m/s on top): put somewhere else, as `MotionDrive.follow` sees it */
  jump: [1.5, 30],
} as const

export interface Steady {
  /** the real place last tick; `seen`: there was one */
  x: number
  z: number
  seen: boolean
  /** the way is being evened out (false: the body is where the fighter is, or on its way there) */
  even: boolean
  /** the even way (m/s) */
  vx: number
  vz: number
  /** from the real place to the drawn one (m, in the world) */
  ox: number
  oz: number
  /** the real speed last tick, whether they braked last, and how often they pushed off again lately */
  v: number
  braked: boolean
  pushes: number
  /** the feet step along, for how much longer at least */
  steps: boolean
  hold: number
}

export const makeSteady = (): Steady => ({ x: 0, z: 0, seen: false, even: false, vx: 0, vz: 0, ox: 0, oz: 0, v: 0, braked: false, pushes: 0, steps: false, hold: 0 })

export function forget(d: Steady): void {
  d.seen = d.even = d.steps = d.braked = false
  d.vx = d.vz = d.ox = d.oz = d.v = d.pushes = d.hold = 0
}

/** One tick: the fighter is at (x, z) now. `free`: nothing but their own legs moves them (no blow, fall, dodge or guard). */
export function steady(d: Steady, x: number, z: number, dt: number, free: boolean): void {
  const S = STEADY
  const dx = x - d.x
  const dz = z - d.z
  const far = Math.sqrt(dx * dx + dz * dz)
  const jumped = d.seen && far > S.jump[0] + S.jump[1] * dt
  if (!d.seen || jumped) forget(d)
  const fresh = !d.seen
  d.x = x
  d.z = z
  d.seen = true
  if (fresh) return
  const v = far / dt
  const gain = (v - d.v) / dt
  d.v = v
  d.pushes *= Math.exp(-dt / S.fade)
  if (gain < -S.push) d.braked = true
  else if (gain > S.push && d.braked) {
    d.braked = false
    d.pushes++
  }
  const k = 1 - Math.exp(-dt / S.even)
  d.vx += (dx / dt - d.vx) * k
  d.vz += (dz / dt - d.vz) * k
  if (d.even) {
    const keep = Math.exp(-S.close * dt)
    d.ox = (d.ox + d.vx * dt - dx) * keep
    d.oz = (d.oz + d.vz * dt - dz) * keep
    const off = Math.sqrt(d.ox * d.ox + d.oz * d.oz)
    const ux = dx / dt - d.vx
    const uz = dz / dt - d.vz
    const other = Math.sqrt(ux * ux + uz * uz)
    const over = v > S.rest && d.pushes < S.rare && off < S.near && other < S.like
    if (!free || over || (other > S.off && d.pushes < S.often) || off > S.leash) d.even = d.steps = false
    else if (Math.sqrt(d.vx * d.vx + d.vz * d.vz) > S.step[d.steps ? 1 : 0]) {
      if (!d.steps || v > S.rest) d.hold = S.hold
      d.steps = true
    } else if ((d.hold -= dt) <= 0) d.steps = false
    return
  }
  const keep = Math.exp(-S.join * dt)
  d.ox *= keep
  d.oz *= keep
  if (d.ox * d.ox + d.oz * d.oz < 1e-8) d.ox = d.oz = 0
  if (!free) return
  if (v < S.rest) {
    d.even = true
    d.vx = d.vz = 0
  } else if (d.pushes > S.often) d.even = d.steps = true
}
