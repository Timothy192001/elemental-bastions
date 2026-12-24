// Raised squares: paving laid in rings round a medallion, a walled edge, and steps down to every road that arrives.
import { disc } from './paving.ts'
import { plazaOutline, plazaReach, STEP } from './plan.ts'
import type { Shape, V3 } from './shape.ts'
import type { CityRoadPlan, PlazaFlight, PlazaSpec } from './types.ts'
import { CHEEK, plazaRails, ROAD_Y } from './walk.ts'

/** Where posts with a light stand: beside the top of every flight. */
export function newelSpots(plan: CityRoadPlan): { x: number; y: number; z: number }[] {
  return plan.flights.flatMap((f) => [-1, 1].map((side) => {
    const u = f.at + side * (f.half + CHEEK / 2)
    const t = f.top
    return f.axis === 'x' ? { x: t, y: f.lift, z: u } : { x: u, y: f.lift, z: t }
  }))
}

export function drawSquares(s: Shape, plan: CityRoadPlan): void {
  for (const p of plan.plazas) {
    drawSquare(s, p)
    for (const r of plazaRails(p, plan.flights)) {
      const w = 0.3
      const at = (x: number, z: number, d: number, y: number): V3 => [x - r.nx * d, y, z - r.nz * d]
      // Low wall with a coping, seen from both sides; its ends run into the posts.
      const span = (d0: number, d1: number, y0: number, y1: number, surf: 'wall' | 'trim', tint: number): void => {
        const [a, b] = [[r.ax, r.az], [r.bx, r.bz]] as const
        s.quad(at(b[0], b[1], d0, y0), at(a[0], a[1], d0, y0), at(a[0], a[1], d0, y1), at(b[0], b[1], d0, y1), surf, tint, a[0] + a[1])
        s.quad(at(a[0], a[1], d1, y0), at(b[0], b[1], d1, y0), at(b[0], b[1], d1, y1), at(a[0], a[1], d1, y1), surf, tint, b[0] + b[1])
        s.quad(at(b[0], b[1], d0, y1), at(a[0], a[1], d0, y1), at(a[0], a[1], d1, y1), at(b[0], b[1], d1, y1), surf, tint * 1.04, a[0] + a[1])
        s.quad(at(a[0], a[1], d0, y0), at(a[0], a[1], d1, y0), at(a[0], a[1], d1, y1), at(a[0], a[1], d0, y1), surf, tint)
        s.quad(at(b[0], b[1], d1, y0), at(b[0], b[1], d0, y0), at(b[0], b[1], d0, y1), at(b[0], b[1], d1, y1), surf, tint)
      }
      span(0.03, w - 0.03, p.lift, p.lift + 0.44, 'wall', 1)
      span(-0.05, w + 0.05, p.lift + 0.44, p.lift + 0.57, 'trim', 1)
    }
  }
  for (const f of plan.flights) drawFlight(s, f, plan.plazas.find((p) => p.id === f.plaza)!)
}

function drawSquare(s: Shape, p: PlazaSpec): void {
  const ring = plazaOutline(p)
  const y = p.lift
  const heart = p.radius * 0.36
  // Bands from the edge in, each as metres from the middle to a flat side.
  const edge = p.radius
  const bands: [number, number, 'trim' | 'slab' | 'cobble', number][] = [
    [edge, edge - 0.55, 'trim', 1], [edge - 0.55, (edge + heart) / 2 + 0.2, 'slab', 1], [(edge + heart) / 2 + 0.2, (edge + heart) / 2 - 0.2, 'trim', 0.8],
    [(edge + heart) / 2 - 0.2, heart + 0.4, 'cobble', 1.02], [heart + 0.4, heart, 'trim', 0.88],
  ]
  for (let i = 0; i < 8; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % 8]
    const at = (q: { x: number; z: number }, r: number, h = y): V3 => [p.x + ((q.x - p.x) * r) / p.radius, h, p.z + ((q.z - p.z) * r) / p.radius]
    const side = p.radius * Math.tan(Math.PI / 8)
    for (const [r0, r1, surf, tint] of bands) {
      // The outline runs so that inward is to the left; texture lies square to each side.
      const h0 = (side * r0) / p.radius
      const h1 = (side * r1) / p.radius
      const k = s.vertex(at(a, r0), [0, 1, 0], -h0, r0, surf, tint)
      s.vertex(at(a, r1), [0, 1, 0], -h1, r1, surf, tint)
      s.vertex(at(b, r1), [0, 1, 0], h1, r1, surf, tint)
      s.vertex(at(b, r0), [0, 1, 0], h0, r0, surf, tint)
      s.idx.push(k, k + 1, k + 2, k, k + 2, k + 3)
    }
    // The edge: a rounded nosing over a wall over a wider foot.
    const wall = (r0: number, y0: number, r1: number, y1: number, surf: 'wall' | 'trim', tint: number): void =>
      s.quad(at(b, r0, y0), at(a, r0, y0), at(a, r1, y1), at(b, r1, y1), surf, tint, i * 1.3, y0)
    wall(edge + 0.05, y - 0.03, edge, y, 'trim', 1.05)
    wall(edge + 0.05, y - 0.13, edge + 0.05, y - 0.03, 'trim', 1)
    wall(edge - 0.02, y - 0.13, edge + 0.05, y - 0.13, 'trim', 0.6)
    wall(edge - 0.02, 0, edge - 0.02, y - 0.13, 'wall', 0.95)
    wall(edge + 0.12, 0.1, edge - 0.02, 0.1, 'trim', 0.9)
    wall(edge + 0.12, -0.2, edge + 0.12, 0.1, 'trim', 0.85)
  }
  // Under the medallion's round edge the eight-sided middle still shows.
  s.ground(ring.map((q) => ({ x: p.x + ((q.x - p.x) * heart) / p.radius, z: p.z + ((q.z - p.z) * heart) / p.radius })), [], y, 'slab', 0.9)
  disc(s, p.x, p.z, heart * 0.98, 28, y + 0.02, y - 0.01)
}

