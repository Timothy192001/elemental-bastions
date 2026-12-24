// War banners on their standards, street pennants on their poles, buntings on their ropes. One cloth mesh and one mesh
// of poles, bars, cords and finials, however many copies stand about.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import type { PolyCollider } from '../../walker/collide.ts'
import { Parts, emblemGeometry, loft, plan, pose, rod, tube, turned, type Finish } from './shapes.ts'
import { copies, landmark, openKit, type Kit, type Landmark, type ThemeInput } from './kit.ts'
import type { ClothKind } from './textures.ts'
import { themeRng, type Placement } from './theme.ts'

export type BannerKind = ClothKind

export interface BannerOptions {
  kind?: BannerKind
  /** Where the copies stand; one at the origin when left out. A bunting's middle; it runs along its own x. */
  placements?: readonly Placement[]
  /** Bunting: metres from end to end (at least 2). */
  span?: number
  /** Bunting: how high its ends are tied (m). */
  height?: number
  /** Bunting: with posts of its own (yes), or tied to something that stands there already. */
  posts?: boolean
}

export interface FactionBanner extends Landmark {
  readonly kind: BannerKind
  readonly colliders: readonly PolyCollider[]
}

export const BANNER = {
  war: { width: 1.5, length: 3.1, top: 4.55 },
  pennant: { width: 0.72, length: 3.4, top: 4.85 },
  bunting: { width: 0.46, length: 0.62, step: 0.7, sag: 0.075, span: 8, height: 4.5 },
} as const

/** How long the cloth is at `u` (0..1 across), as a share of its full length: each faction cuts its hem its own way. */
export function hemAt(faction: FactionId, kind: BannerKind, u: number): number {
  const c = Math.abs(u - 0.5) * 2
  if (kind === 'bunting') return 1 - 0.34 * c
  if (kind === 'pennant') {
    if (faction === 'flame') return 0.88 + 0.12 * u
    if (faction === 'gale') return 1 - 0.14 * u
    if (faction === 'tide') return 0.94 + 0.06 * Math.cos(u * Math.PI)
    return 1
  }
  if (faction === 'stone') return c < 0.375 ? 1 : 0.88
  if (faction === 'flame') return 0.8 + 0.2 * c
  if (faction === 'gale') return 1 - 0.24 * c
  return 0.9 + 0.1 * Math.abs(Math.cos(u * Math.PI * 1.5))
}

class ClothSheet {
  private readonly pos: number[] = []
  private readonly uv: number[] = []
  private readonly cloth: number[] = []
  private readonly index: number[] = []

  /** A piece hanging from `top(u)`, its left edge at x. `cell`: which half of a bunting's picture it shows. */
  piece(faction: FactionId, kind: BannerKind, x: number, top: (u: number) => number, z: number, cols: number, rows: number, turn = 0, cell = -1): void {
    const { width, length } = BANNER[kind]
    const base = this.pos.length / 3
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const u = i / cols
        const d = (j / rows) * hemAt(faction, kind, u)
        this.pos.push(x + u * width, top(u) - d * length, z)
        this.uv.push(cell < 0 ? u : (cell + 0.004 + u * 0.992) / 2, 1 - d)
        this.cloth.push(turn + u, d, width, length)
      }
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = base + j * (cols + 1) + i
        const b = a + cols + 1
        this.index.push(a, b, b + 1, a, b + 1, a + 1)
      }
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    const n = this.pos.length / 3
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => (i % 3 === 2 ? 1 : 0)), 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('aCloth', new THREE.Float32BufferAttribute(this.cloth, 4))
    g.setIndex(this.index)
    return g
  }
}

interface Finishes { wood: Finish; metal: Finish; iron: Finish; stone: Finish; cord: Finish }

function finishes(kit: Kit): Finishes {
  const p = kit.theme.palette
  return {
    wood: { color: p.wood, rough: 0.68, grain: 0.35 },
    metal: { color: p.metal, rough: 0.34, metal: 0.9, grain: 0.06 },
    iron: { color: p.metalDark, rough: 0.5, metal: 0.75, grain: 0.15 },
    stone: { color: p.stoneDark, rough: 0.92, grain: 1 },
    cord: { color: p.thread, rough: 0.85, grain: 0.2 },
  }
}

