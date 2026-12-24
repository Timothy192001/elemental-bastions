// The court itself: walls laid stone by stone, the Trophy Hall's colonnade and roof, the four factions' showcases, the
// War Table's joinery and the furniture. Everything goes into a `Builder`; war-room.ts makes meshes of it.
import * as THREE from 'three'
import { BANNER_RATIO, bannerUv } from './materials.ts'
import { CRESTS } from './crest.ts'
import type { FactionId } from '../../core/index.ts'
import { COURT, FURNITURE, type WarRoomLayout } from './layout.ts'
import { bar, block, hoop, part, pose, relief, rope, sheet, turn, turned, type Builder, type MatId, type Part } from './shapes.ts'
import { WAR_ROOM_THEMES, type WarRoomTheme } from './theme.ts'

const BONE = 0xe9dcc0
const IRON = 0x4b4a4d
const COAL = 0xff6a22

/** A faction's crest in metal, `r` high and wide to each side, standing out from the plane it is put on. */
export function crest(b: Builder, f: FactionId, r: number, hex: number, at: THREE.Matrix4, mat: MatId = 'metal'): void {
  for (const l of CRESTS[f]) {
    b.add(mat, relief(l.points.map(([x, y]) => [x * r, y * r] as const), l.closed, r * 0.115, r * 0.07), hex, at, 0.02)
  }
}

/** Turns a sheet's face to the other side. */
function flip(g: THREE.BufferGeometry): void {
  const index = g.getIndex()!
  for (let i = 0; i < index.count; i += 3) { const x = index.getX(i); index.setX(i, index.getX(i + 1)); index.setX(i + 1, x) }
  g.computeVertexNormals()
}

/** A hung banner of a faction, by the middle of its top edge; it looks along +z of `at`. */
function banner(b: Builder, f: FactionId, variant: number, width: number, at: THREE.Matrix4, wind: number): void {
  const tall = width * BANNER_RATIO, phase = b.rng() * 6
  const g = sheet(10, 18, (s, t) => {
    const x = (s - 0.5) * width * (1 - 0.05 * t)
    // two tails at the foot
    const y = -t * (tall - width * 0.24 * (1 - Math.abs(2 * s - 1)) * t)
    return [x, y, 0.03 + Math.sin(s * Math.PI * 3 + phase) * 0.038 * Math.min(1, t * 2.2) * width]
  }, [width, tall], (_, t) => wind * t * t)
  flip(g)
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ...bannerUv(f, variant, uv.getX(i) / width, uv.getY(i) / tall))
  const th = WAR_ROOM_THEMES[f]
  b.add('banner', g, 0xffffff, at, 0.03)
  const rod = at.clone().multiply(pose(0, 0.02, 0.03))
  b.add('wood', bar([-width * 0.6, 0, 0], [width * 0.6, 0, 0], 0.028), th.wood, rod)
  for (const s of [-1, 1]) b.add('metal', turned([[0, -0.05], [0.045, -0.02], [0.05, 0.03], [0.02, 0.07], [0, 0.11]], 8).rotateZ(-s * Math.PI / 2).translate(s * width * 0.6, 0, 0), th.metal, rod)
}

/** A wall of hewn blocks in broken bond along x, its foot's middle at the origin, `t` thick. */
function masonry(b: Builder, length: number, height: number, t: number, hex: number, course = 0.46, long = 0.95): void {
  const rows = Math.max(1, Math.round(height / course)), h = height / rows
  for (let r = 0; r < rows; r++) {
    let x = -length / 2 - (r % 2 ? long * 0.5 : 0)
    while (x < length / 2 - 0.01) {
      const w = long * b.between(0.78, 1.22)
      let x0 = Math.max(x, -length / 2), x1 = Math.min(x + w, length / 2)
      if (length / 2 - x1 < 0.22) x1 = length / 2
      if (x1 - x0 < 0.2) x0 = Math.max(-length / 2, x1 - 0.2)
      b.add('stone', block(x1 - x0 - 0.012, h - 0.012, t + b.between(-0.022, 0.022), { bevel: 0.022, grain: 1, rng: b.rng }), hex, pose((x0 + x1) / 2, (r + 0.5) * h, 0), 0.13)
      x = x1
    }
  }
}

