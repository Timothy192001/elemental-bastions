// One arched bridge in each faction's own manner. It runs along local z, its middle over the channel, 0 at the road.
import type { FactionId } from '../../core/index.ts'
import { lampHead } from './parts.ts'
import { Shape, type V3 } from './shape.ts'
import { ROAD_THEMES, type ArchShape } from './theme.ts'
import type { SurfaceId } from './textures.ts'
import type { RoadBridge } from './types.ts'
import { deckLine, deckSteps, PARAPET } from './walk.ts'

export type BridgeForm = Pick<RoadBridge, 'half' | 'gapHalf' | 'halfLength' | 'rise' | 'stepped'>

/** Bridges with the same key look the same and are drawn as one. */
export const bridgeKey = (b: BridgeForm): string => [b.half, b.gapHalf, b.halfLength, b.rise, b.stepped].join()

/** The arch's underside, 0..1 of its height, `s` 0 at the crown and 1 where it springs. */
export function archCurve(shape: ArchShape, s: number): number {
  const a = Math.min(1, Math.abs(s))
  if (shape === 'round') return Math.sqrt(1 - a * a)
  if (shape === 'low') return (1 - a ** 2.4) ** (1 / 2.4)
  if (shape === 'open') return 1 - a * a
  // Pointed: two arcs, each struck from beyond the middle.
  const k = 0.55
  return Math.sqrt(Math.max(0, 1 - ((a + k) / (1 + k)) ** 2)) / Math.sqrt(1 - (k / (1 + k)) ** 2)
}

/** Half the arch's opening and the heights it springs from and rises to. */
export function archOf(faction: FactionId, b: BridgeForm): { span: number; spring: number; crown: number } {
  const { bridge } = ROAD_THEMES[faction]
  return { span: b.gapHalf - 0.42, spring: bridge.spring, crown: deckLine(b, 0) - bridge.crown }
}