/** The stone foot, the pole in its collar, and the emblem on top. */
function standard(parts: Parts, kit: Kit, f: Finishes, height: number, x: number, z: number, finial: number): void {
  const { faction } = kit.theme
  const sides = { stone: 4, flame: 6, gale: 8, tide: 8 }[faction]
  const low = kit.theme.detail === 'low'
  const round = low ? 6 : 9
  parts.add(loft(plan(sides, low ? 0 : 0.12), [[0.3, 0], [0.3, 0.16], [0.26, 0.2], [0.2, 0.24], [0.17, 0.46], [0.13, 0.5]]), f.stone, { x, z })
  parts.add(turned([[0.075, 0.48], [0.1, 0.5], [0.1, 0.56], [0.07, 0.6], [0.066, 0.78], [0.08, 0.8], [0.08, 0.84], [0.05, 0.87]], round), f.iron, { x, z })
  parts.add(rod([x, 0.5, z], [x, height, z], 0.052, 0.04, round), f.wood)
  for (const y of low ? [] : [height * 0.42, height * 0.7]) parts.add(turned([[0.04, y - 0.05], [0.058, y - 0.035], [0.058, y + 0.035], [0.04, y + 0.05]], round), f.iron, { x, z })
  // A plain cast point where the emblem would be too small to read.
  if (finial < 0) parts.add(turned([[0.045, height - 0.04], [0.075, height + 0.03], [0.03, height + 0.1], [0.001, height + 0.34]], round), f.metal, { x, z })
  if (finial > 0) {
    parts.add(turned([[0.045, height - 0.04], [0.07, height], [0.075, height + 0.04], [0.035, height + 0.09], [0.022, height + 0.16]], round), f.metal, { x, z })
    parts.add(emblemGeometry(faction, finial, 0.045, kit.theme.detail === 'high'), f.metal, { x, y: height + 0.14 + finial, z: z - 0.022 })
  }
}

function tassel(parts: Parts, f: Finishes, x: number, y: number, z: number): void {
  parts.add(rod([x, y, z], [x, y - 0.12, z], 0.008, 0.008, 4), f.cord)
  parts.add(turned([[0.001, y - 0.3], [0.036, y - 0.3], [0.03, y - 0.18], [0.014, y - 0.15], [0.022, y - 0.13], [0.001, y - 0.1]], 5), f.cord, { x, z })
}

/** A cast tip for a bar's end. */
function tip(parts: Parts, faction: FactionId, f: Finishes, x: number, y: number, z: number, side: number): void {
  const profile = {
    stone: [[0.05, 0], [0.062, 0.02], [0.062, 0.1], [0.04, 0.13]],
    flame: [[0.03, 0], [0.055, 0.04], [0.03, 0.1], [0.001, 0.24]],
    gale: [[0.028, 0], [0.04, 0.02], [0.018, 0.07], [0.03, 0.12], [0.001, 0.19]],
    tide: [[0.03, 0], [0.052, 0.03], [0.06, 0.07], [0.045, 0.115], [0.001, 0.135]],
  }[faction] as [number, number][]
  const g = faction === 'stone' ? loft(plan(4, 0.15), profile) : turned(profile, 8)
  parts.add(g, f.metal, new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationZ((-side * Math.PI) / 2)))
}

function war(kit: Kit, f: Finishes, sheet: ClothSheet, parts: Parts): void {
  const { faction, detail } = kit.theme
  const { width, top } = BANNER.war
  const bar = top + 0.07
  standard(parts, kit, f, top + 0.42, 0, -0.1, 0.2)
  parts.add(rod([-width / 2 - 0.12, bar, 0], [width / 2 + 0.12, bar, 0], 0.03, 0.03, 8), f.wood)
  tip(parts, faction, f, -width / 2 - 0.12, bar, 0, -1)
  tip(parts, faction, f, width / 2 + 0.12, bar, 0, 1)
  // The bracket that carries the bar, and the stays down to its ends.
  parts.add(loft(plan(4, 0.2), [[0.05, -0.07], [0.075, -0.05], [0.075, 0.05], [0.05, 0.07]], true), f.iron, { y: bar, z: -0.05 })
  for (const side of [-1, 1]) {
    parts.add(tube([[side * (width / 2 + 0.05), bar + 0.02, 0], [side * width * 0.26, bar + 0.13, -0.04], [0, top + 0.4, -0.1]], 0.009, 8, 4), f.cord)
    tassel(parts, f, side * (width / 2 + 0.06), bar - 0.02, 0.01)
  }
  // Loops of cloth over the bar.
  for (let i = 0; i < 7; i++) {
    parts.add(new THREE.CylinderGeometry(0.038, 0.038, 0.07, 8, 1, true), { color: kit.theme.palette.band, rough: 0.9, grain: 0.2 }, new THREE.Matrix4().makeTranslation((i / 6 - 0.5) * (width - 0.12), bar, 0).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)))
  }
  const cols = 16
  sheet.piece(faction, 'war', -width / 2, () => top + 0.04, 0.03, cols, detail === 'low' ? 14 : 22)
}