function columnParts(th: WarRoomTheme): Part[] {
  const H = COURT.columnH, out: Part[] = []
  const add = (mat: MatId, g: THREE.BufferGeometry, hex: number, y = 0): void => { out.push(part(mat, g, hex, pose(0, y, 0))) }
  add('stone', block(0.92, 0.2, 0.92, { bevel: 0.03 }), th.trim, 0.1)
  add('stone', block(0.98, 0.18, 0.98, { bevel: 0.03 }), th.trim, H - 0.09)
  if (th.order === 'pier') {
    // square drums, each stepped in from the one below
    const n = 7, h = (H - 0.38) / n
    for (let i = 0; i < n; i++) { const w = 0.68 - i * 0.016; add('stone', block(w, h - 0.012, w, { bevel: 0.035 }), th.column, 0.2 + (i + 0.5) * h) }
    add('stone', block(0.8, 0.2, 0.8, { bevel: 0.05 }), th.trim, H - 0.28)
  } else if (th.order === 'basalt') {
    add('stone', facet(turned([[0, 0.2], [0.41, 0.2], [0.42, 0.28], [0.35, 0.42], [0.325, H - 0.62], [0.33, H - 0.45], [0.43, H - 0.2], [0, H - 0.18]], 6)), th.column)
    for (const y of [0.75, H / 2, H - 0.72]) add('metal', facet(turned([[0.33, y - 0.07], [0.37, y - 0.06], [0.37, y + 0.06], [0.33, y + 0.07]], 6)), IRON)
  } else if (th.order === 'slender') {
    add('stone', turned([[0, 0.2], [0.37, 0.2], [0.39, 0.25], [0.37, 0.31], [0.29, 0.36], [0.255, 0.5], [0.262, H * 0.36], [0.215, H - 0.62], [0.24, H - 0.58], [0.24, H - 0.53], [0.22, H - 0.5], [0.31, H - 0.3], [0.41, H - 0.18], [0, H - 0.18]], 20), th.column)
    add('metal', hoop(0.262, 0.018, 6, 22), th.metal, H - 0.555)
  } else {
    // sixteen flutes cut into a round shaft
    const g = turned([[0.31, 0.42], [0.318, H * 0.35], [0.27, H - 0.62]], 48)
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), k = 1 - 0.075 * Math.abs(Math.sin(Math.atan2(z, x) * 8)) ** 0.6
      p.setXYZ(i, x * k, p.getY(i), z * k)
    }
    g.computeVertexNormals()
    add('stone', g, th.column)
    add('stone', turned([[0.38, 0.2], [0.41, 0.25], [0.39, 0.31], [0.34, 0.34], [0.35, 0.38], [0.31, 0.43]], 24), th.column)
    add('stone', turned([[0.27, H - 0.63], [0.31, H - 0.59], [0.28, H - 0.55], [0.33, H - 0.38], [0.44, H - 0.18], [0, H - 0.18]], 24), th.column)
  }
  return out
}

/** Flat faces where a turned shape has few sides. */
function facet(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = g.getIndex() ? g.toNonIndexed() : g
  flat.computeVertexNormals()
  flat.setIndex(Array.from({ length: flat.getAttribute('position').count }, (_, i) => i))
  return flat
}

function pedestalParts(th: WarRoomTheme): Part[] {
  // (one metre high; each place stretches it a little)
  return [
    part('stone', block(0.78, 0.13, 0.78, { bevel: 0.025 }), th.trim, pose(0, 0.065, 0)),
    part('stone', block(0.66, 0.08, 0.66, { bevel: 0.03 }), th.column, pose(0, 0.165, 0)),
    part('stone', block(0.54, 0.62, 0.54, { bevel: 0.03 }), th.column, pose(0, 0.51, 0)),
    part('stone', block(0.62, 0.07, 0.62, { bevel: 0.025 }), th.column, pose(0, 0.85, 0)),
    part('stone', block(0.72, 0.12, 0.72, { bevel: 0.03 }), th.trim, pose(0, 0.94, 0)),
    part('metal', block(0.36, 0.24, 0.02, { bevel: 0.009 }), th.metal, pose(0, 0.52, 0.276)),
  ]
}

/** Where a brazier's coals lie. */
export const COALS = 1.06
function brazierParts(th: WarRoomTheme): Part[] {
  const out: Part[] = [
    part('metal', turned([[0.05, 0.84], [0.2, 0.87], [0.34, 0.96], [0.4, 1.1], [0.43, 1.12], [0.42, 1.14], [0.38, 1.12], [0.32, 1], [0, 0.94]], 20), IRON),
    part('metal', hoop(0.42, 0.018, 6, 24), th.metal, pose(0, 1.13, 0)),
    part('metal', hoop(0.2, 0.012, 5, 18), IRON, pose(0, 0.42, 0)),
  ]
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
    out.push(part('metal', rope([[c * 0.33, 0.95, s * 0.33], [c * 0.2, 0.62, s * 0.2], [c * 0.2, 0.35, s * 0.2], [c * 0.34, 0.04, s * 0.34], [c * 0.4, 0.02, s * 0.4]], 0.024, 12, 6), IRON))
  }
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4, r = 0.09 * Math.sqrt(i)
    out.push(part('glow', facet(new THREE.IcosahedronGeometry(0.085, 0)), i % 3 ? COAL : 0x8a2408, pose(Math.cos(a) * r, COALS - r * 0.12 + (i % 2) * 0.02, Math.sin(a) * r, turn(a, i, 0))))
  }
  return out
}

