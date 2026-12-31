// Firelight on the duel ring's bronze fire bowls: which parts of a bowl its own fire can reach, how the rolled rim curves,
// and how each fire breathes. Pure: no Three.js, no page. `bronze.ts` says the same to the graphics card, number for number.
//
// The bowls are `astra-combat-realism`'s (`Court` in stage.ts): a lathe of twelve points, turned ten times round, each bowl
// an instance standing upright on the ground. In the bowl's own space (metres, y up from the foot):
//
//   foot     r 0.53 .. 0.25   y -0.16 .. 0.29     in the bowl's shadow: never lit by its fire
//   stem     r 0.25 .. 0.17   y  0.29 .. 0.97     in the bowl's shadow
//   collar   r 0.17 .. 0.29   y  0.97 .. 1.12     in the bowl's shadow
//   cup      r 0.27 .. 0.55   y  1.12 .. 1.36     the outside of the bowl, facing down and away: unlit
//   lip      r 0.55 .. 0.58   y  1.36 .. 1.46     the outer face of the rolled rim: unlit
//   crown    r 0.58 .. 0.48   y  1.46             the top of the rim: the glint runs along it
//   wall     r 0.48 .. 0.35   y  1.46 .. 1.28     inside: the fire's warm reflection
//   floor    r 0.35 .. 0     y  1.28 .. 1.24     inside, under the fire

/** Everything the look is made of. */
export const BRONZE = {
  /** the fire as a light: its centre in the bowl's space (the sprites stand at 1.56) and how large a ball it is (m) */
  fire: { y: 1.58, radius: 0.3 },
  /** below this height (m) a point is under the bowl, in its shadow, whatever way it faces: soft over the second number */
  under: [1.185, 1.225],
  /** the inside of the bowl, from the floor's middle out to the inner edge of the rim (r, y) */
  inside: [
    [0, 1.24],
    [0.35, 1.28],
    [0.48, 1.46],
  ],
  /** how far (m) past the inner wall a point is still inside: the facets of a turned shape fall short of its outline */
  wall: [0.025, 0.06],
  /** the rim's crown: from this height (m) up the top is lit, out to the outer edge (r, soft over the second number) */
  crown: { y: [1.44, 1.455], r: [0.585, 0.6] },
  /** how much a facet must face up to be lit (dot of its normal and the bowl's axis, soft between the two) */
  facing: [-0.05, 0.25],
  /** the rolled rim: the band (m) the glint lies in, inner edge to the lip */
  rim: { inner: 0.48, outer: 0.58, top: 1.46, lip: 1.38 },
  /** the rim's surface direction, as an angle (radians) up from the outward line: inner edge, crown's outer edge, lip */
  roll: [2.62, 0.35, -0.6],
  /** the fire's light (linear, before the flicker) and how strong (at 1 m) */
  color: [1.0, 0.44, 0.13],
  power: 2.6,
  /** how much rougher the reflection is for so large a fire (adds to the bronze's own roughness: a ball, not a point) */
  spread: 0.5,
  /** the glint: how narrow (higher: narrower), how bright, and how far over a bit of rim's horizon (dot) the fire must be */
  glint: { sharp: 40, power: 4.8, horizon: 0.12 },
  /** embers' warmth on the floor under the fire (emitted, not reflected): out to these radii (m), how bright */
  embers: { r: [0.1, 0.34], power: 0.1 },
  /** how far each fire's brightness wanders: amplitude, and the three waves (rate per second, step from one bowl to the next) */
  flicker: {
    amount: 0.3,
    waves: [
      [11, 2.9, 0.55],
      [17.3, 4.1, 0.3],
      [5.3, 1.7, 0.15],
    ],
  },
} as const

const ramp = (a: number, b: number, v: number): number => {
  const u = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return u * u * (3 - 2 * u)
}

/** The inside wall's radius at height y (m): the floor's middle, the floor's edge, the rim's inner edge, straight between. */
export function insideRadius(y: number): number {
  const p = BRONZE.inside
  if (y <= p[1][1]) return p[1][0] * Math.max(0, Math.min(1, (y - p[0][1]) / (p[1][1] - p[0][1])))
  return p[1][0] + (p[2][0] - p[1][0]) * Math.min(1, (y - p[1][1]) / (p[2][1] - p[1][1]))
}

/** How much of its fire's light the bowl's point at height y, radius r takes (0..1), its facet facing `up` (dot of the facet's
 *  normal and the bowl's axis). 0 under the bowl and on its outside; 1 inside and on the rim's crown. Only where it is lit,
 *  not how bright: the angle to the fire does that. */
export function lit(y: number, r: number, up: number): number {
  const under = ramp(BRONZE.under[0], BRONZE.under[1], y)
  const edge = insideRadius(y)
  const inside = 1 - ramp(edge + BRONZE.wall[0], edge + BRONZE.wall[1], r)
  const crown = ramp(BRONZE.crown.y[0], BRONZE.crown.y[1], y) * (1 - ramp(BRONZE.crown.r[0], BRONZE.crown.r[1], r))
  return under * Math.max(inside, crown) * ramp(BRONZE.facing[0], BRONZE.facing[1], up)
}

/** Where on the rolled rim the point is: 0 at the inner edge, 1 at the crown's outer edge, 2 down at the lip; NaN off the rim. */
export function rimPlace(y: number, r: number): number {
  const m = BRONZE.rim
  if (y >= m.top - 0.012) return Math.max(0, Math.min(1, (r - m.inner) / (m.outer - m.inner)))
  if (r >= m.outer - 0.05 && y >= m.lip - 0.03) return 1 + Math.max(0, Math.min(1, (m.top - y) / (m.top - m.lip)))
  return Number.NaN
}

/** The rolled rim's surface direction at a place on it, as an angle (radians) up from the outward line. */
export function rimAngle(place: number): number {
  const a = BRONZE.roll
  return place <= 1 ? a[0] + (a[1] - a[0]) * place : a[1] + (a[2] - a[1]) * Math.min(1, place - 1)
}

/** How bright bowl `i`'s fire is at `t` seconds (about 1), with `amount` of wander (0: steady). */
export function flicker(t: number, i: number, amount: number): number {
  const w = BRONZE.flicker.waves
  return (
    1 +
    amount *
      (w[0][2] * Math.sin(w[0][0] * t + w[0][1] * i) +
        w[1][2] * Math.sin(w[1][0] * t + w[1][1] * i + 1.3) +
        w[2][2] * Math.sin(w[2][0] * t + w[2][1] * i))
  )
}

/** How bright the rim's glint is (0..1) at a place on the roll, for the directions (unit, any space) of its surface `n`, to
 *  the fire `l` and to the eye `v`. The shader says the same. */
export function glint(nx: number, ny: number, nz: number, lx: number, ly: number, lz: number, vx: number, vy: number, vz: number): number {
  let hx = lx + vx
  let hy = ly + vy
  let hz = lz + vz
  const hl = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1
  hx /= hl
  hy /= hl
  hz /= hl
  const nl = nx * lx + ny * ly + nz * lz
  const nv = nx * vx + ny * vy + nz * vz
  return Math.exp((nx * hx + ny * hy + nz * hz - 1) * BRONZE.glint.sharp) * ramp(0, BRONZE.glint.horizon, nl) * Math.max(0, Math.min(1, nv * 8))
}

/** How much of the look there is to see: the setting's quality and the wish for less motion. */
export function look(quality: string, reduceMotion: boolean): { detail: number; amount: number } {
  return { detail: quality === 'low' ? 0 : 1, amount: reduceMotion ? 0 : BRONZE.flicker.amount }
}