function pennant(kit: Kit, f: Finishes, sheet: ClothSheet, parts: Parts): void {
  const { faction, detail } = kit.theme
  const { width, length, top } = BANNER.pennant
  standard(parts, kit, f, top + 0.2, 0, 0, detail === 'high' ? 0.12 : -1)
  parts.add(rod([-0.1, top + 0.03, 0], [width + 0.1, top + 0.03, 0], 0.02, 0.016, 6), f.wood)
  tip(parts, faction, f, width + 0.1, top + 0.03, 0, 1)
  tassel(parts, f, width + 0.07, top + 0.02, 0)
  for (let i = 0; i < (detail === 'low' ? 4 : 6); i++) {
    parts.add(new THREE.TorusGeometry(0.058, 0.009, 3, 7), f.metal, pose({ x: 0.012, y: top - 0.1 - (i / (detail === 'low' ? 3 : 5)) * (length * 0.86 - 0.2), rx: Math.PI / 2 }))
  }
  sheet.piece(faction, 'pennant', 0.07, () => top, 0, detail === 'low' ? 5 : 8, detail === 'low' ? 14 : 22)
}

function bunting(kit: Kit, f: Finishes, sheet: ClothSheet, parts: Parts, span: number, height: number, posts: boolean): void {
  const { faction } = kit.theme
  const { width, step, sag } = BANNER.bunting
  const rope = (x: number): number => height - span * sag * (1 - Math.pow((2 * x) / span, 2))
  const n = 9
  parts.add(tube(Array.from({ length: n }, (_, i): [number, number, number] => {
    const x = (i / (n - 1) - 0.5) * span
    return [x, rope(x), 0]
  }), 0.014, 14, 4), f.cord)
  const count = Math.max(2, Math.floor((span - 0.5) / step))
  const swap = Math.floor(themeRng(kit.theme, 'bunting')() * 2)
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * step - width / 2
    sheet.piece(faction, 'bunting', x, (u) => rope(x + u * width) - 0.01, 0, 4, 4, i, (i + swap) % 2)
    if (i > 0) parts.add(turned([[0.001, -0.09], [0.027, -0.07], [0.001, 0]], 5), f.metal, { x: x - (step - width) / 2, y: rope(x - (step - width) / 2) - 0.015 })
  }
  if (posts) for (const side of [-1, 1]) standard(parts, kit, f, height + 0.1, side * (span / 2 + 0.04), 0, 0.12)
}

/** Turns a square round a spot in a copy's own space into a collider in the world. */
function footing(p: Placement, x: number, half: number): PolyCollider {
  const s = p.scale ?? 1
  const c = Math.cos(p.yaw ?? 0)
  const n = Math.sin(p.yaw ?? 0)
  return {
    kind: 'poly',
    points: ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => {
      const lx = (x + a * half) * s
      const lz = b * half * s
      return [p.x + lx * c + lz * n, p.z - lx * n + lz * c] as const
    }),
  }
}

/** Banners of one kind for a faction, as many as there are placements. */
export function createFactionBanner(input: ThemeInput, options: BannerOptions = {}): FactionBanner {
  const { kit, shared } = openKit(input)
  const kind = options.kind ?? 'war'
  const at = options.placements ?? [{ x: 0, z: 0 }]
  const span = Math.max(2, options.span ?? BANNER.bunting.span)
  const posts = options.posts ?? true
  const f = finishes(kit)
  const sheet = new ClothSheet()
  const parts = new Parts()
  if (kind === 'war') war(kit, f, sheet, parts)
  else if (kind === 'pennant') pennant(kit, f, sheet, parts)
  else bunting(kit, f, sheet, parts, span, options.height ?? BANNER.bunting.height, posts)

  const object = new THREE.Group()
  object.name = `eb-banner-${kind}-${kit.theme.faction}`
  if (at.length > 0) {
    const clothGeo = kit.own(sheet.build())
    const rng = themeRng(kit.theme, `sway-${kind}`)
    clothGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(Float32Array.from(at, () => rng() * Math.PI * 2), 1))
    const cloth = copies(clothGeo, kit.cloth(kind), at, 1.2)
    cloth.name = 'cloth'
    cloth.customDepthMaterial = kit.clothDepth(kind)
    const poles = copies(kit.own(parts.build()), kit.solid, at)
    poles.name = 'poles'
    for (const m of [cloth, poles]) {
      m.castShadow = true
      m.receiveShadow = true
      object.add(m)
    }
  } else parts.build().dispose()

  const colliders = at.flatMap((p) => {
    if (kind !== 'bunting') return [footing(p, 0, 0.2)]
    return posts ? [footing(p, -span / 2, 0.2), footing(p, span / 2, 0.2)] : []
  })
  return { kind, colliders, ...landmark(object, kit, shared) }
}

