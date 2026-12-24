// The things that hold the fires: a bracketed wall brazier, a street lantern and a forge hearth, each in the
// four factions' own shapes. Every part of a kind that shares a material is one merged geometry, drawn
// instanced: at most seven draw calls for a whole city.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng, type FactionId } from '../../core/index.ts'
import { FIRE_OFFSET, FLUE, type FireKind, type FirePlace } from './places.ts'
import type { AtmosphereLook, ThemeConfig } from './presets.ts'
import { TILE, surfaceMaps, type SurfaceMaps } from './textures.ts'

type Slot = 'stone' | 'courses' | 'metal' | 'coals' | 'panes'
type Profile = readonly (readonly [radius: number, height: number])[]

/** What makes one faction's fixtures its own. Any faction (or a new map) is one more entry. */
export interface FixtureStyle {
  bowlSides: number
  /** The bowl's outline, from its foot up; the rim is at 0.1. */
  bowl: Profile
  claws: number
  /** How far the claws' tips lean out (+) or in (-). */
  clawLean: number
  lanternSides: number
  post: Profile
  postOf: 'stone' | 'metal'
  /** The firebox: radius, and how much its panes swell. */
  box: number
  bulge: number
  roof: Profile
  roofOf: 'stone' | 'metal'
}

export const FIXTURE_STYLES: Readonly<Record<FactionId, FixtureStyle>> = {
  // Heavy, faceted, square to the wall.
  stone: {
    bowlSides: 8,
    bowl: [[0.05, -0.24], [0.13, -0.22], [0.15, -0.17], [0.3, -0.02], [0.33, 0.06], [0.36, 0.07], [0.36, 0.12]],
    claws: 4,
    clawLean: 0.03,
    lanternSides: 6,
    post: [[0.3, 0], [0.3, 0.12], [0.25, 0.17], [0.15, 0.22], [0.13, 0.3], [0.12, 1.3], [0.15, 1.38], [0.27, 1.5], [0.29, 1.54], [0.29, 1.6], [0.2, 1.62]],
    postOf: 'stone',
    box: 0.18,
    bulge: 0,
    roof: [[0.2, 2.04], [0.38, 2.0], [0.4, 2.05], [0.27, 2.17], [0.12, 2.29], [0.07, 2.32], [0.1, 2.39], [0.07, 2.47], [0, 2.52]],
    roofOf: 'stone',
  },
  // Iron basket, long claws that open like a flame.
  flame: {
    bowlSides: 12,
    bowl: [[0.03, -0.3], [0.08, -0.27], [0.06, -0.21], [0.2, -0.12], [0.29, 0.0], [0.33, 0.09], [0.35, 0.09], [0.35, 0.12]],
    claws: 8,
    clawLean: 0.13,
    lanternSides: 6,
    post: [[0.27, 0], [0.27, 0.1], [0.2, 0.14], [0.17, 0.32], [0.08, 0.38], [0.055, 0.5], [0.05, 0.95], [0.085, 1.0], [0.05, 1.05], [0.05, 1.45], [0.12, 1.53], [0.23, 1.58], [0.23, 1.62]],
    postOf: 'metal',
    box: 0.17,
    bulge: 0,
    roof: [[0.19, 2.03], [0.33, 1.99], [0.34, 2.02], [0.2, 2.12], [0.1, 2.3], [0.035, 2.48], [0.05, 2.52], [0, 2.7]],
    roofOf: 'metal',
  },
  // Slim and round, a paper drum under a wide light cap.
  gale: {
    bowlSides: 16,
    bowl: [[0.02, -0.24], [0.05, -0.21], [0.03, -0.17], [0.16, -0.1], [0.28, 0.01], [0.34, 0.1], [0.36, 0.11], [0.35, 0.13]],
    claws: 3,
    clawLean: 0.1,
    lanternSides: 14,
    post: [[0.24, 0], [0.24, 0.07], [0.18, 0.11], [0.09, 0.17], [0.05, 0.3], [0.042, 1.2], [0.07, 1.25], [0.045, 1.3], [0.045, 1.5], [0.17, 1.59], [0.17, 1.62]],
    postOf: 'metal',
    box: 0.17,
    bulge: 0.05,
    roof: [[0.16, 2.04], [0.36, 2.02], [0.37, 2.04], [0.24, 2.13], [0.1, 2.18], [0.03, 2.2], [0.03, 2.3], [0.055, 2.34], [0, 2.4]],
    roofOf: 'metal',
  },
  // Fluted pale stone, a shell-round lamp.
  tide: {
    bowlSides: 16,
    bowl: [[0.03, -0.25], [0.09, -0.22], [0.12, -0.17], [0.27, -0.08], [0.35, 0.03], [0.33, 0.09], [0.36, 0.1], [0.36, 0.13]],
    claws: 5,
    clawLean: -0.04,
    lanternSides: 12,
    post: [[0.28, 0], [0.28, 0.08], [0.22, 0.12], [0.24, 0.18], [0.12, 0.27], [0.085, 0.5], [0.095, 1.15], [0.12, 1.32], [0.1, 1.38], [0.22, 1.52], [0.25, 1.58], [0.2, 1.62]],
    postOf: 'stone',
    box: 0.15,
    bulge: 0.08,
    roof: [[0.15, 2.03], [0.29, 2.0], [0.31, 2.03], [0.25, 2.15], [0.14, 2.24], [0.05, 2.28], [0.06, 2.34], [0, 2.44]],
    roofOf: 'metal',
  },
}

