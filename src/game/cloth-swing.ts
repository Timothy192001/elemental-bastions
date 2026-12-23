// How the loose cloth of a dropped-in character (the skirt of a robe, the ends of a sash) swings: pure, no DOM and no
// three.js. The cloth itself is skinned to the legs, so by itself it moves like a pair of trousers. This is what it does
// on top of that: it stays behind when the body sets off, swings on when it stops, streams back in a run, turns late
// when the body turns, and opens when the body drops. cloth-bones.ts turns the bones by it.

export const CLOTH = {
  /** how quickly it swings (rad/s) and how soon it is still (share of critical damping), skirt and sash ends */
  skirt: { speed: 8.5, damp: 0.38, most: 0.3 },
  sash: { speed: 6.6, damp: 0.26, most: 0.55 },
  /** radians of swing per m/s2 of the hips' push, and the hardest push it feels (m/s2) */
  push: 0.011,
  pushMost: 34,
  /** radians it streams with the air, per m/s of it, and at most */
  air: 0.034,
  airMost: 0.17,
  /** radians it is late per rad/s of the body's turn */
  turn: 0.05,
  turnMost: 0.32,
  /** radians it opens to the sides per m/s downwards (rising: it hugs the legs), at most */
  flare: 0.055,
  flareMost: 0.2,
  /** a body going over in a flip leaves its cloth behind: radians per rad/s of the turn, at most, and how it catches up */
  whip: 0.022,
  whipMost: 0.27,
  whipSpeed: 15,
  whipDamp: 0.34,
  /** a slow flutter in any wind (radians per m/s of air; waves a second) */
  flutter: 0.006,
  waves: [0.55, 1.35],
  /** ripples running round the hem in a wind: radians per m/s of air, at most, how many a second, how far apart front,
   *  back and sides are in them (radians) */
  ripple: 0.0085,
  rippleMost: 0.075,
  rippleRate: 1.15,
  apart: 1.9,
  /** the hips' speed is taken over this long (s), so that a frame's jitter is no push */
  ease: 0.045,
  /** a body that jumps further than this between two frames (m) was put there */
  leap: 1.5,
} as const

interface Spring {
  x: number
  v: number
}
const spring = (): Spring => ({ x: 0, v: 0 })

function step(s: Spring, to: number, speed: number, damp: number, most: number, h: number): void {
  s.v += ((to - s.x) * speed * speed - 2 * damp * speed * s.v) * h
  s.x += s.v * h
  if (Math.abs(s.x) > most) {
    // the cloth is only so long: at its end it stops
    s.x = Math.sign(s.x) * most
    if (s.v * s.x > 0) s.v = 0
  }
}

const clamp = (v: number, most: number): number => Math.max(-most, Math.min(most, v))

/** One body's loose cloth. All angles in radians; `x` is how far it swings toward world +x, `z` toward world +z. */
export class ClothSwing {
  readonly skirt = { x: spring(), z: spring() }
  readonly sash = { x: spring(), z: spring() }
  /** how late it is in a turn (about the upright), and how far it stands open to the sides */
  readonly late = spring()
  readonly open = spring()
  /** how far a flip has left it behind (about the flip's own axis; below 0 = behind) */
  readonly whip = spring()
  private began = false
  private readonly at = { x: 0, y: 0, z: 0, yaw: 0 }
  private readonly vel = { x: 0, y: 0, z: 0 }
  /** its own time (s) */
  t = 0

  constructor(phase = 0) {
    this.t = phase
  }

  reset(): void {
    this.began = false
    for (const s of [this.skirt.x, this.skirt.z, this.sash.x, this.sash.z, this.late, this.open, this.whip]) s.x = s.v = 0
    this.vel.x = this.vel.y = this.vel.z = 0
  }