function hall(b: Builder, th: WarRoomTheme, l: WarRoomLayout): void {
  const { halfX: X, wallZ, columnZ, columnH: H, back } = COURT
  // back wall on a plinth, with a string course at the capitals' height
  b.within(pose(0, 0, wallZ - 0.3), () => {
    masonry(b, X * 2, 5.7, 0.56, th.wall)
    for (const [y, h, d] of [[0.2, 0.4, 0.74], [H + 0.1, 0.16, 0.7]] as const) {
      for (let i = 0; i < 8; i++) b.add('stone', block(X / 4 - 0.01, h, d, { bevel: 0.03, grain: 0, rng: b.rng }), th.trim, pose(-X + (i + 0.5) * X / 4, y, 0))
    }
  })
  // its short side walls
  for (const s of [-1, 1]) b.within(pose(s * (X - 0.24), 0, (columnZ + back) / 2, turn(0, Math.PI / 2, 0)), () => masonry(b, columnZ - back + 0.5, H, 0.46, th.wall))
  // and the gable over each, stepped up under the roof
  for (const s of [-1, 1]) for (let r = 0; r < 4; r++) {
    const y = H + r * 0.42, top = y + 0.42
    const z = r === 0 ? columnZ - 0.34 : columnZ + 0.75 - ((top - H - 0.5) / (6.1 - H - 0.62)) * (columnZ + 0.9 - back)
    if (z - back > 0.3) b.within(pose(s * (X - 0.24), y, (z + back) / 2, turn(0, Math.PI / 2, 0)), () => masonry(b, z - back, 0.42, 0.44, th.wall))
  }
  for (const c of l.columns) b.prop('column', () => columnParts(th), pose(c.x, 0, c.z))
  // architrave, a row of dentils, cornice
  const run = (y: number, h: number, d: number, hex: number, z = columnZ): void => {
    for (let i = 0; i < 6; i++) b.add('stone', block(X / 3 - 0.008, h, d, { bevel: 0.025, grain: 0, rng: b.rng }), hex, pose(-X + (i + 0.5) * X / 3, y, z))
  }
  run(H + 0.19, 0.38, 0.66, th.wall)
  run(H + 0.53, 0.12, 1.0, th.trim)
  for (let i = 0; i < 48; i++) b.add('stone', block(0.2, 0.13, 0.14, { bevel: 0.012 }), th.wall, pose(-X + 0.2 + i * ((X * 2 - 0.4) / 47), H + 0.42, columnZ + 0.4))
  // rafters under a roof of half-round tiles, falling to the front
  const z0 = columnZ + 0.75, z1 = back - 0.15, y0 = H + 0.62, y1 = 6.1
  const slope = Math.atan2(y1 - y0, z0 - z1), length = Math.hypot(y1 - y0, z0 - z1)
  for (let i = 0; i < 13; i++) b.add('wood', block(0.14, 0.17, length, { bevel: 0.012, grain: 2, rng: b.rng }), th.wood, pose(-X + 0.4 + i * ((X * 2 - 0.8) / 12), (y0 + y1) / 2 - 0.1, (z0 + z1) / 2, turn(slope, 0, 0)))
  b.add('wood', block(X * 2 + 0.3, 0.05, length, { bevel: 0, grain: 0, rng: b.rng }), th.wood, pose(0, (y0 + y1) / 2, (z0 + z1) / 2, turn(slope, 0, 0)))
  const courses = 9, ribs = 58, wide = X * 2 + 0.4
  for (let c = 0; c < courses; c++) {
    const from = c / courses, to = Math.min(1, (c + 1.12) / courses)
    // every course starts a finger above the one it lies on
    const g = sheet(ribs * 6, 1, (s, t) => {
      const k = from + (to - from) * (1 - t)
      const wave = Math.abs(Math.sin(s * ribs * Math.PI)) ** 0.7
      return [(s - 0.5) * wide, y0 + (y1 - y0) * k + 0.05 + wave * 0.085 + 0.035 * t, z0 + (z1 - z0) * k]
    }, [wide, length / courses], () => 0, b.rng())
    g.deleteAttribute('aLoose')
    flip(g)
    b.add('stone', g, th.roof, undefined, 0.16)
  }
  b.add('stone', bar([-X - 0.2, y1 + 0.14, z1 + 0.1], [X + 0.2, y1 + 0.14, z1 + 0.1], 0.15, 0.15, 10), th.trim)
  // the crest over the middle place, in bronze on a round of trim stone
  const tondo = pose(0, 3.28, wallZ + 0.02)
  b.add('stone', turned([[0, 0], [1.02, 0], [1.04, 0.05], [1, 0.12], [0.93, 0.13], [0.9, 0.08], [0, 0.08]], 40).rotateX(Math.PI / 2), th.trim, tondo)
  b.add('metal', new THREE.TorusGeometry(0.965, 0.022, 6, 48), th.metal, tondo.clone().multiply(pose(0, 0, 0.13)))
  crest(b, l.faction, 0.78, th.metal, tondo.clone().multiply(pose(0, 0, 0.08)))
  for (const x of [-7.95, -5.85, -3.5, 3.5, 5.85, 7.95]) banner(b, l.faction, l.variant.banner, 0.94, pose(x, H - 0.12, wallZ + 0.06), 0.35)
  for (const p of l.pedestals) {
    b.prop('pedestal', () => pedestalParts(th), new THREE.Matrix4().compose(new THREE.Vector3(p.x, 0, p.z), new THREE.Quaternion(), new THREE.Vector3(1, p.h, 1)))
  }
  // its place on the ladder, in studs
  l.pedestals.forEach((p, i) => {
    for (let k = 0; k <= i; k++) {
      const row = k < 4 ? 0 : 1, inRow = row ? i - 3 : Math.min(4, i + 1), n = row ? k - 4 : k
      b.add('metal', turned([[0.021, 0], [0.019, 0.008], [0, 0.013]], 8).rotateX(Math.PI / 2), BONE, pose(p.x + (n - (inRow - 1) / 2) * 0.068, p.h * 0.52 + (i > 3 ? (row ? -0.038 : 0.038) : 0), p.z + 0.286))
    }
  })
}