interface PartOpts {
  move?: THREE.Matrix4
  /** Every triangle its own facing: cut stone and beaten plate. */
  flat?: boolean
  /** 0..1 darkening (soot, dirt) at a corner. */
  dirt?: (x: number, y: number, z: number) => number
}

/** Ready to merge: loose triangles, texture laid on by the metre along each facing (a lathe brings its own), dirt in the vertex colours. */
function part(source: THREE.BufferGeometry, opts: PartOpts = {}): THREE.BufferGeometry {
  const laid = source.userData.laid === true
  const g = source.index ? source.toNonIndexed() : source.clone()
  source.dispose()
  if (opts.move) g.applyMatrix4(opts.move)
  if (opts.flat) g.computeVertexNormals()
  const pos = g.getAttribute('position')
  const uv = new Float32Array(pos.count * 2)
  const col = new Float32Array(pos.count * 3)
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i)
    b.fromBufferAttribute(pos, i + 1).sub(a)
    c.fromBufferAttribute(pos, i + 2).sub(a)
    b.cross(c)
    const x = Math.abs(b.x)
    const y = Math.abs(b.y)
    const z = Math.abs(b.z)
    for (let k = i; k < i + 3; k++) {
      const px = pos.getX(k)
      const py = pos.getY(k)
      const pz = pos.getZ(k)
      uv[k * 2] = (x > y && x > z ? pz : px) / TILE
      uv[k * 2 + 1] = (y >= x && y >= z ? pz : py) / TILE
      const v = 1 - (opts.dirt?.(px, py, pz) ?? 0)
      col[k * 3] = col[k * 3 + 1] = col[k * 3 + 2] = v
    }
  }
  if (!laid) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)

/** A lathe turned so a flat side faces +z. */
function turned(p: Profile, sides: number): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), sides, Math.PI / sides)
  // texture round the axis a whole number of times, and by the metre along the outline
  const round = Math.max(1, Math.round((Math.PI * 2 * Math.max(...p.map(([r]) => r))) / TILE))
  const along = [0]
  for (let i = 1; i < p.length; i++) along.push(along[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]))
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * round, along[i % p.length] / TILE)
  g.userData.laid = true
  return g
}

const slab = (w: number, h: number, d: number, bevel: number): THREE.BufferGeometry =>
  new RoundedBoxGeometry(w, h, d, 1, bevel)

