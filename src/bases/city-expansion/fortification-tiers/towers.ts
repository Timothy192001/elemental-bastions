// Watchtowers, battery towers and corner bastions, each standing on its own middle and looking out along +z.
import { makeRng } from '../../core/index.ts'
import { getFortificationSpecs } from './specs.ts'
import { cornerOffset, type TowerRole } from './plan.ts'
import { corbel, door, flankOrnament, merlon, roofOver, slit, type Make } from './masonry.ts'
import { Shape, aroundRing } from './shape.ts'
import { stake } from './walls.ts'

/** A braced log tower with a boarded platform under its own small roof. */
function timberTower(m: Make, half: number, platform: number): Shape {
  const s = new Shape()
  const { style } = getFortificationSpecs(1, m.faction)
  const rnd = makeRng(33)
  const foot = half * 1.02
  const top = half * 0.8
  const n = m.fine ? 8 : 6
  s.use('fieldstone')
  for (const x of [-1, 1]) for (const z of [-1, 1]) s.turned([[0.52, -0.1], [0.46, 0.3], [0.3, 0.5]], 7, x * foot, z * foot, { capTop: true, round: false })
  const leg = (x: number, z: number, y: number): [number, number, number] => {
    const k = foot + (top - foot) * (y / platform)
    return [x * k, y, z * k]
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    s.use('log', 0.85 + rnd() * 0.3)
    s.pole(leg(x, z, 0.2), leg(x, z, platform), 0.19, 0.16, n)
  }
  for (const [y0, y1] of [[0.6, platform * 0.52], [platform * 0.52, platform - 0.25]]) {
    for (let i = 0; i < 4; i++) {
      const c = [[-1, 1], [1, 1], [1, -1], [-1, -1]]
      const [ax, az] = c[i]
      const [bx, bz] = c[(i + 1) % 4]
      s.use('log', 0.8 + rnd() * 0.3)
      s.pole(leg(ax, az, y1), leg(bx, bz, y1), 0.12, 0.11, 6)
      s.use('log', 0.75 + rnd() * 0.3)
      s.pole(leg(ax, az, y0), leg(bx, bz, y1), 0.09, 0.08, 6)
      if (m.fine) s.pole(leg(bx, bz, y0), leg(ax, az, y1), 0.09, 0.08, 6)
    }
  }
  // Platform on joists, breast boards, and four posts to the roof.
  const d = half * 1.12
  s.use('log', 0.85)
  for (const x of [-0.7, 0, 0.7]) s.pole([x * d, platform - 0.08, -d - 0.25], [x * d, platform - 0.08, d + 0.25], 0.11, 0.11, 6)
  s.use('plank')
  s.box(0, platform, 0, d * 2, 0.12, d * 2)
  const deck = platform + 0.12
  for (let i = 0; i < 4; i++) s.at(0, 0, 0, (i * Math.PI) / 2, () => {
    s.use('plank', 0.92)
    s.box(0, deck, d - 0.06, d * 2, 0.95, 0.08)
    s.use('log')
    s.pole([-d - 0.08, deck + 1.0, d], [d + 0.08, deck + 1.0, d], 0.09, 0.09, 6)
    s.pole([d - 0.08, deck, d - 0.08], [d - 0.08, deck + 2.5, d - 0.08], 0.1, 0.09, 6)
    s.pole([-d, deck + 2.45, d - 0.08], [d, deck + 2.45, d - 0.08], 0.1, 0.1, 6)
  })
  roofOver(s, style.roof, half * 1.5, deck + 2.5, half * 1.25, 4)
  // A ladder up the city side, and a lantern under the eave.
  s.use('log', 1.1)
  for (const x of [-0.25, 0.25]) s.pole([x, 0, -foot - 0.55], [x, deck + 0.7, -d - 0.02], 0.045, 0.045, 5)
  for (let i = 1; i < 14; i++) {
    const t = i / 14
    s.pole([-0.25, t * (deck + 0.7), -foot - 0.55 + t * (foot + 0.53 - d)], [0.25, t * (deck + 0.7), -foot - 0.55 + t * (foot + 0.53 - d)], 0.028, 0.028, 5, false)
  }
  lantern(s, d + 0.2, deck + 1.85, d + 0.2)
  return s
}