function lowWalls(b: Builder, th: WarRoomTheme, l: WarRoomLayout): void {
  const { halfX: X, front, gateHalf, lowWall: h, columnZ } = COURT
  const cap = (length: number): void => {
    const n = Math.max(1, Math.round(length / 1.3))
    for (let i = 0; i < n; i++) b.add('stone', block(length / n - 0.01, 0.13, 0.52, { bevel: 0.035, grain: 0, rng: b.rng }), th.trim, pose(-length / 2 + (i + 0.5) * length / n, h - 0.065, 0))
  }
  const side = front - columnZ - 0.5
  for (const s of [-1, 1]) {
    b.within(pose(s * (X - 0.22), 0, columnZ + 0.5 + side / 2, turn(0, Math.PI / 2, 0)), () => { masonry(b, side, h - 0.13, 0.36, th.wall, 0.3, 0.7); cap(side) })
    const wing = X - gateHalf - 0.6
    b.within(pose(s * (gateHalf + 0.6 + wing / 2), 0, front - 0.22), () => { masonry(b, wing, h - 0.13, 0.36, th.wall, 0.3, 0.7); cap(wing) })
    // a gate pier with the faction's banner on a mast
    b.within(pose(s * (gateHalf + 0.3), 0, front - 0.3), () => {
      b.add('stone', block(0.86, 0.24, 0.86, { bevel: 0.035 }), th.trim, pose(0, 0.12, 0))
      for (let i = 0; i < 4; i++) b.add('stone', block(0.68 - i * 0.012, 0.4, 0.68 - i * 0.012, { bevel: 0.035, rng: b.rng }), th.column, pose(0, 0.44 + i * 0.405, 0), 0.1)
      b.add('stone', block(0.86, 0.16, 0.86, { bevel: 0.04 }), th.trim, pose(0, 1.94, 0))
      b.add('metal', turned([[0.13, 2.02], [0.13, 2.1], [0.07, 2.2], [0.05, 2.3]], 12), th.metal)
      b.add('wood', bar([0, 2.05, 0], [0, 5.3, 0], 0.05, 0.036, 10), th.wood)
      b.add('metal', turned([[0.036, 5.28], [0.075, 5.33], [0.05, 5.4], [0.03, 5.44], [0.06, 5.52], [0, 5.78]], 10), th.metal)
      banner(b, l.faction, l.variant.banner, 0.98, pose(0, 5.14, 0.05), 1)
      crest(b, l.faction, 0.21, th.metal, pose(0, 1.32, 0.332))
    })
  }
}