const rod = (points: readonly (readonly [number, number, number])[], r: number, steps = 10, sides = 7): THREE.BufferGeometry =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps, r, sides)

type Parts = Partial<Record<Slot, THREE.BufferGeometry[]>>
const put = (parts: Parts, slot: Slot, g: THREE.BufferGeometry): void => void (parts[slot] ??= []).push(g)

/** A heap of coals: lumps on a low mound, the ones underneath brighter than the crust. */
function coals(parts: Parts, x: number, y: number, z: number, rx: number, rz: number, count: number, rnd: () => number): void {
  const mound = new THREE.SphereGeometry(1, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2)
  put(parts, 'coals', part(mound, { move: at(x, y, z).scale(new THREE.Vector3(rx, 0.07, rz)) }))
  for (let i = 0; i < count; i++) {
    const a = i * 2.399
    const r = Math.sqrt((i + 0.5) / count) * 0.88
    const s = 0.045 + rnd() * 0.035
    const lump = new THREE.IcosahedronGeometry(s, 0)
    const crust = 0.25 + rnd() * 0.6
    const m = at(x + Math.cos(a) * r * rx, y + 0.05 + (1 - r) * 0.05, z + Math.sin(a) * r * rz, rnd() * 3, rnd() * 3, rnd() * 3)
    put(parts, 'coals', part(lump, { move: m, flat: true, dirt: () => crust }))
  }
}

function brazier(style: FixtureStyle, rnd: () => number): Parts {
  const parts: Parts = {}
  const { z } = FIRE_OFFSET.brazier
  const soot = (_x: number, y: number): number => Math.min(0.4, Math.max(0, (y + 0.1) * 1.6))
  // wall plate with its border, rivets, and a boss where the arm leaves it
  put(parts, 'metal', part(slab(0.34, 0.74, 0.05, 0.02), { move: at(0, -0.22, 0.03) }))
  put(parts, 'metal', part(slab(0.24, 0.62, 0.04, 0.015), { move: at(0, -0.22, 0.06) }))
  for (const x of [-0.14, 0.14])
    for (const y of [-0.55, 0.11]) put(parts, 'metal', part(new THREE.SphereGeometry(0.022, 6, 4), { move: at(x, y, 0.058) }))
  put(parts, 'metal', part(new THREE.CylinderGeometry(0.055, 0.08, 0.05, 12), { move: at(0, -0.36, 0.1, Math.PI / 2) }))
  // the arm, its scroll, and a tie back to the plate
  put(parts, 'metal', part(rod([[0, -0.36, 0.08], [0, -0.45, 0.28], [0, -0.42, 0.5], [0, -0.24, z]], 0.03, 11, 6)))
  put(parts, 'metal', part(rod([[0, -0.08, 0.07], [0, -0.1, 0.24], [0, -0.26, 0.34], [0, -0.36, 0.26], [0, -0.3, 0.19], [0, -0.25, 0.24]], 0.016, 14, 4)))
  // bowl: a skin inside and out, a rolled rim, a band and claws
  const flat = style.bowlSides < 10
  const inside: Profile = [...style.bowl].reverse().map(([r, y]) => [Math.max(0, r - 0.025), y + 0.004] as const)
  put(parts, 'metal', part(turned(style.bowl, style.bowlSides), { move: at(0, 0, z), flat, dirt: soot }))
  put(parts, 'metal', part(turned(inside, style.bowlSides), { move: at(0, 0, z), flat, dirt: () => 0.6 }))
  put(parts, 'metal', part(new THREE.TorusGeometry(0.355, 0.02, 5, flat ? style.bowlSides : 16), { move: at(0, 0.12, z, Math.PI / 2, 0, flat ? Math.PI / style.bowlSides : 0), dirt: () => 0.3 }))
  put(parts, 'metal', part(new THREE.SphereGeometry(0.045, 8, 5), { move: at(0, style.bowl[0][1] - 0.02, z) }))
  for (let i = 0; i < style.claws; i++) {
    const a = ((i + 0.5) / style.claws) * Math.PI * 2
    const spot = (r: number, y: number): [number, number, number] => [Math.sin(a) * r, y, z + Math.cos(a) * r]
    const tip = 0.36 + style.clawLean
    put(parts, 'metal', part(rod([spot(0.24, -0.1), spot(0.36, 0.04), spot(0.385, 0.16), spot(tip, 0.33)], 0.014, 6, 4), { dirt: soot }))
    put(parts, 'metal', part(new THREE.ConeGeometry(0.022, 0.08, 5), { move: at(...spot(tip, 0.355)), dirt: () => 0.5 }))
  }
  coals(parts, 0, 0.06, z, 0.3, 0.3, 12, rnd)
  return parts
}