export function buildBridge(faction: FactionId, b: BridgeForm, high: boolean): Shape {
  const s = new Shape()
  const { gap, bridge } = ROAD_THEMES[faction]
  const { span, spring, crown } = archOf(faction, b)
  const W = b.half + PARAPET
  const L = b.halfLength
  const top = (z: number): number => deckLine(b, z)
  const soffit = (z: number): number => spring + (crown - spring) * archCurve(bridge.arch, z / span)
  const foot = -gap.depth - 0.3
  const open = bridge.arch === 'open'

  // Where the walls are cut across: closer together near the springing, where the arch is steep.
  const n = high ? 18 : 12
  const cuts = Array.from({ length: n + 1 }, (_, i) => -Math.cos((i / n) * Math.PI) * span)
  const { flat } = deckSteps(b)
  const line = [...new Set([-L, ...cuts, ...(b.stepped ? [-flat, flat] : []), L].map((v) => Math.round(v * 1000) / 1000))].sort((p, q) => p - q)

  /** An upright face at x = side * at, between two heights along the bridge. */
  const wall = (side: number, at: number, z0: number, z1: number, low: (z: number) => number, high2: (z: number) => number, surf: SurfaceId, tint = 1): void => {
    const x = side * at
    const [a, c] = side > 0 ? [z1, z0] : [z0, z1]
    const p = (z: number, y: number): V3 => [x, y, z]
    const k = s.vertex(p(a, low(a)), [side, 0, 0], a, low(a), surf, tint)
    s.vertex(p(c, low(c)), [side, 0, 0], c, low(c), surf, tint)
    s.vertex(p(c, high2(c)), [side, 0, 0], c, high2(c), surf, tint)
    s.vertex(p(a, high2(a)), [side, 0, 0], a, high2(a), surf, tint)
    s.idx.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  /** A slab across the bridge between two lengths, facing up or down. */
  const across = (z0: number, z1: number, y0: number, y1: number, half: number, up: boolean, surf: SurfaceId, tint = 1): void => {
    if (up) s.quad([half, y1, z1], [half, y0, z0], [-half, y0, z0], [-half, y1, z1], surf, tint, -z1, 0)
    else s.quad([-half, y0, z0], [half, y0, z0], [half, y1, z1], [-half, y1, z1], surf, tint, 0, z0)
  }
  /** A member that follows the deck: outer face, top and inner face. */
  const rail = (x0: number, x1: number, y0: number, y1: number, surf: SurfaceId, tint = 1, from = -L, to = L, under = false): void => {
    const stops = [from, ...line.filter((z) => z > from + 0.05 && z < to - 0.05), to]
    for (const side of [-1, 1]) {
      const [lo, hi] = side > 0 ? [x0, x1] : [-x1, -x0]
      for (let i = 0; i + 1 < stops.length; i++) {
        const [a, c] = [stops[i], stops[i + 1]]
        wall(side, x1, a, c, (z) => top(z) + y0, (z) => top(z) + y1, surf, tint)
        wall(-side, -x0, a, c, (z) => top(z) + y0, (z) => top(z) + y1, surf, tint * 0.95)
        s.quad([hi, top(c) + y1, c], [hi, top(a) + y1, a], [lo, top(a) + y1, a], [lo, top(c) + y1, c], surf, tint * 1.05, -c, x0)
        if (under) s.quad([lo, top(a) + y0, a], [hi, top(a) + y0, a], [hi, top(c) + y0, c], [lo, top(c) + y0, c], surf, tint * 0.7, a, x0)
      }
    }
  }

  // Walls from bank to bank.
  const rib = 0.62
  for (const side of [-1, 1]) for (let i = 0; i + 1 < line.length; i++) {
    const [a, c] = [line[i], line[i + 1]]
    const over = Math.abs((a + c) / 2) < span
    if (!over) wall(side, W, a, c, () => foot, (z) => top(z), 'wall')
    else if (!open) wall(side, W, a, c, soffit, top, 'wall')
    else {
      wall(side, W - 0.06, a, c, soffit, (z) => Math.min(soffit(z) + rib, top(z)), 'trim', 0.96)
      wall(side, W, a, c, (z) => Math.max(top(z) - 0.36, soffit(z) + rib * 0.4), top, 'trim')
    }
  }
  // The foot of each bank under the arch, the vault, and the ends that meet the road.
  for (const way of [-1, 1]) {
    const z = way * span
    const e = way * L
    if (way > 0) {
      s.quad([W, foot, z], [-W, foot, z], [-W, spring, z], [W, spring, z], 'wall', 0.8)
      s.quad([-W, -0.2, e], [W, -0.2, e], [W, top(e), e], [-W, top(e), e], 'trim', 0.95)
    } else {
      s.quad([-W, foot, z], [W, foot, z], [W, spring, z], [-W, spring, z], 'wall', 0.8)
      s.quad([W, -0.2, e], [-W, -0.2, e], [-W, top(e), e], [W, top(e), e], 'trim', 0.95)
    }
  }
  for (let i = 0; i < n; i++) {
    const [a, c] = [cuts[i], cuts[i + 1]]
    across(a, c, soffit(a), soffit(c), W - (open ? 0.06 : 0), false, open ? 'trim' : 'wall', 0.72)
    if (!open) continue
    // An open bridge shows the arch's back and the deck's underside between its columns.
    const back = (z: number): number => Math.min(soffit(z) + rib, top(z) - 0.02)
    across(a, c, back(a), back(c), W - 0.06, true, 'trim', 0.9)
    if (back(a) < top(a) - 0.5 || back(c) < top(c) - 0.5) across(a, c, top(a) - 0.36, top(c) - 0.36, W, false, 'trim', 0.7)
  }
  if (open) {
    const gapEach = 1.35
    for (let z = gapEach * Math.ceil(1.2 / gapEach); z < span - 0.5; z += gapEach) for (const way of [-1, 1]) for (const side of [-1, 1]) {
      const at = way * z
      const y0 = Math.min(soffit(at - 0.16), soffit(at + 0.16)) + rib - 0.1
      const y1 = top(at) - 0.36
      if (y1 - y0 < 0.35) continue
      const [x0, x1] = side > 0 ? [W - 0.56, W - 0.1] : [-W + 0.1, -W + 0.56]
      s.block(x0, x1, y0, y1 + 0.02, at - 0.16, at + 0.16, 'trim', 1, 0)
      // The column spreads where it takes the deck.
      s.frustum(x0, x1, at - 0.16, at + 0.16, x0 - 0.04, x1 + 0.04, at - 0.42, at + 0.42, y1 - 0.4, y1 + 0.02, 'trim', 0.95)
      s.block(x0 - 0.05, x1 + 0.05, y0 - 0.02, y0 + 0.2, at - 0.22, at + 0.22, 'trim', 0.9, 0.03)
    }
  }

  // The arch ring: wedges standing proud of both faces, a keystone in the middle.
  const wedges = (high ? 17 : 11) + (faction === 'stone' ? 0 : 2)
  const deep = faction === 'gale' ? 0.36 : faction === 'tide' ? 0.42 : 0.58
  const curve = (t: number): [number, number] => {
    const z = -Math.cos(t * Math.PI) * span
    return [z, soffit(z)]
  }
  const outward = (t: number): [number, number] => {
    const [z0, y0] = curve(Math.max(0, t - 0.01))
    const [z1, y1] = curve(Math.min(1, t + 0.01))
    const l = Math.hypot(z1 - z0, y1 - y0)
    return [-(y1 - y0) / l, (z1 - z0) / l]
  }
  for (const side of [-1, 1]) for (let i = 0; i < wedges; i++) {
    const key = i === (wedges - 1) / 2
    const join = 0.0035
    const [ta, tb] = [i / wedges + join, (i + 1) / wedges - join]
    const d = Math.min(key ? deep * 1.35 : faction === 'stone' && i % 2 ? deep * 0.82 : deep, bridge.crown - 0.12)
    const x0 = side * (W - 0.1)
    const x1 = side * (W + (key ? 0.17 : 0.09))
    const [a0, b0] = [curve(ta), curve(tb)]
    const [na, nb] = [outward(ta), outward(tb)]
    const a1: [number, number] = [a0[0] + na[0] * d, a0[1] + na[1] * d]
    const b1: [number, number] = [b0[0] + nb[0] * d, b0[1] + nb[1] * d]
    const tint = 0.94 + ((i * 7) % 5) * 0.035
    const p = (x: number, q: readonly [number, number]): V3 => [x, q[1], q[0]]
    // Turned the same way round whichever face it is on.
    const [e, f, g, h] = side > 0 ? [b0, a0, a1, b1] : [a0, b0, b1, a1]
    s.quad(p(x1, e), p(x1, f), p(x1, g), p(x1, h), 'trim', tint, i * 0.7, i * 0.3)
    s.quad(p(x0, f), p(x0, g), p(x1, g), p(x1, f), 'trim', tint * 0.8)
    s.quad(p(x0, h), p(x0, e), p(x1, e), p(x1, h), 'trim', tint * 0.8)
    s.quad(p(x0, g), p(x0, h), p(x1, h), p(x1, g), 'trim', tint)
    s.quad(p(x0, e), p(x0, f), p(x1, f), p(x1, e), 'trim', tint * 0.7)
  }

  // Buttresses on the bank walls, and a moulding under the parapets.
  for (const side of [-1, 1]) for (const way of [-1, 1]) {
    const z = way * (b.gapHalf + 0.1)
    const [x0, x1] = side > 0 ? [W, W + 0.3] : [-W - 0.3, -W]
    const cap = top(z) - 0.12
    s.block(x0, x1, foot, cap - 0.4, z - 0.45, z + 0.45, 'wall', 1.02, 0)
    s.frustum(x0, x1, z - 0.45, z + 0.45, side > 0 ? x0 : x1 - 0.06, side > 0 ? x0 + 0.06 : x1, z - 0.4, z + 0.4, cap - 0.4, cap, 'trim')
  }
  rail(W - 0.02, W + 0.13, -0.16, 0.04, 'trim', 1, -L, L, true)

  // The way over: a paved hump, or steps up to a level middle and down again.
  if (!b.stepped) {
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, c] = [line[i], line[i + 1]]
      const slope = (z: number): V3 => {
        const g = (-2 * b.rise * z) / (L * L)
        const l = Math.hypot(1, g)
        return [0, 1 / l, -g / l]
      }
      const strip = (x0: number, x1: number, surf: SurfaceId, tint: number): void =>
        s.quad([x1, top(c), c], [x1, top(a), a], [x0, top(a), a], [x0, top(c), c], surf, tint, -c, x0, [slope(c), slope(a), slope(a), slope(c)])
      const e = Math.min(0.5, b.half * 0.24)
      strip(-b.half, -b.half + e, 'trim', 0.86)
      strip(-b.half + e, b.half - e, 'slab', 1)
      strip(b.half - e, b.half, 'trim', 0.86)
    }
  } else {
    const { steps, run } = deckSteps(b)
    const y = (k: number): number => top(L) + (b.rise * k) / steps
    const h = b.half
    const lip = 0.09
    s.quad([h, y(steps), flat - lip], [h, y(steps), lip - flat], [-h, y(steps), lip - flat], [-h, y(steps), flat - lip], 'slab')
    for (let k = 0; k <= steps; k++) for (const way of [-1, 1]) {
      // Step k ends here, going out; its tread runs back in to the next riser.
      const at = way * (flat + run * (steps - k))
      const nose = at - way * lip
      const back = at - way * run
      // Riser, a paler worn nosing, then the tread.
      if (k && way > 0) s.quad([-h, y(k - 1), at], [h, y(k - 1), at], [h, y(k), at], [-h, y(k), at], 'trim', 0.78, k)
      else if (k) s.quad([h, y(k - 1), at], [-h, y(k - 1), at], [-h, y(k), at], [h, y(k), at], 'trim', 0.78, k)
      const flatPart = (p: number, q: number, surf: SurfaceId, tint: number): void => {
        const [z1, z0] = p > q ? [p, q] : [q, p]
        s.quad([h, y(k), z1], [h, y(k), z0], [-h, y(k), z0], [-h, y(k), z1], surf, tint, k * 0.9)
      }
      flatPart(at, nose, 'trim', 1.12)
      if (k < steps) flatPart(nose, back, 'slab', 0.98)
    }
    // The strings the steps are let into.
    rail(b.half, b.half + 0.12, -0.32, 0.01, 'trim', 0.9)
  }

  parapets(s, faction, b, high, rail)
  // A pier at each end, with its light.
  for (const side of [-1, 1]) for (const way of [-1, 1]) {
    const x = side * (b.half + PARAPET / 2)
    const z = way * (L - 0.36)
    const y = top(z)
    s.block(x - 0.34, x + 0.34, -0.25, y + 0.2, z - 0.36, z + 0.36, 'trim', 0.92, 0.04)
    s.frustum(x - 0.28, x + 0.28, z - 0.3, z + 0.3, x - 0.25, x + 0.25, z - 0.27, z + 0.27, y + 0.2, y + 1.12, 'wall', 1.04)
    s.block(x - 0.35, x + 0.35, y + 1.1, y + 1.27, z - 0.37, z + 0.37, 'trim', 1, 0.05, true)
    lampHead(s, faction, x, y + 1.27, z, 1, high ? 9 : 6)
  }
  return s
}