  /** `x, y, z`: the hips in the world (m); `yaw`: the way they face; `airX, airZ`: the air past the body (m/s);
   *  `flip`: how fast it goes over (rad/s). */
  update(dt: number, x: number, y: number, z: number, yaw: number, airX: number, airZ: number, flip = 0): void {
    const C = CLOTH
    if (dt <= 0) return
    const { at, vel } = this
    if (!this.began || Math.hypot(x - at.x, y - at.y, z - at.z) > C.leap) {
      this.reset()
      this.began = true
      at.x = x
      at.y = y
      at.z = z
      at.yaw = yaw
      return
    }
    const k = 1 - Math.exp(-dt / C.ease)
    const ax = ((x - at.x) / dt - vel.x) * k
    const ay = ((y - at.y) / dt - vel.y) * k
    const az = ((z - at.z) / dt - vel.z) * k
    vel.x += ax
    vel.y += ay
    vel.z += az
    const turn = Math.atan2(Math.sin(yaw - at.yaw), Math.cos(yaw - at.yaw)) / dt
    at.x = x
    at.y = y
    at.z = z
    at.yaw = yaw
    this.t += Math.min(dt, 0.1)

    // the push of the hips leaves the cloth behind
    const px = -clamp(ax / dt, C.pushMost) * C.push
    const pz = -clamp(az / dt, C.pushMost) * C.push
    const air = Math.hypot(airX, airZ)
    const s = air > 1e-3 ? (Math.min(C.airMost, air * C.air) / air) : 0
    const wave = air * C.flutter * (Math.sin(this.t * C.waves[0] * Math.PI * 2) * 0.6 + Math.sin(this.t * C.waves[1] * Math.PI * 2 + 1.3) * 0.4)
    const tx = px + airX * s + (air > 1e-3 ? (airX / air) * wave : 0)
    const tz = pz + airZ * s + (air > 1e-3 ? (airZ / air) * wave : 0)
    const late = -clamp(turn * C.turn, C.turnMost)
    const open = clamp(-vel.y * C.flare, C.flareMost)
    const n = Math.min(6, Math.max(1, Math.ceil(dt * 120)))
    const h = Math.min(dt, 0.1) / n
    for (let i = 0; i < n; i++) {
      step(this.skirt.x, tx, C.skirt.speed, C.skirt.damp, C.skirt.most, h)
      step(this.skirt.z, tz, C.skirt.speed, C.skirt.damp, C.skirt.most, h)
      step(this.sash.x, tx * 1.7, C.sash.speed, C.sash.damp, C.sash.most, h)
      step(this.sash.z, tz * 1.7, C.sash.speed, C.sash.damp, C.sash.most, h)
      step(this.late, late, C.skirt.speed, 0.5, C.turnMost, h)
      step(this.whip, -clamp(flip * C.whip, C.whipMost), C.whipSpeed, C.whipDamp, C.whipMost, h)
      step(this.open, open, C.skirt.speed * 1.2, 0.6, C.flareMost, h)
    }
  }
}

/** The ripple at one place of the hem (`place`: radians round it) at time `t` in `air` m/s of wind: radians, along the wind. */
export function hemRipple(t: number, place: number, air: number): number {
  const C = CLOTH
  const w = t * C.rippleRate * Math.PI * 2
  return Math.min(C.rippleMost, air * C.ripple) * (0.7 * Math.sin(w - place) + 0.3 * Math.sin(w * 1.73 - place * 2.1 + 0.8))
}

/** The share of a vertex that swings, by how far under the hips it hangs (m; `long`: the cloth's own length there). */
export function swingShare(below: number, long: number, most: number): number {
  const u = Math.max(0, Math.min(1, below / Math.max(0.05, long)))
  return most * u * u * (3 - 2 * u) * (0.45 + 0.55 * u)
}

/**
 * Give `share` of a vertex to the swinging bones (`twin`: a bone's swinging one, or -1): at most four bones, all weights
 * adding up to one, and the same place as before while nothing swings. `j`, `w`: its four bones and weights, changed.
 */
export function splitWeights(j: number[], w: number[], share: number, twin: (joint: number) => number): boolean {
  const has = [0, 1, 2, 3].filter((k) => w[k] > 0.004).sort((a, b) => w[b] - w[a])
  const sum = has.reduce((n, k) => n + w[k], 0)
  if (share < 0.004 || sum <= 0) return false
  const out: [number, number][] = has.map((k) => [j[k], w[k] / sum])
  // the heaviest ones first, as many as there is room for: they give what all of them owe
  const give = out.filter(([b]) => twin(b) >= 0).slice(0, Math.max(1, Math.min(2, 4 - Math.min(3, out.length))))
  if (!give.length) return false
  if (out.length > 3) {
    // (no room at all: the lightest goes to the heaviest)
    out[0][1] += out[3][1]
    out.length = 3
  }
  const loose = out.reduce((n, [b, v]) => n + (twin(b) >= 0 ? v : 0), 0) * share
  const from = give.reduce((n, g) => n + g[1], 0)
  const k = Math.min(0.95, loose / from)
  for (const g of give) {
    out.push([twin(g[0]), g[1] * k])
    g[1] *= 1 - k
  }
  const all = out.reduce((n, o) => n + o[1], 0)
  for (let i = 0; i < 4; i++) {
    j[i] = out[i]?.[0] ?? 0
    w[i] = (out[i]?.[1] ?? 0) / all
  }
  return true
}