/** A slab with a faction's crest and banner, and on the plinth before it what that faction is made of. */
function showcase(b: Builder, own: WarRoomTheme, f: FactionId, mine: boolean, variant: number): void {
  const th = WAR_ROOM_THEMES[f]
  b.add('stone', block(2, 0.2, 1.42, { bevel: 0.035, rng: b.rng }), own.trim, pose(0, 0.1, 0))
  b.add('stone', block(1.72, 0.18, 0.62, { bevel: 0.035, rng: b.rng }), own.trim, pose(0, 0.29, -0.32))
  for (let i = 0; i < 4; i++) b.add('stone', block(1.5 - i * 0.03, 0.72, 0.42 - i * 0.01, { bevel: 0.03, rng: b.rng }), th.wall, pose(0, 0.74 + i * 0.728, -0.34), 0.09)
  b.add('stone', block(1.62, 0.16, 0.56, { bevel: 0.04 }), own.trim, pose(0, 3.37, -0.34))
  b.add('stone', block(1.3, 0.13, 0.44, { bevel: 0.04 }), own.trim, pose(0, 3.51, -0.34))
  banner(b, f, variant, 1.06, pose(0, 3.2, -0.1), 0.45)
  b.add('metal', new THREE.TorusGeometry(0.27, 0.02, 6, 32), mine ? 0xd9ac55 : th.metal, pose(0, 3.72, -0.34))
  crest(b, f, 0.2, mine ? 0xd9ac55 : th.metal, pose(0, 3.72, -0.35))
  // the plinth in front
  b.within(pose(0, 0.2, 0.36), () => {
    b.add('stone', turned([[0, 0], [0.36, 0], [0.37, 0.05], [0.3, 0.1], [0.27, 0.16], [0.26, 0.4], [0.3, 0.47], [0.36, 0.5], [0.36, 0.56], [0, 0.56]], 20), own.column)
    b.within(pose(0, 0.56, 0), () => relic(b, f, th))
  })
}

function relic(b: Builder, f: FactionId, th: WarRoomTheme): void {
  const shard = (h: number, r: number, x: number, z: number, lean: number, spin: number, mat: MatId, hex: number): void => {
    b.add(mat, facet(turned([[0, -0.05], [r, 0], [r * 1.04, h * 0.62], [0, h]], 6)), hex, pose(x, 0, z, turn(Math.sin(spin) * lean, spin, Math.cos(spin) * lean)), 0.1)
  }
  if (f === 'stone') {
    // a split geode: rough rock, green crystal inside
    shard(0.5, 0.13, 0, -0.02, 0.05, 0.4, 'gem', 0x6fbf5a)
    shard(0.36, 0.09, 0.12, 0.04, 0.4, 0.2, 'gem', 0x8dd873)
    shard(0.32, 0.085, -0.12, 0.05, 0.42, 2.9, 'gem', 0x5ea84e)
    shard(0.24, 0.07, 0.02, 0.14, 0.4, 4.8, 'gem', 0x9be384)
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.2, r = 0.2
      b.add('stone', facet(new THREE.IcosahedronGeometry(0.085, 0)), th.trim, pose(Math.cos(a) * r, 0.03, Math.sin(a) * r, turn(a * 3, a, a * 2)), 0.2)
    }
  } else if (f === 'flame') {
    b.add('metal', turned([[0, 0], [0.12, 0.01], [0.1, 0.05], [0.13, 0.09], [0.27, 0.17], [0.31, 0.25], [0.28, 0.25], [0.2, 0.17], [0, 0.14]], 18), IRON)
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.075 * Math.sqrt(i); b.add('glow', facet(new THREE.IcosahedronGeometry(0.062, 0)), i % 3 ? COAL : 0x8a2408, pose(Math.cos(a) * r, 0.22, Math.sin(a) * r, turn(a, i, 0))) }
  } else if (f === 'gale') {
    // the stand of the turning rings (war-room.ts turns them)
    b.add('metal', turned([[0, 0], [0.17, 0], [0.18, 0.03], [0.06, 0.06], [0.03, 0.1], [0.045, 0.13], [0.022, 0.16]], 14), th.metal)
  } else {
    // still water in a basin, ice standing in it
    b.add('stone', turned([[0, 0], [0.15, 0], [0.16, 0.04], [0.3, 0.12], [0.36, 0.2], [0.33, 0.21], [0.27, 0.15], [0, 0.12]], 24), th.column)
    b.add('gem', turned([[0.32, 0.185], [0, 0.186]], 24), 0x3d86ad)
    b.within(pose(0, 0.12, 0), () => {
      shard(0.46, 0.085, 0.01, -0.03, 0.05, 0.3, 'gem', 0xbfe6f2)
      shard(0.32, 0.065, 0.11, 0.03, 0.28, 0.1, 'gem', 0xa6d8ea)
      shard(0.27, 0.06, -0.1, 0.04, 0.3, 3, 'gem', 0xd6f1f8)
    })
  }
}