function lantern(style: FixtureStyle): Parts {
  const parts: Parts = {}
  const n = style.lanternSides
  const flat = n < 10
  const foot = (_x: number, y: number): number => Math.max(0, 0.42 - y * 0.9)
  put(parts, style.postOf, part(turned(style.post, n), { flat, dirt: foot }))
  // a stone foot under a metal post
  if (style.postOf === 'metal') put(parts, 'stone', part(turned([[0.36, -0.02], [0.36, 0.07], [0.32, 0.11], [0, 0.11]], n), { flat, dirt: foot }))
  // firebox: sill, corner bars, a mid rail, the panes behind them
  const r = style.box
  const bars = Math.min(n, 6)
  put(parts, 'metal', part(turned([[r + 0.045, 1.6], [r + 0.045, 1.635], [r, 1.65]], n), { flat }))
  put(parts, 'metal', part(turned([[r, 2.0], [r + 0.045, 2.015], [r + 0.045, 2.05]], n), { flat }))
  for (let i = 0; i < bars; i++) {
    const a = ((i + 0.5) / bars) * Math.PI * 2
    const spot = (out: number, y: number): [number, number, number] => [Math.sin(a) * (r + out), y, Math.cos(a) * (r + out)]
    put(parts, 'metal', part(rod([spot(0.02, 1.63), spot(0.02 + style.bulge * 1.05, 1.83), spot(0.02, 2.03)], 0.012, 4, 4)))
  }
  const pane: [number, number][] = []
  for (let i = 0; i <= 6; i++) pane.push([r + 0.006 + Math.sin((i / 6) * Math.PI) * style.bulge, 1.635 + i * 0.0625])
  put(parts, 'panes', part(turned(pane, n), { flat, dirt: (_x, y) => Math.min(0.75, Math.abs(y - 1.8) * 3.2) }))
  // roof, closed underneath, with ribs down its corners
  const eave = style.roof[2]
  put(parts, style.roofOf, part(turned(style.roof, n), { flat, dirt: (_x, y) => (y < eave[1] ? 0.35 : 0) }))
  for (let i = 0; i < (flat ? n : 0); i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2
    const run = style.roof.slice(2, 6).map(([d, y]) => [Math.sin(a) * d, y + 0.008, Math.cos(a) * d] as const)
    put(parts, style.roofOf, part(rod(run, 0.016, 5, 4)))
  }
  return parts
}