function drawFlight(s: Shape, f: PlazaFlight, p: PlazaSpec): void {
  // `t` runs away from the square and `u` across; turned into place without mirroring.
  const [mid, side] = f.axis === 'x' ? [p.x, p.z] : [p.z, p.x]
  const at = (u: number, y: number, t: number): V3 => (f.axis === 'x' ? [t, y, u] : [u, y, t])
  const flip = (f.axis === 'x') === (f.dir > 0)
  const face = (a: V3, b: V3, c: V3, d: V3, surf: 'trim' | 'slab' | 'wall', tint: number, u0 = 0, v0 = 0): void =>
    flip ? s.quad(b, a, d, c, surf, tint, u0, v0) : s.quad(a, b, c, d, surf, tint, u0, v0)
  const lo = f.at - f.half
  const hi = f.at + f.half

  // The landing between the square's edge and the first step.
  const bend = p.radius * Math.tan(Math.PI / 8)
  const us = [lo, ...[-bend, bend].map((c) => side + c).filter((u) => u > lo && u < hi), hi]
  for (let i = 0; i + 1 < us.length; i++) {
    const near = (u: number): number => mid + f.dir * plazaReach(p.radius, u - side)
    const [a, b] = [us[i], us[i + 1]]
    face(at(a, f.lift, f.top), at(b, f.lift, f.top), at(b, f.lift, near(b)), at(a, f.lift, near(a)), 'slab', 1, a)
  }
  const h = (k: number): number => ROAD_Y + (f.lift - ROAD_Y) * (1 - k / f.steps)
  const at0 = (k: number): number => f.top + f.dir * k * STEP.run
  for (let k = 0; k < f.steps; k++) {
    // From tread k (0 is the landing) down to the next one.
    const lip = 0.035
    const t = at0(k) + f.dir * lip
    const under = k === f.steps - 1 ? 0 : h(k + 1)
    face(at(lo, h(k) - 0.05, t), at(hi, h(k) - 0.05, t), at(hi, h(k), t), at(lo, h(k), t), 'trim', 1.08, k)
    face(at(lo, h(k), t), at(hi, h(k), t), at(hi, h(k), at0(k)), at(lo, h(k), at0(k)), 'trim', 1.12, k)
    face(at(lo, under, at0(k)), at(hi, under, at0(k)), at(hi, h(k) - 0.05, at0(k)), at(lo, h(k) - 0.05, at0(k)), 'trim', 0.72, k * 0.7)
    if (k + 1 < f.steps) face(at(lo, h(k + 1), at0(k + 1)), at(hi, h(k + 1), at0(k + 1)), at(hi, h(k + 1), at0(k)), at(lo, h(k + 1), at0(k)), 'slab', 0.98, k * 0.9, k * 0.6)
  }

  // Cheek walls slope down beside the steps, from inside the square's edge to just past the last step.
  for (const way of [-1, 1]) {
    const u0 = way > 0 ? hi : lo - CHEEK
    const u1 = u0 + CHEEK
    const t0 = f.top - f.dir * 0.3
    const t1 = f.foot + f.dir * 0.3
    const back = mid + f.dir * Math.max(0, plazaReach(p.radius, (u0 + u1) / 2 - side) - 0.35)
    const y0 = f.lift + 0.2
    const y1 = ROAD_Y + 0.26
    const low = -0.2
    face(at(u0, y0, t0), at(u1, y0, t0), at(u1, y0, back), at(u0, y0, back), 'trim', 1.03)
    face(at(u0, y1, t1), at(u1, y1, t1), at(u1, y0, t0), at(u0, y0, t0), 'trim', 1.05)
    face(at(u0, low, t1), at(u1, low, t1), at(u1, y1, t1), at(u0, y1, t1), 'trim', 0.9)
    for (const [u, turn] of [[u1, false], [u0, true]] as const) {
      const quad = (a: V3, b: V3, c: V3, d: V3): void => (turn ? face(b, a, d, c, 'wall', 0.96) : face(a, b, c, d, 'wall', 0.96))
      quad(at(u, low, t1), at(u, low, t0), at(u, y0, t0), at(u, y1, t1))
      quad(at(u, low, t0), at(u, low, back), at(u, y0, back), at(u, y0, t0))
    }
  }
}