function lantern(s: Shape, x: number, y: number, z: number): void {
  s.use('iron')
  s.turned([[0.03, y + 0.36], [0.03, y + 0.7]], 5, x, z)
  s.turned([[0.16, y - 0.06], [0.16, y]], 6, x, z, { capTop: true })
  s.turned([[0.2, y + 0.3], [0, y + 0.46]], 6, x, z)
  s.use('core', 1.8)
  s.turned([[0.11, y], [0.11, y + 0.3]], 6, x, z)
}

export interface HeadOptions {
  /** Overhang of its gallery. */
  reach: number
  parapet: number
  roof: boolean
}

/** The body and battlements of a stone tower on the shape's origin; walls and gatehouse use it too. */
export function stoneTower(s: Shape, m: Make, half: number, platform: number, opt: HeadOptions): void {
  const { style } = getFortificationSpecs(m.tier, m.faction)
  const { sides } = style
  const foot = half * 1.12
  const slope = platform * 0.24
  s.use('ashlar', 0.9)
  s.turned([[foot + 0.12, -0.1], [foot + 0.12, 0.6], [foot, 0.76]], sides)
  s.use('masonry')
  s.turned([[foot, 0.74], [half + (foot - half) * 0.4, 1.8], [half, slope]], sides)
  const bands = m.tier >= 4 ? [slope, platform * 0.5, platform * 0.76] : [slope, platform * 0.64]
  bands.forEach((y, i) => {
    s.use('ashlar')
    s.turned([[half, y - 0.02], [half + 0.14, y + 0.06], [half + 0.14, y + 0.28], [half, y + 0.38]], sides)
    s.use('masonry')
    s.turned([[half, y + 0.36], [half, bands[i + 1] ?? platform - 0.24]], sides)
  })
  // Gallery on corbels, floor, breast wall and merlons.
  const edge = half + opt.reach
  aroundRing(sides, half, m.fine ? 1.05 : 1.6, (x, z, yaw) => s.at(x, 0, z, yaw, () => corbel(s, 0, platform - 0.24, 0, opt.reach, 0.34, m.fine)))
  s.use('ashlar')
  s.turned([[half - 0.05, platform - 0.24], [edge, platform - 0.24], [edge, platform]], sides)
  const low = opt.parapet * 0.5
  s.use('masonry')
  s.turned([[edge, platform - 0.02], [edge, platform + low]], sides)
  s.turned([[edge - 0.5, platform + low], [edge - 0.5, platform]], sides)
  s.use('ashlar')
  s.turned([[edge, platform + low], [edge + 0.07, platform + low], [edge + 0.07, platform + low + 0.1], [edge - 0.55, platform + low + 0.1]], sides)
  s.use('deck')
  s.turned([[edge - 0.4, platform - 0.05], [edge - 0.4, platform]], sides, 0, 0, { capTop: true })
  const gap = sides === 8 ? (2 * edge * Math.tan(Math.PI / 8)) / 2 : 1.5
  aroundRing(sides, edge - 0.25, Math.min(1.7, Math.max(1.1, gap)), (x, z, yaw) => {
    s.at(x, platform + low + 0.1, z, yaw, () => merlon(s, style.merlon, 0.86, opt.parapet - low - 0.1, 0.5, m.fine))
  })
  if (!opt.roof) return
  // An open watch room: posts on the breast wall and the faction's roof over it.
  const eave = platform + opt.parapet + 1.3
  const posts = sides === 4 ? 4 : 8
  const pr = sides === 4 ? (edge - 0.34) * Math.SQRT2 : edge - 0.3
  for (let i = 0; i < posts; i++) {
    const a = ((i + 0.5) / posts) * Math.PI * 2
    s.use('log', 0.9)
    s.pole([Math.sin(a) * pr, platform, Math.cos(a) * pr], [Math.sin(a) * pr, eave, Math.cos(a) * pr], 0.17, 0.15, 7, false)
  }
  roofOver(s, style.roof, edge * 1.2, eave, half * (style.roof === 'hip' ? 1.05 : 1.7), sides)
}