function hearth(rnd: () => number): Parts {
  const parts: Parts = {}
  const { z } = FIRE_OFFSET.hearth
  const black = (_x: number, y: number, pz: number): number => (y > 0.85 && y < 2.6 && pz > -0.5 ? Math.min(0.75, 0.25 + (2.6 - y) * 0.35) : 0)
  // plinth, step and the raised rim round the fire
  put(parts, 'courses', part(slab(2.14, 0.16, 1.6, 0.03), { move: at(0, 0.06, 0) }))
  put(parts, 'courses', part(slab(1.98, 0.78, 1.42, 0.03), { move: at(0, 0.5, 0) }))
  for (const s of [-1, 1]) put(parts, 'stone', part(slab(0.24, 0.2, 1.48, 0.035), { move: at(s * 0.9, 0.96, 0), dirt: () => 0.2 }))
  put(parts, 'stone', part(slab(1.6, 0.17, 0.22, 0.035), { move: at(0, 0.94, 0.65), dirt: () => 0.25 }))
  put(parts, 'courses', part(slab(2.02, 1.3, 0.3, 0.03), { move: at(0, 1.5, -0.56), dirt: black }))
  // two piers and an iron-bound lintel carry the hood
  for (const s of [-1, 1]) {
    put(parts, 'stone', part(slab(0.2, 1.06, 0.22, 0.03), { move: at(s * 0.89, 1.56, 0.5) }))
    put(parts, 'stone', part(slab(0.28, 0.1, 0.3, 0.03), { move: at(s * 0.89, 2.1, 0.5) }))
  }
  put(parts, 'stone', part(slab(2.14, 0.2, 0.26, 0.035), { move: at(0, 2.24, 0.5), dirt: (_x, y) => (y < 2.2 ? 0.4 : 0.1) }))
  put(parts, 'metal', part(slab(2.17, 0.05, 0.29, 0.01), { move: at(0, 2.16, 0.5) }))
  // hood and flue: four-sided, each narrower than the last, banded in iron
  const stack = (sizes: readonly (readonly [w: number, d: number, y: number, z: number])[], inner: boolean): THREE.BufferGeometry => {
    const v: number[] = []
    for (let i = 0; i + 1 < sizes.length; i++) {
      const ring = ([w, d, y, cz]: readonly [number, number, number, number]): [number, number, number][] => [
        [-w, y, cz + d], [w, y, cz + d], [w, y, cz - d], [-w, y, cz - d],
      ]
      const a = ring(sizes[i])
      const b = ring(sizes[i + 1])
      for (let k = 0; k < 4; k++) {
        const m = (k + 1) % 4
        const quad = inner ? [a[k], b[m], a[m], a[k], b[k], b[m]] : [a[k], a[m], b[m], a[k], b[m], b[k]]
        for (const p of quad) v.push(...p)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    g.computeVertexNormals()
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2))
    return g
  }
  const hood = [[1.06, 0.68, 2.33, -0.05], [1.0, 0.63, 2.45, -0.07], [0.44, 0.4, 3.3, FLUE.z], [0.38, 0.36, 5.3, FLUE.z]] as const
  put(parts, 'courses', part(stack(hood, false), { flat: true, dirt: (_x, y) => Math.max(0, (y - 4.4) * 0.4) }))
  put(parts, 'courses', part(stack([[0.96, 0.58, 2.33, -0.05], [0.3, 0.3, 3.2, FLUE.z]], true), { flat: true, dirt: () => 0.8 }))
  put(parts, 'stone', part(slab(0.96, 0.13, 0.92, 0.035), { move: at(0, 5.32, FLUE.z), dirt: () => 0.3 }))
  for (const [x, dz] of [[-0.34, 0], [0.34, 0]] as const) put(parts, 'stone', part(slab(0.13, 0.26, 0.74, 0.03), { move: at(x, 5.5, FLUE.z + dz), dirt: () => 0.45 }))
  put(parts, 'stone', part(slab(0.98, 0.08, 0.94, 0.03), { move: at(0, 5.67, FLUE.z), dirt: () => 0.35 }))
  for (const y of [3.42, 4.5]) put(parts, 'metal', part(slab(0.93, 0.07, 0.87, 0.012), { move: at(0, y, FLUE.z) }))
  // tongs, poker and hook hanging from a rail on the lintel
  put(parts, 'metal', part(rod([[-0.8, 2.12, 0.69], [0, 2.1, 0.7], [0.8, 2.12, 0.69]], 0.013, 6, 6)))
  for (let i = 0; i < 3; i++) {
    const x = 0.42 + i * 0.14
    const len = 0.62 + rnd() * 0.2
    put(parts, 'metal', part(rod([[x, 2.13, 0.71], [x, 1.9, 0.72], [x + 0.01, 2.1 - len, 0.72], [x + 0.05, 2.06 - len, 0.75]], 0.011, 9, 5)))
  }
  coals(parts, 0, 0.92, z - 0.1, 0.72, 0.5, 34, rnd)
  return parts
}