/** Where the flames burn, in the court: the braziers' and Flame's bowl. */
export function fires(l: WarRoomLayout): { x: number; y: number; z: number; size: number }[] {
  const out = l.braziers.map((p) => ({ x: p.x, y: COALS - 0.05, z: p.z, size: 0.95 }))
  for (const s of l.showcases) if (s.faction === 'flame') out.push({ x: s.x + Math.sin(s.yaw) * 0.36, y: 0.98, z: s.z + Math.cos(s.yaw) * 0.36, size: 0.6 })
  return out
}

/** The rings over Gale's stand, one inside the other. */
export function galeRings(): THREE.BufferGeometry[] {
  return [0.25, 0.2, 0.15].map((r, i) => {
    const g = new THREE.TorusGeometry(r, 0.013, 6, 36)
    const c = new THREE.Color(WAR_ROOM_THEMES.gale.metal).multiplyScalar(1 + i * 0.12)
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.getAttribute('position').count }, () => [c.r, c.g, c.b]).flat(), 3))
    return g
  })
}

/** The War Table's carpentry; its land and pieces are tactical-table.ts. */
function table(b: Builder, th: WarRoomTheme, l: WarRoomLayout): void {
  const T = COURT.table, H = COURT.tableH
  const board = (T * 2 - 0.1) / 6
  for (let i = 0; i < 6; i++) b.add('wood', block(board - 0.006, 0.09, T * 2 - 0.1, { bevel: 0.01, grain: 2, rng: b.rng }), th.wood, pose((i - 2.5) * board, H - 0.13, 0), 0.12)
  for (let i = 0; i < 4; i++) b.within(pose(0, 0, 0, turn(0, (i * Math.PI) / 2, 0)), () => {
    // the raised rim, a rail under it, bronze at the corners, the crest in the middle of every side
    b.add('wood', block(T * 2 - 0.02, 0.17, 0.13, { bevel: 0.022, grain: 0, rng: b.rng }), th.wood, pose(0, H - 0.03, T - 0.065))
    b.add('wood', block(T * 2 - 0.5, 0.2, 0.07, { bevel: 0.012, grain: 0, rng: b.rng }), th.wood, pose(0, H - 0.28, T - 0.24))
    b.add('metal', block(T * 2 - 0.4, 0.018, 0.012, { bevel: 0 }), th.metal, pose(0, H - 0.2, T - 0.2))
    b.add('metal', block(0.3, 0.19, 0.022, { bevel: 0.008 }), th.metal, pose(T - 0.15, H - 0.03, T + 0.004))
    b.add('metal', block(0.022, 0.19, 0.3, { bevel: 0.008 }), th.metal, pose(T + 0.004, H - 0.03, T - 0.15))
    b.add('metal', block(0.3, 0.02, 0.3, { bevel: 0.008 }), th.metal, pose(T - 0.146, H + 0.058, T - 0.146))
    for (const [x, y] of [[-0.09, 0.05], [0.09, 0.05], [-0.09, -0.05], [0.09, -0.05]]) b.add('metal', turned([[0.016, 0], [0.013, 0.01], [0, 0.014]], 8).rotateX(Math.PI / 2), BONE, pose(T - 0.15 + x, H - 0.03 + y, T + 0.015))
    crest(b, l.faction, 0.095, th.metal, pose(0, H - 0.29, T - 0.205))
    // the leg at this corner
    b.within(pose(T - 0.36, 0, T - 0.36), () => {
      if (l.variant.legs === 0) {
        b.add('wood', turned([[0, 0], [0.13, 0], [0.15, 0.05], [0.12, 0.1], [0.09, 0.14], [0.14, 0.27], [0.15, 0.36], [0.1, 0.48], [0.085, 0.52], [0.12, 0.55], [0.12, 0.6], [0.1, H - 0.17]], 16), th.wood)
      } else {
        b.add('wood', block(0.3, 0.1, 0.3, { bevel: 0.02, rng: b.rng }), th.wood, pose(0, 0.05, 0))
        b.add('wood', block(0.2, H - 0.26, 0.2, { bevel: 0.035, grain: 1, rng: b.rng }), th.wood, pose(0, 0.1 + (H - 0.26) / 2, 0))
        for (const y of [0.16, 0.6]) b.add('metal', block(0.215, 0.035, 0.215, { bevel: 0.006 }), th.metal, pose(0, y, 0))
      }
    })
    b.add('wood', block((T - 0.36) * 2, 0.09, 0.09, { bevel: 0.015, grain: 0, rng: b.rng }), th.wood, pose(0, 0.2, T - 0.36))
  })
  // stone foot in the middle: the slab of land is heavy
  b.add('stone', block(1.5, 0.12, 1.5, { bevel: 0.03, rng: b.rng }), th.trim, pose(0, 0.06, 0))
  b.add('stone', block(1.05, H - 0.3, 1.05, { bevel: 0.04, rng: b.rng }), th.column, pose(0, 0.12 + (H - 0.3) / 2, 0))
}

