// The parts of a signpost: a cut stone foot, a post, iron bands, a lamp of the faction's kind and a wind vane whose
// arrow points north. Metres, foot at the origin; texture coordinates count in tiles of `surfaces.ts`.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { FactionId } from '../../core/index.ts'
import { BOARD_ENDS, TILE, sheetCell, type SurfaceId } from './surfaces.ts'
import { NAV_THEMES } from './theme.ts'

export const POST = {
  /** The first board's height, the room between two, a board's size, and where the lamp sits (m). */
  board: 1.56,
  step: 0.235,
  length: 1.38,
  height: 0.21,
  thick: 0.042,
  top: 2.98,
} as const

type Section = readonly (readonly [number, number])[]

/** A regular outline `r` metres from the middle to each flat side. */
function regular(sides: number, r = 1): Section {
  const out = r / Math.cos(Math.PI / sides)
  return Array.from({ length: sides }, (_, i) => {
    const a = ((i + 0.5) / sides) * Math.PI * 2
    return [Math.sin(a) * out, Math.cos(a) * out] as const
  })
}

/** A square with its corners taken off. */
function chamfered(cut: number): Section {
  const a = 1 - cut
  return [[1, -a], [1, a], [a, 1], [-a, 1], [-1, a], [-1, -a], [-a, -1], [a, -1]].map(([x, z]) => [x, z] as const).reverse()
}

/** An outline drawn up through heights: `rings` are [height, size]. Its edges stay sharp. */
function loft(section: Section, rings: readonly (readonly [number, number])[], tile: number, caps = true): THREE.BufferGeometry {
  const pos: number[] = []
  const uv: number[] = []
  const n = section.length
  const put = (x: number, y: number, z: number, u: number, v: number): void => {
    pos.push(x, y, z)
    uv.push(u / tile, v / tile)
  }
  let climb = 0
  for (let k = 1; k < rings.length; k++) {
    const [y0, r0] = rings[k - 1]
    const [y1, r1] = rings[k]
    const next = climb + Math.hypot(y1 - y0, r1 - r0)
    let along = 0
    for (let i = 0; i < n; i++) {
      const a = section[i]
      const b = section[(i + 1) % n]
      const wide = Math.hypot(b[0] - a[0], b[1] - a[1])
      const [w0, w1] = [(wide * r0) / 2, (wide * r1) / 2]
      const mid = along + (wide * Math.max(r0, r1)) / 2
      const p = (s: Section[number], y: number, r: number, u: number, v: number): void => put(s[0] * r, y, s[1] * r, u, v)
      p(a, y0, r0, mid - w0, climb); p(b, y0, r0, mid + w0, climb); p(b, y1, r1, mid + w1, next)
      p(a, y0, r0, mid - w0, climb); p(b, y1, r1, mid + w1, next); p(a, y1, r1, mid - w1, next)
      along += wide * Math.max(r0, r1)
    }
    climb = next
  }
  if (caps) {
    const [y, r] = rings[rings.length - 1]
    for (let i = 1; i < n - 1; i++) for (const s of [section[0], section[i], section[i + 1]]) put(s[0] * r, y, s[1] * r, s[0] * r, s[1] * r)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

function turned(points: readonly (readonly [number, number])[], tile: number, sides = 18): THREE.BufferGeometry {
  const lathe = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides)
  const uv = lathe.getAttribute('uv')
  const wide = Math.max(...points.map((p) => p[0])) * Math.PI * 2
  const high = points[points.length - 1][1] - points[0][1]
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * wide) / tile, (uv.getY(i) * high) / tile)
  const flat = lathe.toNonIndexed()
  lathe.dispose()
  return flat
}

/** Swaps the texture's axes, so that a post's grain runs up it. */
function upright(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i))
  return g
}

