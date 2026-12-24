// Everything in the yard that stays where it is: the floor, the lanes and their line, the log backstop, the fence, the
// feet the targets stand on, the racks, the tally board. Two shapes for the whole yard: what lies flat and what stands.
import type * as THREE from 'three'
import { makeRng } from '../../core/index.ts'
import { PLAN, type Prop, type YardPlan } from './plan.ts'
import { Shapes, type Look, type V3 } from './shapes.ts'
import { PALETTES } from './surfaces.ts'

export const FLOOR = 0.05
/** The tally: three rods of nine beads, hundreds on top. Where a bead sits when counted and when not. */
export const TALLY = { rods: 3, beads: 9, y: [1.72, 1.42, 1.12], pitch: 0.076, left: -0.76, right: 0.76 } as const

export function sceneryShapes(plan: YardPlan, detail = 1): { flat: THREE.BufferGeometry; upright: THREE.BufferGeometry } {
  const { faction, width: W, depth: D } = plan
  const pal = PALETTES[faction]
  const rnd = makeRng(plan.seed * 13 + 77)
  const wood: Look = { layer: 'wood', tint: pal.wood }
  const iron: Look = { layer: 'iron', tint: pal.iron }
  const trim: Look = { layer: 'iron', tint: pal.trim }
  const rope: Look = { layer: 'rope' }
  const cloth: Look = { layer: 'cloth', tint: pal.cloth }
  const stone: Look = { layer: 'stone', tint: pal.stone }

  // ---- what lies flat ----
  const f = new Shapes(detail)
  const laneX = [plan.backstop.x0, plan.backstop.x1]
  const wear = (x: number, z: number): number => {
    // paler where feet have been: round the targets, along the shooting line
    let k = 0
    for (const t of plan.targets) {
      const d = t.lane < 0 ? Math.hypot(x - t.x, z - t.z - 0.6) : Math.hypot(x - t.x, (z - (plan.lanes[t.lane].lineZ + 0.4)) * 1.5)
      k = Math.max(k, Math.exp(-((d / 1.15) ** 2)))
    }
    return k
  }
  const nx = Math.ceil(W / 0.55)
  const nz = Math.ceil(D / 0.55)
  f.sheet(nx, nz, (u, v) => {
    const x = (u - 0.5) * (W - 0.5)
    const z = (0.5 - v) * (D - 0.5)
    const lump = 0.012 * Math.sin(x * 1.7 + plan.seed) * Math.sin(z * 1.3) - 0.022 * wear(x, z)
    return [x, FLOOR + lump, z]
  }, W, D, (u) => {
    const x = (u - 0.5) * (W - 0.5)
    return { layer: 'sand', tint: pal.sand, k: x > laneX[0] && x < laneX[1] ? 0.88 : 1 }
  }, (u, v) => 0.86 + 0.24 * wear((u - 0.5) * (W - 0.5), (0.5 - v) * (D - 0.5)))
  // the shooting line: a planed timber let into the ground
  const lineZ = plan.lanes[0].lineZ
  f.at((laneX[0] + laneX[1]) / 2, FLOOR - 0.012, lineZ, [0, 0, 0], () => f.block(laneX[1] - laneX[0] - 0.1, 0.07, 0.12, { ...wood, k: 1.15 }, 0.012))
  for (const l of plan.lanes) {
    for (const x of [-0.2, 0.2]) f.at(l.x + x, FLOOR + 0.026, lineZ, [0, 0, 0], () => f.block(0.05, 0.006, 0.12, { layer: 'cloth', tint: pal.paint[0] }, 0.002))
  }
  // pegs with a painted head every few metres down the lanes
  for (let i = 0; i <= plan.lanes.length; i++) {
    const x = plan.side * (Math.abs(plan.lanes[0].x) + PLAN.laneWidth / 2 - i * PLAN.laneWidth)
    if (i > 0 && i < plan.lanes.length) f.at(x, FLOOR + 0.025, (lineZ + plan.backstop.z) / 2, [0, 0, 0], () => f.block(0.1, 0.1, lineZ - plan.backstop.z - 1, { ...wood, k: 0.9 }, 0.014))
  }

  // ---- what stands ----
  const s = new Shapes(detail)
  // a kerb of cut stones, each a little its own size, left open at the gate
  const kerb = (x0: number, z0: number, x1: number, z1: number): void => {
    const len = Math.hypot(x1 - x0, z1 - z0)
    if (len < 0.3) return
    const a = Math.atan2(x1 - x0, z1 - z0)
    const n = Math.max(1, Math.round(len / 0.72))
    let t = 0
    const cuts = Array.from({ length: n }, () => 0.8 + rnd() * 0.4)
    const sum = cuts.reduce((p, q) => p + q, 0)
    for (const c of cuts) {
      const l = (c / sum) * len
      const m = (t + l / 2) / len
      s.at(x0 + (x1 - x0) * m, 0.055 + rnd() * 0.012, z0 + (z1 - z0) * m, [(rnd() - 0.5) * 0.02, a + (rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.03], () => {
        s.block(0.3 + rnd() * 0.03, 0.17, l - 0.012, { ...stone, k: 0.88 + rnd() * 0.24 }, 0.022)
      })
      t += l
    }
  }
  const hx = W / 2 - 0.15
  const hz = D / 2 - 0.15
  kerb(-hx, -hz, -hx, hz)
  kerb(hx, -hz, hx, hz)
  kerb(-hx + 0.15, -hz, hx - 0.15, -hz)
  kerb(-hx + 0.15, hz, plan.gate.x0, hz)
  kerb(plan.gate.x1, hz, hx - 0.15, hz)

  // the fence: turned posts and two sagging ropes
  const post = (x: number, z: number, h: number, r: number): void => {
    s.at(x, 0, z, [(rnd() - 0.5) * 0.03, rnd() * 6, (rnd() - 0.5) * 0.03], () => {
      s.lathe([[r * 1.04, 0], [r, h * 0.3], [r * 0.94, h - 0.03], [r * 0.7, h], [0.001, h + 0.012]], 9, { ...wood, k: 0.85 + rnd() * 0.3 }, { rings: 8 })
      s.lathe([[r * 0.99, h - 0.13], [r * 1.12, h - 0.12], [r * 1.12, h - 0.09], [r * 0.98, h - 0.08]], 10, trim, { rings: 4 })
    })
  }
  const fence = (x0: number, z0: number, x1: number, z1: number, first: boolean): void => {
    const len = Math.hypot(x1 - x0, z1 - z0)
    if (len < 0.5) return
    const n = Math.max(1, Math.round(len / 2.2))
    for (let i = first ? 0 : 1; i <= n; i++) post(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n, 1, 0.052)
    for (let i = 0; i < n; i++) {
      for (const [y, sag] of [[0.8, 0.075], [0.45, 0.06]] as const) {
        const at = (t: number): V3 => {
          const k = (i + t) / n
          return [x0 + (x1 - x0) * k, y - sag * 4 * t * (1 - t), z0 + (z1 - z0) * k]
        }
        s.bar([at(0), at(0.25), at(0.5), at(0.75), at(1)], 0.016, 5, rope, { steps: 7, caps: false })
        // the turn it takes round the post
        const [px, , pz] = at(0)
        s.at(px, y, pz, [0, 0, 0], () => s.lathe([[0.05, -0.024], [0.068, 0], [0.05, 0.024]], 8, rope, { rings: 3 }))
      }
    }
  }
  const e = PLAN.edge
  const ex = W / 2 - e
  const ez = D / 2 - e
  fence(-ex, -ez, -ex, ez, true)
  fence(ex, -ez, ex, ez, true)
  fence(-ex, -ez, ex, -ez, false)
  fence(-ex, ez, plan.gate.x0, ez, false)
  fence(ex, ez, plan.gate.x1, ez, false)

  // the gate posts, taller, with a crossbeam and the faction's cloth
  for (const x of [plan.gate.x0, plan.gate.x1]) {
    s.at(x, 0, ez, [0, 0, 0], () => {
      s.at(0, 1.35, 0, [0, 0, 0], () => s.block(0.17, 2.7, 0.17, wood, 0.02))
      s.at(0, 0.13, 0, [0, 0, 0], () => s.block(0.34, 0.26, 0.34, stone, 0.03))
      for (const y of [0.5, 2.2]) s.at(0, y, 0, [0, 0, 0], () => s.block(0.186, 0.05, 0.186, iron, 0.006))
    })
  }
  const gx = (plan.gate.x0 + plan.gate.x1) / 2
  s.at(gx, 2.76, ez, [0, 0, 0], () => s.block(PLAN.gate + 0.7, 0.16, 0.2, wood, 0.02))
  s.at(gx, 2.5, ez, [0, 0, 0], () => s.block(PLAN.gate + 0.1, 0.09, 0.09, { ...wood, k: 0.85 }, 0.012))
  hang(s, gx, 2.68, ez, 1.5, 0.44, cloth, pal.paint[0])

  // ---- the backstop: logs side by side, straw mats before them ----
  const b = plan.backstop
  for (let x = b.x0 + 0.1; x < b.x1; ) {
    const r = 0.1 + rnd() * 0.03
    const h = b.height + (rnd() - 0.5) * 0.16
    s.at(x, 0, b.z + (rnd() - 0.5) * 0.03, [0, rnd() * 6, (rnd() - 0.5) * 0.012], () => {
      s.lathe([[r * 1.03, 0], [r, h * 0.5], [r * 0.96, h - 0.2], [r * 0.5, h - 0.07], [0.012, h]], 9, { ...wood, k: 0.68 + rnd() * 0.32 }, { rings: 9 })
    })
    x += r * 1.9
  }
  for (const y of [0.8, 2.05]) s.at((b.x0 + b.x1) / 2, y, b.z - 0.15, [0, 0, 0], () => s.block(b.x1 - b.x0 + 0.1, 0.12, 0.09, wood, 0.015))
  for (const l of plan.lanes) {
    s.at(l.x, 1.32, b.z + 0.14, [0, 0, 0], () => {
      s.sheet(8, 10, (u, v) => [(u - 0.5) * 1.8, (v - 0.5) * 1.75, 0.055 + 0.022 * Math.sin(u * 25) + 0.02 * Math.sin(v * 7 + l.x)], 1.8, 1.75, { layer: 'straw', tint: 0xdcc79c }, (_u, v) => 0.8 + 0.2 * v)
      for (const y of [-0.6, 0, 0.6]) s.bar([[-0.92, y, 0.075], [0, y - 0.012, 0.09], [0.92, y, 0.075]], 0.012, 5, rope, { steps: 8 })
      s.at(0, 0.9, 0.05, [0, 0, 0], () => s.block(1.92, 0.05, 0.05, wood, 0.008))
    })
  }

  // ---- the feet the targets stand on ----
  for (const t of plan.targets) {
    s.at(t.x, FLOOR, t.z, [0, t.yaw, 0], () => {
      if (t.kind === 'dummy' || t.kind === 'armoured') {
        for (const r of [Math.PI / 4, -Math.PI / 4]) s.at(0, 0.045 + (r > 0 ? 0 : 0.004), 0, [0, r, 0], () => s.block(1.02, 0.09, 0.11, wood, 0.014))
        s.lathe([[0.125, 0.06], [0.125, 0.115], [0.1, 0.135], [0.07, 0.135]], 14, iron, { rings: 6 })
        for (let i = 0; i < 4; i++) sandbag(s, i * (Math.PI / 2) + Math.PI / 4, 0.4, 0.1, rnd)
      } else if (t.kind === 'quintain') {
        s.lathe([[0.3, 0], [0.3, 0.1], [0.25, 0.14], [0.12, 0.15]], 16, stone, { rings: 8 })
        s.lathe([[0.085, 0.1], [0.078, 1.25]], 12, wood)
        for (let i = 0; i < 4; i++) {
          s.at(0, 0, 0, [0, (i * Math.PI) / 2 + 0.4, 0], () => s.bar([[0, 0.62, 0.07], [0, 0.1, 0.3]], 0.03, 7, wood))
        }
        s.lathe([[0.08, 1.12], [0.096, 1.14], [0.096, 1.22], [0.08, 1.235]], 14, iron, { rings: 5 })
      } else if (t.kind === 'core') {
        s.lathe([[0.66, 0], [0.66, 0.07], [0.63, 0.095], [0.45, 0.096]], 8, stone, { rings: 6 })
        s.lathe([[0.54, 0.08], [0.54, 0.17], [0.5, 0.2], [0.001, 0.2]], 8, { ...stone, k: 1.08 }, { rings: 10 })
        for (let i = 0; i < 8; i++) {
          const a = ((i + 0.5) / 8) * Math.PI * 2
          s.at(Math.sin(a) * 0.592, 0.095, Math.cos(a) * 0.592, [0, a, 0], () => s.block(0.11, 0.016, 0.05, trim, 0.004))
        }
      } else if (t.kind === 'runner') {
        for (const x of [-1, 1]) {
          s.at(x * 1.02, 0, 0, [0, 0, 0], () => {
            s.at(0, 1.12, 0, [0, 0, 0], () => s.block(0.11, 2.24, 0.11, wood, 0.014))
            s.at(0, 0.05, 0, [0, 0, 0], () => s.block(0.13, 0.1, 0.76, wood, 0.014))
            for (const z of [-1, 1]) s.bar([[0, 0.62, z * 0.05], [0, 0.09, z * 0.32]], 0.03, 7, wood)
          })
        }
        s.at(0, 2.0, 0, [0, 0, 0], () => s.block(2.1, 0.07, 0.028, iron, 0.006))
        s.at(0, 2.24, 0, [0, 0, 0], () => s.block(2.36, 0.1, 0.13, wood, 0.014))
      }
    })
  }
  for (const p of plan.props) s.at(p.x, p.kind === 'banner' ? 0 : FLOOR, p.z, [0, p.yaw, 0], () => propShape(s, p, plan, rnd))
  return { flat: f.build(false), upright: s.build() }
}

function sandbag(s: Shapes, a: number, d: number, y: number, rnd: () => number): void {
  s.at(Math.sin(a) * d, y + 0.035, Math.cos(a) * d, [0, a + Math.PI / 2 + (rnd() - 0.5) * 0.3, Math.PI / 2], () => {
    s.lathe([[0.012, -0.17], [0.05, -0.155], [0.082, -0.09], [0.088, 0], [0.082, 0.09], [0.05, 0.155], [0.012, 0.17]], 12, { layer: 'sack', tint: 0xe2d6c0, k: 0.8 + rnd() * 0.2 }, {
      rings: 12, sx: 0.62, out: (b, v) => 1 + 0.03 * Math.sin(b * 5 + v * 20),
    })
  })
}

/** A cloth hung from its upper edge, both sides drawn. */
function hang(s: Shapes, x: number, y: number, z: number, w: number, h: number, look: Look, band: number): void {
  for (const flip of [false, true]) {
    const off = flip ? -0.002 : 0.002
    const f = (u: number, v: number): V3 => [x + (u - 0.5) * w, y - v * h - 0.05 * v * Math.sin(u * Math.PI) * h, z + off + 0.035 * v * Math.sin(u * 13 + v * 2) + 0.03 * v]
    s.sheet(18, 5, (u, v) => f(u, v * 0.86), w, h * 0.86, look, (u) => 0.86 + 0.14 * Math.sin(u * 13), !flip)
    s.sheet(18, 1, (u, v) => f(u, 0.86 + v * 0.14), w, h * 0.14, { layer: 'cloth', tint: band }, undefined, !flip)
  }
}

function propShape(s: Shapes, p: Prop, plan: YardPlan, rnd: () => number): void {
  const pal = PALETTES[plan.faction]
  const wood: Look = { layer: 'wood', tint: pal.wood }
  const iron: Look = { layer: 'iron', tint: pal.iron }
  const trim: Look = { layer: 'iron', tint: pal.trim }
  const rope: Look = { layer: 'rope' }
  const [w, h] = p.size
  switch (p.kind) {
    case 'bow-rack':
    case 'staff-rack': {
      for (const x of [-1, 1]) {
        s.at(x * (w / 2 - 0.05), h / 2, 0, [0, 0, 0], () => s.block(0.08, h, 0.08, wood, 0.012))
        s.at(x * (w / 2 - 0.05), 0.035, 0, [0, 0, 0], () => s.block(0.1, 0.07, 0.5, wood, 0.012))
      }
      for (const y of [0.42, h - 0.2]) s.at(0, y, 0.02, [0, 0, 0], () => s.block(w - 0.1, 0.07, 0.06, wood, 0.01))
      if (p.kind === 'bow-rack') {
        for (let i = 0; i < 4; i++) {
          const x = (i - 1.5) * 0.42
          // a strung bow: a recurved stave, bound at the grip
          s.at(x, 0.93, 0.09, [-0.1, 0.25 * (i % 2 ? 1 : -1), 0], () => {
            s.bar([[0.02, -0.76, 0], [-0.05, -0.68, 0], [-0.03, -0.5, 0], [0.075, -0.2, 0], [0.085, 0, 0], [0.075, 0.2, 0], [-0.03, 0.5, 0], [-0.05, 0.68, 0], [0.02, 0.76, 0]], (t) => 0.007 + 0.009 * Math.sin(t * Math.PI), 7, { layer: 'wood', tint: i % 2 ? 0xb98a5a : 0x8a5c3a }, { steps: 32 })
            s.bar([[-0.035, -0.71, 0], [-0.035, 0.71, 0]], 0.0022, 3, { layer: 'rope', k: 1.3 }, { caps: false })
            s.bar([[0.084, -0.07, 0], [0.086, 0, 0], [0.084, 0.07, 0]], 0.02, 8, { layer: 'hide', tint: pal.hide }, { steps: 4 })
          })
        }
      } else {
        for (let i = 0; i < 5; i++) {
          const x = (i - 2) * 0.32
          const long = 1.75 + rnd() * 0.12
          s.at(x, 0.02, 0.17, [-0.1, 0, (rnd() - 0.5) * 0.04], () => {
            s.lathe([[0.016, 0], [0.018, long / 2], [0.015, long]], 8, { layer: 'wood', tint: i % 2 ? 0xd2a877 : 0x9c6d45 }, { rings: 4 })
            s.lathe([[0.022, long * 0.44], [0.024, long * 0.5], [0.022, long * 0.56]], 8, rope, { rings: 4 })
            if (i % 2 === 0) s.lathe([[0.019, long - 0.06], [0.021, long - 0.05], [0.021, long], [0.008, long + 0.012]], 8, trim, { rings: 5 })
            // a blunt practice spear between the staves
            else s.lathe([[0.02, long - 0.05], [0.048, long + 0.02], [0.05, long + 0.07], [0.002, long + 0.11]], 10, { layer: 'hide', tint: pal.hide }, { rings: 8 })
          })
        }
      }
      return
    }
    case 'quiver': {
      s.lathe([[0.1, 0], [0.13, 0.02], [0.135, 0.3], [0.145, 0.56], [0.138, 0.57], [0.125, 0.5]], 16, { layer: 'hide', tint: pal.hide }, { rings: 12 })
      for (const y of [0.09, 0.48]) s.lathe([[0.137, y - 0.02], [0.147, y - 0.01], [0.149, y + 0.01], [0.14, y + 0.02]], 16, trim, { rings: 4 })
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4
        const r = 0.025 + 0.028 * Math.sqrt(i)
        const x = Math.sin(a) * r
        const z = Math.cos(a) * r
        const top = 0.76 + rnd() * 0.08
        s.bar([[x * 0.6, 0.3, z * 0.6], [x * 1.4, top, z * 1.4]], 0.005, 5, { layer: 'wood', tint: 0xffe8c4 })
        for (let k = 0; k < 2; k++) {
          s.at(x * 1.35, top - 0.08, z * 1.35, [0, a + k * 1.57, 0], () => s.block(0.044, 0.11, 0.002, { layer: 'cloth', tint: i % 3 ? pal.cloth : pal.paint[2] }, 0.0008))
        }
      }
      return
    }
    case 'bale': {
      const one = (x: number, y: number, z: number, yaw: number, l: number): void => {
        s.at(x, y, z, [0, yaw, 0], () => {
          s.block(l, 0.45, 0.56, { layer: 'straw', tint: 0xf2dcac, k: 0.9 + rnd() * 0.15 }, 0.055)
          for (const t of [-0.27, 0.27]) s.bar([[l * t, 0.23, 0.285], [l * t, 0.236, 0], [l * t, 0.23, -0.285], [l * t, 0, -0.292], [l * t, -0.22, -0.285], [l * t, -0.22, 0.285], [l * t, 0, 0.292], [l * t, 0.23, 0.285]], 0.009, 4, rope, { steps: 24 })
        })
      }
      one(0, 0.225, 0, 0, 1.05)
      one(0.05, 0.675, 0.01, 0.12, 0.95)
      return
    }
    case 'bucket': {
      s.lathe([[0.13, 0], [0.142, 0.01], [0.176, 0.32], [0.17, 0.325], [0.155, 0.31], [0.13, 0.06]], 14, wood, { rings: 12, out: (a) => 1 + 0.012 * Math.abs(Math.sin(a * 7)) })
      for (const y of [0.07, 0.25]) s.lathe([[0.146 + y * 0.1, y - 0.014], [0.154 + y * 0.1, y], [0.15 + y * 0.1, y + 0.014]], 16, iron, { rings: 3 })
      s.lathe([[0.001, 0.262], [0.16, 0.262]].reverse() as [number, number][], 14, { layer: 'vein', tint: 0x35505c, k: 0.5 })
      s.bar([[-0.172, 0.31, 0], [-0.13, 0.46, 0.03], [0, 0.52, 0.05], [0.13, 0.46, 0.03], [0.172, 0.31, 0]], 0.009, 5, rope, { steps: 14 })
      return
    }
    case 'lantern': {
      // a post lamp: stone foot, timber post, a paper light under a small roof
      s.at(0, 0.09, 0, [0, 0, 0], () => s.block(0.36, 0.18, 0.36, { layer: 'stone', tint: pal.stone }, 0.03))
      s.at(0, 0.66, 0, [0, 0, 0], () => s.block(0.1, 1, 0.1, wood, 0.014))
      s.at(0, 1.18, 0, [0, 0, 0], () => s.block(0.3, 0.05, 0.3, wood, 0.01))
      s.at(0, 1.36, 0, [0, 0, 0], () => s.block(0.2, 0.3, 0.2, { layer: 'lamp' }, 0.012))
      for (const x of [-1, 1]) for (const z of [-1, 1]) s.at(x * 0.11, 1.36, z * 0.11, [0, 0, 0], () => s.block(0.026, 0.32, 0.026, { ...wood, k: 0.6 }, 0.004))
      for (const y of [1.3, 1.42]) for (const a of [0, Math.PI / 2]) for (const q of [-1, 1]) s.at(a ? q * 0.108 : 0, y, a ? 0 : q * 0.108, [0, a, 0], () => s.block(0.2, 0.012, 0.012, { ...wood, k: 0.6 }, 0.003))
      s.at(0, 1.52, 0, [0, Math.PI / 4, 0], () => s.lathe([[0.3, 0], [0.29, 0.02], [0.16, 0.08], [0.05, 0.15], [0.001, 0.17]], 4, { layer: 'wood', tint: pal.wood, k: 0.6 }, { rings: 8 }))
      return
    }
    case 'tally': {
      const { y, left, right } = TALLY
      for (const x of [-1, 1]) {
        s.at(x * (w / 2 - 0.06), 1.0, 0, [0, 0, 0], () => s.block(0.1, 2, 0.1, wood, 0.014))
        s.at(x * (w / 2 - 0.06), 0.06, 0, [0, 0, 0], () => s.block(0.14, 0.12, 0.42, wood, 0.016))
        s.at(x * (w / 2 - 0.06), 2.02, 0, [0, 0, 0], () => s.block(0.12, 0.04, 0.12, trim, 0.008))
      }
      s.at(0, 1.92, 0, [0, 0, 0], () => s.block(w, 0.12, 0.08, wood, 0.014))
      s.at(0, 0.93, 0, [0, 0, 0], () => s.block(w - 0.2, 0.09, 0.07, wood, 0.012))
      s.at(0, 1.42, -0.055, [0, 0, 0], () => s.block(w - 0.22, 0.9, 0.022, { ...wood, k: 0.55 }, 0.004))
      for (const r of y) s.bar([[left - 0.06, r, 0], [right + 0.06, r, 0]], 0.012, 8, iron)
      hang(s, 0, 0.88, 0.03, w - 0.5, 0.42, { layer: 'cloth', tint: pal.cloth }, pal.paint[0])
      return
    }
    case 'banner': {
      s.lathe([[0.062, 0], [0.05, 2], [0.036, 4], [0.001, 4.02]], 9, wood, { rings: 8 })
      s.at(0, 4.02, 0, [0, 0, 0], () => s.lathe([[0.03, 0], [0.05, 0.03], [0.03, 0.07], [0.012, 0.14], [0.001, 0.2]], 8, trim, { rings: 8 }))
      const inside = p.x < (plan.backstop.x0 + plan.backstop.x1) / 2 ? 1 : -1
      s.bar([[0, 3.82, 0], [inside * 0.62, 3.82, 0]], 0.016, 6, wood)
      for (const flip of [false, true]) {
        const off = flip ? -0.002 : 0.002
        const f = (u: number, v: number): V3 => [inside * (0.05 + u * 0.52) * 1, 3.8 - v * 1.55 - 0.05 * u * v, off + 0.06 * v * Math.sin(u * 5 + v * 4.5)]
        const turned = flip === inside > 0
        s.sheet(8, 12, (u, v) => f(u, v), 0.52, 1.55, (_u, v) => ({ layer: 'cloth', tint: v > 0.86 || v < 0.04 ? pal.paint[0] : pal.cloth }), (u, v) => 0.86 + 0.14 * Math.sin(u * 5 + v * 4.5), turned)
      }
      return
    }
  }
}