function furniture(b: Builder, th: WarRoomTheme, l: WarRoomLayout): void {
  for (const f of l.furniture) b.within(pose(f.x, 0, f.z, turn(0, f.yaw, 0)), () => {
    const [hx, hz] = FURNITURE[f.kind]
    if (f.kind === 'bench') {
      b.add('stone', block(hx * 2, 0.11, hz * 2, { bevel: 0.03, grain: 0, rng: b.rng }), th.column, pose(0, 0.46, 0))
      for (const s of [-1, 1]) b.add('stone', block(0.2, 0.4, hz * 1.6, { bevel: 0.03, rng: b.rng }), th.trim, pose(s * (hx - 0.3), 0.2, 0))
    } else if (f.kind === 'maps') {
      // a chest of flat drawers, rolled maps on top
      b.add('wood', block(hx * 2, 0.07, hz * 2, { bevel: 0.012, grain: 0, rng: b.rng }), th.wood, pose(0, 0.95, 0))
      b.add('wood', block(hx * 2 - 0.1, 0.84, hz * 2 - 0.12, { bevel: 0.012, grain: 0, rng: b.rng }), th.wood, pose(0, 0.5, -0.02))
      for (let r = 0; r < 4; r++) for (const s of [-1, 1]) {
        b.add('wood', block(hx - 0.1, 0.175, 0.03, { bevel: 0.01, grain: 0, rng: b.rng }), th.wood, pose(s * (hx / 2 - 0.03), 0.2 + r * 0.196, hz - 0.075), 0.16)
        b.add('metal', new THREE.TorusGeometry(0.032, 0.007, 5, 12, Math.PI).rotateZ(Math.PI), th.metal, pose(s * (hx / 2 - 0.03), 0.205 + r * 0.196, hz - 0.052))
      }
      for (let i = 0; i < 6; i++) {
        const w = b.between(0.5, 0.95), y = i < 4 ? 1.025 : 1.095, z = i < 4 ? -0.2 + i * 0.1 : -0.12 + (i - 4) * 0.11
        const at = pose(b.between(-0.3, 0.3), y, z, turn(0, b.between(-0.12, 0.12), 0))
        b.add('wood', bar([-w / 2, 0, 0], [w / 2, 0, 0], 0.041, 0.041, 10), BONE, at, 0.1)
        b.add('wood', bar([-0.025, 0, 0], [0.025, 0, 0], 0.044, 0.044, 10), th.cloth, at)
      }
    } else {
      // spears and shields for the guard
      for (const y of [0.42, 1.12]) b.add('wood', block(hx * 2, 0.1, 0.09, { bevel: 0.012, grain: 0, rng: b.rng }), th.wood, pose(0, y, -0.12))
      for (const s of [-1, 1]) {
        b.add('wood', block(0.11, 1.2, 0.13, { bevel: 0.015, grain: 1, rng: b.rng }), th.wood, pose(s * (hx - 0.07), 0.6, -0.12))
        b.add('wood', block(0.15, 0.09, hz * 2, { bevel: 0.015, grain: 2, rng: b.rng }), th.wood, pose(s * (hx - 0.07), 0.045, 0))
      }
      for (let i = 0; i < 6; i++) b.within(pose(-0.75 + i * 0.3, 0.02, 0.06, turn(-0.1, 0, b.between(-0.02, 0.02))), () => {
        b.add('wood', bar([0, 0, 0], [0, 2.02, 0], 0.017, 0.015, 7), th.wood)
        b.add('metal', facet(turned([[0.018, 1.98], [0.02, 2.05], [0.045, 2.12], [0, 2.38]], 4).scale(1, 1, 0.4)), 0xaab0b4)
        b.add('banner', cord(), 0xffffff)
      })
      for (const s of [-1, 1]) b.within(pose(s * 0.42, 0.66, 0.16, turn(-0.13, 0, 0)), () => {
        b.add('wood', turned([[0.33, 0], [0.32, 0.03], [0.18, 0.07], [0, 0.085]], 24).rotateX(Math.PI / 2), th.cloth)
        b.add('metal', new THREE.TorusGeometry(0.325, 0.018, 6, 32), th.metal, pose(0, 0, 0.012))
        crest(b, l.faction, 0.17, th.metal, pose(0, 0, 0.065))
      })
    }
  })
  function cord(): THREE.BufferGeometry {
    // a binding of the faction's cloth under the spearhead (a corner of its banner's field)
    const g = turned([[0.024, 1.86], [0.028, 1.9], [0.024, 1.96]], 7)
    const uv = g.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ...bannerUv(l.faction, 0, 0.2, 0.09))
    return g
  }
}