const at = (g: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry => g.translate(x, y, z)

function bar(from: readonly [number, number, number], to: readonly [number, number, number], r: number, sides = 6): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from)
  const b = new THREE.Vector3(...to)
  const g = loft(regular(sides), [[0, r], [a.distanceTo(b), r]], TILE.iron)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()))
  return at(g, a.x, a.y, a.z)
}

/** A flat shape cut from plate, standing in the y-z plane (its u along +z). */
function plate(points: readonly (readonly [number, number])[], thick: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([u, v]) => new THREE.Vector2(u, v))), { depth: thick, bevelEnabled: false })
  g.translate(0, 0, -thick / 2)
  g.rotateY(-Math.PI / 2)
  return g.index ? g.toNonIndexed() : g
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const all = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  return all
}

export interface PostShapes {
  stone: THREE.BufferGeometry
  wood: THREE.BufferGeometry
  iron: THREE.BufferGeometry
  glow: THREE.BufferGeometry
  /** Never turned with the post: its arrow is north. */
  vane: THREE.BufferGeometry
}

/** Half the post's thickness where the boards hang. */
export const postHalf = (faction: FactionId): number => ({ pillar: 0.105, column: 0.1, mast: 0.075, pile: 0.105 })[NAV_THEMES[faction].post]

export function postShapes(faction: FactionId): PostShapes {
  const theme = NAV_THEMES[faction]
  const parts: Record<SurfaceId | 'glow', THREE.BufferGeometry[]> = { stone: [], wood: [], iron: [], glow: [] }
  const h = postHalf(faction)
  const top = POST.top
  // The foot reaches into the ground, so a slope never shows under it.
  const below = -0.35
  if (theme.post === 'pillar') {
    // Squared granite in three courses, an oak post let into it.
    parts.stone.push(loft(chamfered(0.12), [[below, 0.36], [0.16, 0.36], [0.2, 0.33], [0.2, 0.27], [0.46, 0.25], [0.5, 0.28], [0.58, 0.28], [0.64, 0.21]], TILE.stone))
    parts.wood.push(upright(loft(chamfered(0.22), [[0.55, h * 1.12], [1.3, h], [top - 0.04, h * 0.94], [top, h * 0.8]], TILE.wood)))
  } else if (theme.post === 'column') {
    // Basalt columns of uneven height, grown together.
    for (const [x, z, r, y] of [[0, 0, 0.17, 0.92], [0.24, 0.06, 0.12, 0.5], [-0.13, 0.21, 0.12, 0.62], [-0.11, -0.22, 0.13, 0.4], [0.13, -0.2, 0.1, 0.28]]) {
      parts.stone.push(at(loft(regular(6), [[below, r * 1.04], [y - 0.03, r], [y, r * 0.86]], TILE.stone), x, 0, z))
    }
    parts.wood.push(upright(loft(chamfered(0.16), [[0.88, h], [top, h * 0.96]], TILE.wood)))
  } else if (theme.post === 'mast') {
    // A slim turned mast on a stepped round of pale stone.
    parts.stone.push(loft(regular(8), [[below, 0.4], [0.11, 0.4], [0.14, 0.37], [0.14, 0.29], [0.26, 0.28], [0.29, 0.25], [0.29, 0.17], [0.44, 0.13]], TILE.stone))
    parts.wood.push(upright(turned([[h * 1.35, 0.4], [h * 1.3, 0.7], [h * 1.05, 1.1], [h, 1.5], [h * 0.92, top - 0.05], [h * 0.6, top]], TILE.wood, 14)))
  } else {
    // A mooring pile among sea-worn blocks.
    parts.stone.push(loft(regular(10), [[below, 0.38], [0.08, 0.38], [0.17, 0.34], [0.23, 0.24], [0.36, 0.2], [0.42, 0.14]], TILE.stone))
    parts.wood.push(upright(turned([[h * 1.25, 0.3], [h * 1.2, 0.9], [h * 1.04, 1.4], [h, 2.2], [h * 0.98, top - 0.06], [h * 0.75, top]], TILE.wood, 16)))
  }
  const round = theme.post === 'mast' || theme.post === 'pile'
  const band = (y: number, tall: number, grow: number): void => {
    const r = h * grow
    parts.iron.push(round
      ? turned([[r * 0.9, y], [r * 1.08, y + 0.004], [r * 1.08, y + tall - 0.004], [r * 0.9, y + tall]], TILE.iron, 16)
      : loft(chamfered(0.2), [[y, r * 0.9], [y + 0.004, r * 1.07], [y + tall - 0.004, r * 1.07], [y + tall, r * 0.9]], TILE.iron))
  }
  band(1.38, 0.05, 1.02)
  band(POST.board + POST.step * 5.55, 0.05, 1)
  parts.iron.push(at(loft(round ? regular(12) : chamfered(0.2), [[0, h * 0.8], [0.012, h * 1.5], [0.034, h * 1.5], [0.05, h * 0.7]], TILE.iron), 0, top - 0.01, 0))
  const lampTop = lamp(theme.topper, top + 0.035, parts)
  return {
    stone: merge(parts.stone), wood: merge(parts.wood), iron: merge(parts.iron), glow: merge(parts.glow),
    vane: vane(lampTop),
  }
}