export interface Fixtures {
  /** Glow of coals and panes for this frame. */
  light: (look: Readonly<AtmosphereLook>, flick: number) => void
  dispose: () => void
}

/** Builds every fixture into `parent`. */
export function buildFixtures(
  parent: THREE.Object3D,
  fires: readonly Readonly<FirePlace>[],
  faction: FactionId,
  theme: Readonly<ThemeConfig>,
  seed: number,
  shadows: boolean,
  textureSize: number,
): Fixtures {
  const style = FIXTURE_STYLES[faction]
  const rnd = makeRng(seed + 17)
  const maps: SurfaceMaps[] = []
  const solid = (kind: 'stone' | 'courses' | 'metal', hex: number): THREE.MeshStandardMaterial => {
    const m = surfaceMaps(kind, hex, seed + kind.length, textureSize)
    maps.push(m)
    return new THREE.MeshStandardMaterial({ ...m, vertexColors: true, metalness: kind === 'metal' ? 0.4 : 0 })
  }
  const glow = (color: number): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: 0.85, emissive: 0xffffff })
  // the crust of a coal and the edges of a pane stay darker: they glow only as far as the vertex colour lets them
  const lit = (m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor * vColor;')
    }
    m.customProgramCacheKey = () => 'eb-city-glow'
    return m
  }
  const materials: Partial<Record<Slot, THREE.MeshStandardMaterial>> = {}
  const make: Readonly<Record<Slot, () => THREE.MeshStandardMaterial>> = {
    stone: () => solid('stone', theme.stone),
    courses: () => solid('courses', theme.stone),
    metal: () => solid('metal', theme.metal),
    coals: () => lit(glow(0x2a1a14)),
    panes: () => lit(glow(0xe6d8bc)),
  }
  const meshes: THREE.InstancedMesh[] = []
  const build: Readonly<Record<FireKind, () => Parts>> = {
    brazier: () => brazier(style, rnd),
    lantern: () => lantern(style),
    hearth: () => hearth(rnd),
  }
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  for (const kind of ['brazier', 'lantern', 'hearth'] as const) {
    const here = fires.filter((f) => f.kind === kind)
    if (here.length === 0) continue
    const parts = build[kind]()
    for (const slot of Object.keys(parts) as Slot[]) {
      const list = parts[slot]!
      const g = mergeGeometries(list)
      for (const p of list) p.dispose()
      const mesh = new THREE.InstancedMesh(g, (materials[slot] ??= make[slot]()), here.length)
      mesh.name = `city-${kind}-${slot}`
      here.forEach((f, i) => {
        m.compose(new THREE.Vector3(f.x, f.y, f.z), q.setFromAxisAngle(up, f.yaw), new THREE.Vector3(f.scale, f.scale, f.scale))
        mesh.setMatrixAt(i, m)
      })
      const glowing = slot === 'coals' || slot === 'panes'
      mesh.castShadow = shadows && !glowing
      mesh.receiveShadow = !glowing
      mesh.computeBoundingSphere()
      parent.add(mesh)
      meshes.push(mesh)
    }
  }
  return {
    light(look, flick) {
      const c = materials.coals
      if (c) {
        c.emissive.setRGB(...look.fireColor)
        c.emissiveIntensity = (1.6 + look.fire * 2.6) * flick
      }
      const p = materials.panes
      if (p) {
        p.emissive.setRGB(...look.lampColor)
        p.emissiveIntensity = look.lamps * 1.5
      }
    },
    dispose() {
      for (const mesh of meshes) {
        mesh.removeFromParent()
        mesh.geometry.dispose()
        mesh.dispose()
      }
      for (const mat of Object.values(materials)) mat.dispose()
      for (const s of maps) {
        s.map.dispose()
        s.normalMap.dispose()
        s.roughnessMap.dispose()
      }
    },
  }
}