/** Closes a palisade's corner: stakes along both lines, and the fighting step between them. */
function timberCorner(s: Shape, m: Make, co: number, line: number, walk: number, top: number): void {
  const rnd = makeRng(55)
  const n = Math.ceil(line / 0.33)
  for (let i = 0; i <= n; i++) {
    const at = -co + (i / n) * line
    const put = (x: number, z: number): void => stake(s, x, z, 0.18, top + (rnd() - 0.5) * 0.4, 0, 0, 0.8 + rnd() * 0.4, m.fine ? 8 : 6)
    put(at, line - co)
    if (i < n) put(line - co, at)
  }
  s.use('plank')
  s.box(line / 2 - co, walk - 0.09, line / 2 - co, line, 0.09, line)
}

/** `corner` at tier 4 and 5 is a bastion: a broad lower drum with its own battlement, and the tower rising out of it. */
export function towerShape(m: Make, role: TowerRole, half: number, platform: number, walk: number, lowWalk: number, seed: number): Shape {
  const { style, wall } = getFortificationSpecs(m.tier, m.faction)
  const co = cornerOffset(half, style.sides)
  if (m.tier === 1) {
    const t = timberTower(m, half, platform)
    if (role === 'corner') timberCorner(t, m, co, wall.thickness - 0.28, walk, walk + wall.parapet)
    return t
  }
  const s = new Shape()
  const parapet = wall.parapet
  if (role === 'corner' && lowWalk) {
    const inner = half * 0.74
    stoneTower(s, m, half - 0.5, lowWalk + 1.4, { reach: 0.6, parapet, roof: false })
    s.at(0, 0, 0, 0, () => stoneTower(s, m, inner, platform, { reach: 0.8, parapet, roof: false }))
    flankOrnament(s, m, half, lowWalk + 0.6, seed)
  } else {
    stoneTower(s, m, half, platform, { reach: 0.6, parapet, roof: role === 'watch' || !lowWalk })
  }
  // Slits looking out, and the doors onto the wall walk and into the yard.
  const face = role === 'corner' && lowWalk ? half * 0.74 : half
  const levels = role === 'corner' && lowWalk ? [lowWalk + 4.2, platform - 3.6] : [platform * 0.4, platform * 0.7 + 0.5]
  const ways = role === 'corner' ? (style.sides === 4 ? [0, 0.5] : [0, 0.25, 0.5]) : style.sides === 4 ? [0] : [0, 0.25, 1.75]
  for (const y of levels) for (const k of ways) {
    if (y + 1.6 > platform - 1.2) continue
    const a = k * Math.PI
    s.at(Math.sin(a) * face, 0, Math.cos(a) * face, a, () => slit(s, 0, y, 0, 1.5, m.fine))
  }
  if (role === 'corner') {
    // The pier both walls end against, its top level with their walks.
    s.use('masonry')
    s.box(-co / 2, 0, -co / 2, co, walk - 0.3, co)
    s.use('ashlar')
    s.box(-co / 2, walk - 0.3, -co / 2, co + 0.02, 0.27, co + 0.02)
    s.use('deck')
    s.box(-co / 2, walk - 0.03, -co / 2, co, 0.05, co)
    if (style.sides !== 4) {
      s.at(-Math.SQRT1_2 * face, 0, -Math.SQRT1_2 * face, 1.25 * Math.PI, () => door(s, 0, walk, 0.06, 1, 2, m.fine))
    } else {
      s.at(0, 0, -face, Math.PI, () => door(s, face - 1.1, walk, 0.02, 1, 2, m.fine))
      s.at(-face, 0, 0, -Math.PI / 2, () => door(s, -(face - 1.1), walk, 0.02, 1, 2, m.fine))
    }
  } else {
    s.at(0, 0, -half * 1.12, Math.PI, () => door(s, 0, 0, 0.05, 1.2, 2.2, m.fine))
    for (const k of [0.5, 1.5]) {
      const a = k * Math.PI
      s.at(Math.sin(a) * face, 0, 0, a, () => door(s, (k < 1 ? 1 : -1) * Math.min(half * 0.3, 1), walk, 0.02, 1, 2, m.fine))
    }
  }
  if (lowWalk && role !== 'corner') lantern(s, 0, walk, half + 0.55)
  return s
}