/** Builds the lamp on `y` and gives back its own top. */
function lamp(kind: string, y: number, parts: Record<SurfaceId | 'glow', THREE.BufferGeometry[]>): number {
  const { iron, glow } = parts
  if (kind === 'brazier') {
    iron.push(turned([[0.03, y], [0.045, y + 0.05], [0.15, y + 0.1], [0.19, y + 0.19], [0.2, y + 0.2], [0.18, y + 0.2], [0.13, y + 0.13]], TILE.iron, 14))
    // Coals heaped in the bowl.
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4
      const r = i ? 0.04 + 0.009 * i : 0
      const coal = new THREE.IcosahedronGeometry(0.045 + (i % 3) * 0.008, 0)
      coal.rotateX(i * 1.3).rotateY(i * 0.7)
      glow.push(at(coal, Math.sin(a) * r, y + 0.235 - r * 0.3, Math.cos(a) * r))
    }
    // Two hoops over it carry the vane.
    for (const turn of [0, Math.PI / 2]) {
      const hoop = new THREE.TorusGeometry(0.185, 0.009, 6, 16, Math.PI)
      const flat = hoop.toNonIndexed()
      hoop.dispose()
      iron.push(at(flat.rotateY(turn), 0, y + 0.19, 0))
    }
    return y + 0.38
  }
  const sides = kind === 'lantern' ? 4 : kind === 'shell-lamp' ? 8 : 6
  const r = kind === 'lantern' ? 0.12 : 0.105
  const tall = kind === 'vane-lamp' ? 0.27 : 0.22
  const ring = regular(sides)
  iron.push(loft(ring, [[y, r * 0.6], [y + 0.012, r * 1.18], [y + 0.034, r * 1.18], [y + 0.045, r]], TILE.iron))
  const y0 = y + 0.045
  glow.push(loft(ring, kind === 'shell-lamp' ? [[y0, r * 0.72], [y0 + tall * 0.45, r * 1.02], [y0 + tall, r * 0.6]] : [[y0, r * 0.86], [y0 + tall, r * 0.86]], 1, false))
  for (const [x, z] of ring) {
    const foot = [x * r, y0 - 0.01, z * r] as const
    const head = [x * r, y0 + tall + 0.01, z * r] as const
    iron.push(bar(foot, head, 0.0085, 4))
  }
  if (kind === 'lantern') iron.push(loft(ring, [[y0 + tall * 0.5 - 0.006, r * 0.98], [y0 + tall * 0.5 + 0.006, r * 0.98]], TILE.iron, false))
  const roof = y0 + tall
  iron.push(loft(ring, [[roof, r * 0.8], [roof + 0.006, r * 1.34], [roof + 0.022, r * 1.34], [roof + 0.075, r * 0.7], [roof + 0.13, r * 0.2], [roof + 0.15, r * 0.2]], TILE.iron))
  return roof + 0.15
}