type Rail = (x0: number, x1: number, y0: number, y1: number, surf: SurfaceId, tint?: number, from?: number, to?: number, under?: boolean) => void

/** The sides of the deck, each faction its own. */
function parapets(s: Shape, faction: FactionId, b: BridgeForm, high: boolean, rail: Rail): void {
  const top = (z: number): number => deckLine(b, z)
  const L = b.halfLength - 0.7
  const mid = b.half + PARAPET / 2
  const inner = b.half + 0.02
  const outer = b.half + PARAPET - 0.02
  /** Evenly spaced places along the deck, both ends left to the piers. */
  const spots = (gap: number): number[] => {
    const n = Math.max(2, Math.round((L * 2) / gap))
    return Array.from({ length: n - 1 }, (_, i) => -L + ((i + 1) / n) * L * 2)
  }
  if (faction === 'stone') {
    // A heavy wall, panelled between piers, under a rough coping.
    rail(inner, outer, 0, 0.2, 'trim', 0.92, -L, L)
    rail(inner + 0.07, outer - 0.07, 0.2, 0.74, 'wall', 1, -L, L)
    rail(inner - 0.05, outer + 0.05, 0.74, 0.92, 'trim', 1.02, -L, L, true)
    for (const z of spots(2.1)) for (const side of [-1, 1]) {
      const x = side * mid
      s.block(x - 0.25, x + 0.25, top(z) - 0.02, top(z) + 1.04, z - 0.21, z + 0.21, 'trim', 0.97, 0.05)
    }
  } else if (faction === 'flame') {
    // Iron bars between basalt posts, a heavy iron rail on top.
    rail(inner, outer, 0, 0.26, 'wall', 1.05, -L, L)
    rail(mid - 0.07, mid + 0.07, 0.86, 0.97, 'metal', 1, -L, L, true)
    rail(mid - 0.03, mid + 0.03, 0.4, 0.45, 'metal', 0.9, -L, L, true)
    for (const z of spots(high ? 0.24 : 0.36)) for (const side of [-1, 1]) {
      const y = top(z)
      s.frustum(side * mid - 0.02, side * mid + 0.02, z - 0.02, z + 0.02, side * mid - 0.02, side * mid + 0.02, z - 0.02, z + 0.02, y + 0.24, y + 0.88, 'metal', 0.9)
    }
    for (const z of spots(2.4)) for (const side of [-1, 1]) {
      const y = top(z)
      s.frustum(side * mid - 0.2, side * mid + 0.2, z - 0.2, z + 0.2, side * mid - 0.14, side * mid + 0.14, z - 0.14, z + 0.14, y - 0.02, y + 1.02, 'wall', 1.1)
      s.frustum(side * mid - 0.17, side * mid + 0.17, z - 0.17, z + 0.17, side * mid - 0.01, side * mid + 0.01, z - 0.01, z + 0.01, y + 1.02, y + 1.36, 'trim', 1)
    }
  } else if (faction === 'gale') {
    // Slim stone posts with ropes slung between them, and a timber handrail for the wind to hum over.
    rail(inner, outer, 0, 0.14, 'trim', 1, -L, L)
    rail(mid - 0.055, mid + 0.055, 0.96, 1.04, 'timber', 1, -L, L, true)
    const posts = [-L, ...spots(1.9), L]
    const parts = high ? 6 : 4
    for (const side of [-1, 1]) for (let i = 0; i < posts.length; i++) {
      const z = posts[i]
      const x = side * mid
      if (i && i < posts.length - 1) s.lathe(x, z, [[0.12, top(z)], [0.12, top(z) + 0.2], [0.07, top(z) + 0.28], [0.055, top(z) + 0.92], [0.09, top(z) + 0.97], [0.09, top(z) + 1.06], [0.045, top(z) + 1.12], [0.06, top(z) + 1.18], [0, top(z) + 1.26]], high ? 8 : 6, 'trim', 1.03)
      const next = posts[i + 1]
      if (next === undefined) continue
      for (const [h, sag] of [[0.76, 0.12], [0.5, 0.14]]) {
        const at = (k: number): V3 => {
          const t = k / parts
          return [x, top(z) * (1 - t) + top(next) * t + h - sag * 4 * t * (1 - t), z + (next - z) * t]
        }
        for (let k = 0; k < parts; k++) s.bar(at(k), at(k + 1), 0.022, 'timber', 1.25)
      }
    }
  } else {
    // Turned balusters under a smooth rail.
    rail(inner, outer, 0, 0.16, 'trim', 0.95, -L, L)
    rail(inner + 0.03, outer - 0.03, 0.8, 0.96, 'trim', 1.06, -L, L, true)
    const line = high ? [[0.08, 0.15], [0.05, 0.22], [0.1, 0.4], [0.055, 0.62], [0.05, 0.7], [0.085, 0.81]] : [[0.08, 0.15], [0.1, 0.38], [0.05, 0.66], [0.085, 0.81]]
    for (const z of spots(high ? 0.36 : 0.5)) for (const side of [-1, 1]) s.lathe(side * mid, z, line.map(([r, y]) => [r, y + top(z)] as const), high ? 8 : 5, 'trim', 1)
    for (const z of spots(3.2)) for (const side of [-1, 1]) {
      s.block(side * mid - 0.22, side * mid + 0.22, top(z), top(z) + 1.08, z - 0.2, z + 0.2, 'trim', 1.02, 0.07)
    }
  }
}