/** Inlays round the War Table, laid flush: rings of trim stone and bronze that the mind reads as its place. */
function inlay(b: Builder, th: WarRoomTheme, l: WarRoomLayout): void {
  const ring = (r0: number, r1: number, y: number, sides: number, mat: MatId, hex: number): void => {
    const g = new THREE.RingGeometry(r0, r1, sides, 1, sides === 8 ? Math.PI / 8 : 0).rotateX(-Math.PI / 2)
    const p = g.getAttribute('position'), uv = g.getAttribute('uv')
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i))
    b.add(mat, g, hex, pose(0, y, 0), 0.02)
  }
  // (0.66 of its tone is what the ground's dirt leaves of it)
  const sides = l.variant.ring === 0 ? 8 : 64
  ring(2.95, 3.55, 0.02, sides, 'stone', lighter(th.trim))
  ring(2.9, 2.95, 0.024, sides, 'metal', lighter(th.metal))
  ring(3.55, 3.6, 0.024, sides, 'metal', lighter(th.metal))
  const marks = l.variant.ring === 2 ? 24 : 16
  for (let i = 0; i < marks; i++) {
    const a = (i / marks) * Math.PI * 2, r = 3.25 * (sides === 8 && i % 2 ? 0.985 : 1)
    const long = i % (marks / 8) === 0
    b.add('metal', block(long ? 0.09 : 0.05, 0.012, long ? 0.36 : 0.18, { bevel: 0 }), lighter(th.metal), pose(Math.sin(a) * r, 0.021, Math.cos(a) * r, turn(0, a, 0)))
  }
  // the way in, edged in the same stone
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.add('stone', block(0.26, 0.05, 1.12, { bevel: 0.012, grain: 2, rng: b.rng }), lighter(th.trim), pose(s * 1.9, 0.003, 4.35 + i * 1.13))
}
const lighter = (hex: number): number => new THREE.Color(hex).multiplyScalar(1.35).getHex()

export function buildCourt(b: Builder, l: WarRoomLayout): void {
  const th = WAR_ROOM_THEMES[l.faction]
  hall(b, th, l)
  lowWalls(b, th, l)
  l.showcases.forEach((s, i) => b.within(pose(s.x, 0, s.z, turn(0, s.yaw, 0)), () => showcase(b, th, s.faction, i === 0, l.variant.banner)))
  for (const p of l.braziers) b.prop('brazier', () => brazierParts(th), pose(p.x, 0, p.z, turn(0, p.x, 0)))
  table(b, th, l)
  furniture(b, th, l)
  inlay(b, th, l)
}

/** The court's floor, a point every half metre so that lamplight has something to fall on. */
export function courtFloor(): THREE.BufferGeometry {
  const { halfX, front, back } = COURT
  const w = halfX * 2, d = front - back
  const g = new THREE.PlaneGeometry(w, d, Math.round(w), Math.round(d)).rotateX(-Math.PI / 2).translate(0, 0, (front + back) / 2)
  const p = g.getAttribute('position'), uv = g.getAttribute('uv')
  const colors = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i)
    uv.setXY(i, x / 4.4, z / 4.4)
    // swept in the middle, darker along the walls
    const off = Math.min(halfX - Math.abs(x), front - z, z - back)
    colors.fill(0.74 + 0.26 * Math.min(1, off / 1.6), i * 3, i * 3 + 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return g
}