/** A rod, a cross of the four winds and an arrow to the north with its letter. */
function vane(y: number): THREE.BufferGeometry {
  const up = y + 0.3
  const parts = [
    bar([0, y - 0.03, 0], [0, up + 0.07, 0], 0.009),
    at(new THREE.SphereGeometry(0.02, 8, 6).toNonIndexed(), 0, up + 0.08, 0),
    bar([-0.13, y + 0.09, 0], [0.13, y + 0.09, 0], 0.006),
    bar([0, y + 0.09, -0.13], [0, y + 0.09, 0.13], 0.006),
    plate([[-0.3, 0.06], [-0.2, 0], [-0.3, -0.06], [-0.24, -0.06], [-0.13, -0.008], [0.2, -0.008], [0.18, -0.05], [0.33, 0], [0.18, 0.05], [0.2, 0.008], [-0.13, 0.008], [-0.24, 0.06]], 0.008).translate(0, up, 0),
    // The N at the cross's north end.
    plate([[0.14, 0], [0.155, 0], [0.155, 0.058], [0.19, 0], [0.205, 0], [0.205, 0.085], [0.19, 0.085], [0.19, 0.027], [0.155, 0.085], [0.14, 0.085]], 0.01).translate(0, y + 0.048, 0),
  ]
  return merge(parts)
}

/** One pointing board, its fixing at the origin and its point along +x; `cell` is its name's strip on the sheet. */
export function boardShape(cell: number, length: number): THREE.BufferGeometry {
  const { height: h, thick } = POST
  const start = -0.13
  const tip = length * BOARD_ENDS.point
  const s = new THREE.Shape()
  s.moveTo(start, -h / 2)
  s.lineTo(length - tip, -h / 2)
  s.lineTo(length, 0)
  s.lineTo(length - tip, h / 2)
  s.lineTo(start, h / 2)
  s.lineTo(start + 0.045, 0)
  s.closePath()
  const e = 0.008
  const g = new THREE.ExtrudeGeometry(s, { depth: thick - e * 2, bevelEnabled: true, bevelThickness: e, bevelSize: e, bevelOffset: -e, bevelSegments: 1 })
  g.translate(0, 0, e - thick / 2)
  // The name reads from the left on both sides: the back takes its strip the other way round.
  const strip = sheetCell(cell)
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const uv = g.getAttribute('uv')
  const inset = 0.03
  for (let i = 0; i < p.count; i++) {
    const along = Math.min(1, Math.max(0, (p.getX(i) - start) / (length - start)))
    const back = n.getZ(i) < -0.4
    // On the back the strip is mirrored about its lettering's own middle, not the board's.
    const mid = BOARD_ENDS.fixing + (1 - BOARD_ENDS.fixing - BOARD_ENDS.point) / 2
    const u = Math.min(0.995, Math.max(0.005, back ? 2 * mid - along : along))
    const v = Math.min(1 - inset, Math.max(inset, p.getY(i) / h + 0.5))
    // Strips are counted from the canvas's top, texture rows from the bottom.
    uv.setXY(i, strip.u + u * strip.w, 1 - strip.v - strip.h + v * strip.h)
  }
  return g.index ? g.toNonIndexed() : g
}

/** The two iron nails that hold a board, as one shape at the origin, facing +z. */
export function nailShape(): THREE.BufferGeometry {
  const nail = (y: number): THREE.BufferGeometry =>
    turned([[0.017, 0], [0.013, 0.009], [0, 0.012]], TILE.iron, 7).rotateX(Math.PI / 2).translate(0, y, POST.thick / 2 - 0.001)
  return merge([nail(0.055), nail(-0.055)])
}
