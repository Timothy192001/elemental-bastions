// The standards' shapes, painted corner by corner and joined into one mesh: Tide's breaking wave crests, Stone's monoliths,
// Flame's braziers and Gale's long pennants, each in three builds and with the honours of the campaign. The corners carry
// what `base-tier-upgrades`' shader reads: `aFinish` (roughness, metal, lamplight, embers) and `aSway` (the wind).
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { emblemGeometry } from '../../bases/city-details/banners-emblems-water/index.ts'
import { createTheme } from '../../bases/city-details/street-props/index.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { paletteOf, type Paint, type Palette } from '../base-tier-upgrades/shapes.ts'
import type { Tier } from '../base-tier-upgrades/rules.ts'
import { FOOT, SHINE, SUNBURST, type Growth, type Stand } from './rules.ts'

type V3 = readonly [number, number, number]
/** How far a corner moves in the wind, in the standard's own metres, and how far on the ripple is there (radians). */
type Sway = (x: number, y: number, z: number) => readonly [x: number, y: number, z: number, late: number]
const { PI } = Math

const GOLD: Paint = { color: 0xd8a743, rough: 0.34, metal: 0.75 }
/** What keeps the thin cloth and its sign apart (m). */
const LAYER = 0.026

/** The faction's own colours. Gale's street cloth is as pale as its walls: its standards wear the teal of its banners. */
export function coloursOf(f: FactionId, seed: number): Palette {
  const p = paletteOf(createTheme(f, seed))
  return f === 'gale' ? { ...p, clothA: { ...p.clothA, color: FACTION_TOKENS.gale.details.banner } } : p
}

class Works {
  private readonly list: THREE.BufferGeometry[] = []
  private readonly place = new THREE.Matrix4()
  private phase = 0

  at(s: Stand, phase: number): void {
    this.place.makeRotationY(s.yaw).scale(new THREE.Vector3(s.scale, s.scale, s.scale)).setPosition(s.x, 0, s.z)
    this.phase = phase
  }

  add(shape: THREE.BufferGeometry, paint: Paint, [x, y, z]: V3 = [0, 0, 0], turn: V3 = [0, 0, 0], sway?: Sway): this {
    const g = shape.index ? shape.toNonIndexed() : shape
    if (g !== shape) shape.dispose()
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn, 'YXZ')).setPosition(x, y, z))
    const { position, normal } = g.attributes
    const n = position.count
    const c = new THREE.Color(paint.color)
    const color = new Float32Array(n * 3)
    const uv = new Float32Array(n * 2)
    const finish = new Float32Array(n * 4)
    const wind = new Float32Array(n * 4)
    const turned = new THREE.Matrix3().setFromMatrix4(this.place)
    const v = new THREE.Vector3()
    for (let i = 0; i < n; i++) {
      const [px, py, pz] = [position.getX(i), position.getY(i), position.getZ(i)]
      c.toArray(color, i * 3)
      const [ax, ay, az] = [normal.getX(i), normal.getY(i), normal.getZ(i)].map(Math.abs)
      uv.set(ay > ax && ay > az ? [px, pz] : ax > az ? [pz, py] : [px, py], i * 2)
      finish.set([paint.rough ?? 0.85, paint.metal ?? 0, paint.lamp ?? 0, paint.fire ?? 0], i * 4)
      if (!sway) continue
      const [sx, sy, sz, late] = sway(px, py, pz)
      v.set(sx, sy, sz).applyMatrix3(turned).toArray(wind, i * 4)
      wind[i * 4 + 3] = this.phase - late
    }
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name)
    g.clearGroups()
    for (const [name, a, size] of [['color', color, 3], ['uv', uv, 2], ['aFinish', finish, 4], ['aSway', wind, 4]] as const) g.setAttribute(name, new THREE.BufferAttribute(a, size))
    this.list.push(g.applyMatrix4(this.place))
    return this
  }

  box(w: number, h: number, d: number, paint: Paint, x: number, y: number, z = 0, turn?: V3): this {
    return this.add(new THREE.BoxGeometry(w, h, d), paint, [x, y, z], turn)
  }

  /** A drum from `y0` to `y1`, `x` to the side. */
  drum(r0: number, r1: number, y0: number, y1: number, sides: number, paint: Paint, x = 0): this {
    return this.add(new THREE.CylinderGeometry(r1, r0, y1 - y0, sides, 1), paint, [x, (y0 + y1) / 2, 0], [0, PI / sides, 0])
  }

  ring(r: number, thick: number, paint: Paint, y: number, flat = true, z = 0): this {
    return this.add(new THREE.TorusGeometry(r, thick, 6, 24), paint, [0, y, z], flat ? [PI / 2, 0, 0] : [0, 0, 0])
  }

  /** The faction's sign, to the front and to the back. */
  sign(f: FactionId, size: number, depth: number, paint: Paint, y: number, z: number, sway?: Sway, middle = 0): this {
    for (const s of [1, -1]) this.add(emblemGeometry(f, size, depth, !sway), paint, [0, y, middle + s * z], [0, s > 0 ? 0 : PI, 0], sway)
    return this
  }

  finish(): THREE.BufferGeometry | null {
    if (!this.list.length) return null
    const g = mergeGeometries(this.list)
    for (const p of this.list) p.dispose()
    if (!g) throw new Error('these shapes do not go together')
    g.computeBoundingSphere()
    // (the wind carries cloth a little beyond where it hangs)
    g.boundingSphere!.radius += 0.6
    return g
  }
}

/** What is being built: its faction, colours, growth, and which way the wind blows in its own metres. */
interface Job { w: Works; f: FactionId; p: Palette; tier: Tier; honours: number; sign: Paint; downwind: number }

/** Sides of what is turned, as each city builds. */
const SIDES: Readonly<Record<FactionId, number>> = { stone: 4, flame: 6, tide: 8, gale: 12 }

/** A height for each tier (m). Where the crest sits: above the cloth, on top of the mast or the monolith. */
export const TOP: Readonly<Record<FactionId, Readonly<Record<Tier, number>>>> = {
  tide: { 1: 4.1, 2: 4.9, 3: 5.7 },
  stone: { 1: 2.7, 2: 3.7, 3: 4.7 },
  flame: { 1: 3.9, 2: 4.7, 3: 5.5 },
  gale: { 1: 5.0, 2: 6.0, 3: 7.0 },
}

const smooth = (points: readonly (readonly [number, number])[], fine = 2): THREE.Shape =>
  new THREE.Shape(new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(points.length * fine))

function solid(shape: THREE.Shape, depth: number, bevel = 0.02): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 4 }).translate(0, 0, -depth / 2)
}

/** Cloth that hangs from `top`: freer the further down, and the ripple runs down it. */
const hanging = (top: number, long: number, far = 0.17): Sway => (x, y) => {
  const down = Math.max(0, (top - y) / long)
  return [0, 0, far * down ** 1.5, down * 2.4 + x * 0.8]
}

type Hem = 'waves' | 'square' | 'tongues'
/** How far the hem falls below the cloth's length at `u` (-1..1 across). */
const HEM: Readonly<Record<Hem, (u: number) => number>> = {
  waves: (u) => 0.16 * Math.abs(Math.cos(u * PI * 1.5)) + 0.3 * Math.abs(u),
  square: () => 0,
  tongues: (u) => 0.5 * (1 - Math.abs(u)) * Math.abs(Math.cos(u * PI * 1.5)) + 0.1,
}

/** A banner with a border, its sign on both faces. */
function cloth({ w, f, p, sign }: Job, half: number, top: number, long: number, hem: Hem, z = 0, x = 0, marked = true): void {
  const sway = hanging(top, long)
  const sheet = (k: number, cut: number, at: number, paint: Paint): void => {
    const g = new THREE.PlaneGeometry(half * 2 * k, long - cut, 12, 9).translate(x, top - (long - cut) / 2, z + at)
    const { position } = g.attributes
    for (let i = 0; i < position.count; i++) {
      const u = (position.getX(i) - x) / (half * k)
      const y = position.getY(i)
      // it hangs in soft folds that open towards the hem: the same ones in every layer, or they would cut through each other
      const fold = 0.045 * Math.sin(((position.getX(i) - x) / half) * 4.4) * ((top - y) / long)
      position.setXYZ(i, position.getX(i), y - (top - y > (long - cut) * 0.99 ? HEM[hem](u) : 0), position.getZ(i) + fold)
    }
    g.computeVertexNormals()
    w.add(g, paint, [0, 0, 0], [0, 0, 0], sway)
  }
  sheet(1, 0, 0, p.clothB)
  for (const s of [1, -1]) sheet(0.86, 0.12, s * LAYER * 0.6, p.clothA)
  if (marked) w.sign(f, half * 0.62, 0.012, { ...sign, metal: 0.2, rough: 0.7 }, top - long * 0.44, 0.05 + LAYER, sway, z)
}

/** The plinth: a step more with each tier, the sign cut into the last one's front. */
function plinth({ w, f, p, tier, sign }: Job): number {
  const n = SIDES[f]
  const r = FOOT[tier]
  // (it goes a little into the ground: the street outside the gate lies lower than the yard)
  w.drum(r, r * 0.95, -0.2, 0.18, n, p.dark)
  if (f === 'stone') {
    // broad courses under the monolith, and no neck
    for (let i = 1; i < tier; i++) w.drum(r * (1 - i * 0.05), r * (0.96 - i * 0.05), 0.18 * i, 0.18 * i + 0.18, n, i % 2 ? p.stone : p.dark)
    return 0.18 * tier
  }
  if (tier === 1) {
    w.drum(0.3, 0.2, 0.18, 0.46, n, p.stone)
    return 0.46
  }
  w.drum(r * 0.84, r * 0.78, 0.18, 0.44, n, p.stone).drum(r * 0.8, r * 0.8, 0.44, 0.5, n, p.metal)
  if (tier === 2) {
    w.drum(r * 0.6, r * 0.42, 0.5, 0.82, n, p.stone)
    return 0.82
  }
  w.drum(r * 0.7, r * 0.6, 0.5, 1.16, n, p.stone).drum(r * 0.68, r * 0.68, 1.16, 1.24, n, p.metal)
  w.sign(f, 0.21, 0.05, sign, 0.84, r * 0.62)
  return 1.24
}

/** A mast up to `top` from `y`, its collars, and a gold band for each honour. */
function mast({ w, p, tier, honours }: Job, y: number, top: number, paint: Paint, thick = 0.075): void {
  const r = thick + tier * 0.012
  w.drum(r, r * 0.8, y, top, 8, paint).drum(r * 1.9, r * 1.4, y, y + 0.1, 8, p.metal)
  for (let i = 0; i < honours; i++) w.drum(r * 1.5, r * 1.5, y + 0.28 + i * 0.16, y + 0.35 + i * 0.16, 10, GOLD)
}

/** The bar a cloth hangs from, with bound ends. */
function bar({ w, p }: Job, half: number, y: number, z = 0): void {
  w.box(half * 2, 0.11, 0.11, p.wood, 0, y, z)
  for (const s of [-1, 1]) w.box(0.1, 0.17, 0.17, p.metal, s * half, y, z)
}

/** One ribbon for each win remembered, left and right in turn, at `x` from the middle. */
function ribbons({ w, p, honours }: Job, x: number, top: number): void {
  for (let i = 0; i < honours; i++) {
    const side = i % 2 ? 1 : -1
    const long = 1.5 - 0.22 * Math.floor(i / 2)
    const at = side * (x + 0.13 * Math.floor(i / 2))
    const g = new THREE.PlaneGeometry(0.1, long, 1, 7).translate(at, top - long / 2, 0.09)
    const { position } = g.attributes
    for (let k = 0; k < position.count; k++) {
      // its end is cut aslant
      if (position.getY(k) < top - long + 0.01 && position.getX(k) > at) position.setY(k, position.getY(k) + 0.12)
    }
    g.computeVertexNormals()
    w.add(g, i % 2 ? p.clothB : { color: GOLD.color, rough: 0.7 }, [0, 0, 0], [0, 0, 0], hanging(top, long, 0.24))
  }
}

/** The last honour: a sunburst behind the crest. */
function sunburst({ w, honours }: Job, y: number, r: number): void {
  if (honours < SUNBURST) return
  w.ring(r, 0.035, GOLD, y, false)
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * PI * 2
    const long = i % 2 ? 0.16 : 0.3
    const spike = new THREE.ConeGeometry(0.045, long, 4)
    w.add(spike, GOLD, [Math.sin(a) * (r + long / 2), y + Math.cos(a) * (r + long / 2), 0], [0, 0, -a])
  }
}

// ---- Tide: wave crests

/** A breaking wave seen from the side: a long back that rises from 0, and a crest that curls over its hollow towards +x. */
const WAVE = [[0, 0], [0.3, 0.26], [0.56, 0.66], [0.88, 0.96], [1.24, 0.98], [1.5, 0.74], [1.5, 0.48], [1.38, 0.62], [1.2, 0.68], [1.02, 0.52], [0.98, 0.24], [1.14, 0]] as const
/** The foam that runs over its back and breaks off the lip. */
const FOAM = [[0.4, 0.44], [0.56, 0.7], [0.72, 0.8], [0.86, 1.02], [1.06, 0.99], [1.26, 1.1], [1.4, 0.92], [1.6, 0.84], [1.56, 0.62], [1.6, 0.4], [1.44, 0.5], [1.4, 0.74], [1.2, 0.88], [0.92, 0.86], [0.62, 0.58]] as const

function wave(w: Works, size: number, side: number, x: number, y: number, z: number, deep: number, water: Paint, foam: Paint): void {
  // (a small one needs neither rounded edges nor as many corners)
  const [fine, edge] = size > 0.5 ? [2, 1] : [1, 0]
  const body = WAVE.map(([a, b]) => [side * a * size, b * size] as const)
  w.add(solid(smooth(side > 0 ? [...body].reverse() : body, fine), deep, deep * 0.2 * edge), water, [x, y, z])
  // (wider than the water under it)
  const lip = FOAM.map(([a, b]) => [side * a * size, b * size] as const)
  w.add(solid(smooth(side > 0 ? [...lip].reverse() : lip, fine), deep * 1.25, 0), foam, [x, y, z])
}

function tide(j: Job): void {
  const { w, p, tier, sign } = j
  const top = TOP.tide[tier]
  mast(j, plinth(j), top, p.wood)
  const half = 0.7 + tier * 0.1
  bar(j, half + 0.12, top - 0.24, 0.1)
  cloth(j, half, top - 0.28, 1.75 + tier * 0.42, 'waves', 0.14)
  ribbons(j, half + 0.02, top - 0.28)
  const water: Paint = { color: new THREE.Color(p.glow).lerp(new THREE.Color(p.clothA.color), 0.55), rough: 0.2, metal: 0.15, lamp: sign.lamp! * 0.6 }
  const foam: Paint = { color: 0xeef8fb, rough: 0.55 }
  const size = 0.66 + tier * 0.1
  w.drum(0.16, 0.24, top - 0.06, top + 0.06, 8, p.metal)
  if (tier === 1) wave(w, size, 1, -size * 0.75, top + 0.04, 0, 0.2, water, foam)
  else {
    // two crests that break away from each other
    for (const s of [-1, 1]) wave(w, size, s, -s * size * 0.5, top + 0.04, s * 0.07, 0.2, water, foam)
  }
  if (tier === 3) {
    // a pearl thrown up between them, and small crests that run out along the bar
    w.add(new THREE.SphereGeometry(0.17, 14, 10), { color: 0xf4fbff, rough: 0.12, metal: 0.1, lamp: 0.5 }, [0, top + size + 0.24, 0])
    for (const s of [-1, 1]) for (const [x, k] of [[0.3, 0.36], [0.66, 0.27]]) wave(w, k, s, s * x, top - 0.2, 0.1, 0.12, water, foam)
  }
  sunburst(j, top + size * 0.62, size * 1.3)
}

// ---- Stone: monolith emblems

function stone(j: Job): void {
  const { w, f, p, tier, honours, sign } = j
  const y = plinth(j)
  const top = TOP.stone[tier]
  const r0 = FOOT[tier] * 0.78
  const r1 = r0 * 0.78
  // (four sides: a drum's radius is to the corner)
  const wideAt = (h: number): number => (r0 + ((r1 - r0) * (h - y)) / (top - y)) * Math.SQRT1_2
  w.drum(r0, r1, y, top, 4, p.stone).drum(r0 * 1.08, r0 * 1.04, y, y + 0.14, 4, p.metal)
  // the split capstone, bound in metal
  w.drum(r1 * 1.24, r1 * 1.24, top, top + 0.08, 4, p.metal).drum(r1 * 1.18, r1 * 0.72, top + 0.08, top + 0.4 + tier * 0.06, 4, p.dark)
  const sized = r1 * 0.6
  const at = top - sized - 0.22
  w.sign(f, sized, 0.07, sign, at, wideAt(at) - 0.03)
  // chevrons cut below it, one more with each tier
  for (const s of [1, -1]) for (let i = 0; i <= tier; i++) {
    const h = at - sized - 0.16 - i * 0.17
    const k = r1 * 0.44
    const mark = new THREE.Shape([[-k, 0.09], [0, 0], [k, 0.09], [k, 0.03], [0, -0.06], [-k, 0.03]].map(([a, b]) => new THREE.Vector2(a, b)).reverse())
    w.add(solid(mark, 0.05, 0), p.dark, [0, h, s * (wideAt(h) - 0.005)])
  }
  for (let i = 0; i < honours; i++) {
    const h = y + 0.3 + i * 0.17
    const r = (wideAt(h) + 0.022) * Math.SQRT2
    w.drum(r, r, h, h + 0.07, 4, GOLD)
  }
  // a tabard on an arm to either side, longer with the years
  const reach = r0 * Math.SQRT1_2 + 0.32
  const high = top - 0.16
  w.box(reach * 2 + 0.44, 0.1, 0.1, p.wood, 0, high)
  for (const s of [-1, 1]) {
    w.box(0.09, 0.16, 0.16, p.metal, s * (reach + 0.22), high)
    cloth(j, 0.2 + tier * 0.02, high - 0.04, 0.9 + tier * 0.4, 'square', 0, s * (reach - 0.02), false)
  }
  ribbons(j, reach + 0.24, high)
  if (tier >= 2) {
    // lesser stones that lean on it, front and back
    for (const s of [-1, 1]) w.add(new THREE.CylinderGeometry(0.1, 0.15, 0.9 + tier * 0.12, 4), p.dark, [s * r0 * 0.86, y + 0.42 + tier * 0.05, 0], [0, PI / 4, s * 0.1])
  }
  if (tier === 3) {
    // a keystone crown on the capstone: the sign stands free, in a ring
    w.ring(0.4, 0.05, p.metal, top + 1.0, false).sign(f, 0.33, 0.05, sign, top + 1.0, 0.004)
    w.box(0.2, 0.12, 0.2, p.metal, 0, top + 0.6)
  }
  sunburst(j, top + (tier === 3 ? 1.0 : 0.32), tier === 3 ? 0.52 : 0.6)
}

// ---- Flame: braziers

/** Where flames burn on a standard (its own metres), for the cards. */
export function flamesOf(f: FactionId, tier: Tier): V3[] {
  if (f !== 'flame') return []
  const top = TOP.flame[tier]
  const r = 0.2 + tier * 0.03
  const out: V3[] = [[0, top + 0.36, 0], ...Array.from({ length: 1 + tier }, (_, i): V3 => {
    const a = (i / (1 + tier)) * PI * 2 + 0.6
    return [Math.sin(a) * r, top + 0.24, Math.cos(a) * r]
  })]
  if (tier >= 2) for (const s of [-1, 1]) out.push([s * ARM, top - 0.32, 0])
  return out
}
const ARM = 1.12

function bowl(w: Works, r: number, x: number, y: number, p: Palette, seed: number): void {
  const line = [[0.12, 0], [0.6, 0.14], [0.9, 0.42], [1, 0.72], [0.9, 0.72], [0.78, 0.46], [0, 0.36]].map(([a, b]) => new THREE.Vector2(a * r, b * r))
  w.add(new THREE.LatheGeometry(line, 14), p.iron, [x, y, 0])
  w.add(new THREE.TorusGeometry(r * 0.98, r * 0.07, 5, 18), p.metal, [x, y + r * 0.72, 0], [PI / 2, 0, 0])
  const rnd = makeRng(seed)
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4
    const out = r * 0.62 * Math.sqrt(i / 7)
    w.add(new THREE.DodecahedronGeometry(r * (0.22 + rnd() * 0.1)), { color: 0x2a1812, rough: 1, fire: 0.7 + rnd() * 0.6 }, [x + Math.sin(a) * out, y + r * 0.58, Math.cos(a) * out], [rnd() * 3, rnd() * 3, 0])
  }
}

function flame(j: Job): void {
  const { w, p, tier } = j
  const top = TOP.flame[tier]
  const r = 0.36 + tier * 0.05
  mast(j, plinth(j), top, p.iron)
  bowl(w, r, 0, top - 0.04, p, 41)
  // horns that hold the bowl
  for (let i = 0; i < 2 + tier; i++) {
    const a = (i / (2 + tier)) * PI * 2 + PI / 2
    const horn = new THREE.TorusGeometry(r * 0.92, 0.035, 5, 8, PI * 0.62).rotateZ(-PI * 0.5)
    w.add(horn, p.metal, [Math.sin(a) * 0.1, top + 0.22, Math.cos(a) * 0.1], [0, a - PI / 2, 0])
  }
  const half = 0.66 + tier * 0.09
  bar(j, half + 0.12, top - 0.5, 0.1)
  cloth(j, half, top - 0.54, 1.5 + tier * 0.42, 'tongues', 0.14)
  ribbons(j, half + 0.02, top - 0.54)
  if (tier >= 2) {
    // a lesser bowl at the end of an arm to either side
    w.box(ARM * 2, 0.08, 0.08, p.iron, 0, top - 0.62)
    for (const s of [-1, 1]) {
      w.drum(0.04, 0.04, top - 0.66, top - 0.5, 6, p.iron, s * ARM)
      bowl(w, 0.22, s * ARM, top - 0.52, p, 43)
    }
  }
  if (tier === 3) {
    // a crown of blades round the great bowl
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2 + PI / 8
      w.add(new THREE.ConeGeometry(0.05, 0.34, 4), p.metal, [Math.sin(a) * r * 1.06, top + 0.34, Math.cos(a) * r * 1.06], [a, 0.25, 0])
    }
  }
  sunburst(j, top + 0.5, 0.78)
}

// ---- Gale: pennants

function pennant({ w, p, downwind }: Job, y: number, long: number, wide: number, i: number): void {
  const [c, s] = [Math.cos(downwind), Math.sin(downwind)]
  const g = new THREE.PlaneGeometry(1, 1, 14, 2)
  const { position } = g.attributes
  const from = 0.1
  for (let k = 0; k < position.count; k++) {
    const u = position.getX(k) + 0.5
    const v = position.getY(k)
    // it runs out to a point, snakes, and sinks a little on its way
    const [along, off] = [from + u * long, 0.12 * Math.sin(u * 6 + i * 1.3) * u]
    position.setXYZ(k, along * c + off * s, y + v * wide * (1 - 0.94 * u ** 1.4) - 0.3 * u * u, -along * s + off * c)
  }
  g.computeVertexNormals()
  w.add(g, i % 2 ? p.clothB : p.clothA, [0, 0, 0], [0, 0, 0], (x, _y, z) => {
    const u = Math.min(1, Math.max(0, (Math.hypot(x, z) - from) / long))
    const far = 0.26 * u
    return [far * s, 0.07 * u, far * c, u * 5 + i * 0.9]
  })
}

function gale(j: Job): void {
  const { w, f, p, tier, sign } = j
  const top = TOP.gale[tier]
  const y = plinth(j)
  mast(j, y, top, p.wood, 0.062)
  // a wind ring on top, the sign free in it
  const r = 0.3 + tier * 0.05
  w.ring(r, 0.035, p.metal, top + r, false).sign(f, r * 0.82, 0.04, sign, top + r, 0.003)
  w.drum(0.1, 0.06, top - 0.06, top + 0.06, 10, p.metal)
  const n = tier * 2
  for (let i = 0; i < n; i++) {
    const high = top - 0.42 - i * 0.44
    w.drum(0.105, 0.105, high - 0.03, high + 0.03, 8, p.metal)
    pennant(j, high, 2.5 + tier * 0.3 - i * 0.22, 0.42, i)
  }
  // a narrow cloth below them, with the sign
  const high = top - 0.42 - n * 0.44
  const half = 0.36 + tier * 0.03
  bar(j, half + 0.1, high, 0.1)
  cloth(j, half, high - 0.04, Math.min(1.9, high - y - 0.65), 'waves', 0.14)
  ribbons(j, half + 0.03, high - 0.02)
  if (tier === 3) for (const s of [-1, 1]) w.add(solid(smooth([[0, 0], [0.5, 0.22], [0.92, 0.66], [0.5, 0.42], [0, 0.26]].map(([a, b]) => [s * a, b] as const)), 0.05, 0.01), p.metal, [s * 0.06, top - 0.24, 0])
  sunburst(j, top + r, r + 0.14)
}

const BUILD: Readonly<Record<FactionId, (j: Job) => void>> = { tide, stone, flame, gale }
/** Where the wind over the yard carries pennants: the way cloth flies on the walls' poles (radians from +x towards -z). */
const WIND = -0.42

/** All standards of a growth. Null where there is none. */
export function standardsGeometry(f: FactionId, stands: readonly Stand[], { tier, honours }: Growth, p: Palette): THREE.BufferGeometry | null {
  const w = new Works()
  const sign: Paint = { ...p.metal, lamp: honours >= SHINE ? 0.9 : 0 }
  stands.forEach((s, i) => {
    w.at(s, i * 1.7)
    BUILD[f]({ w, f, p, tier, honours, sign, downwind: WIND - s.yaw })
  })
  return w.finish()
}

/** A card for each flame, laid out in the shader. Null where nothing burns. */
export function flamesGeometry(f: FactionId, stands: readonly Stand[], tier: Tier): THREE.BufferGeometry | null {
  const flames = flamesOf(f, tier)
  if (!flames.length || !stands.length) return null
  const position: number[] = []
  const card: number[] = []
  const index: number[] = []
  const v = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  stands.forEach((s, i) => flames.forEach((at, k) => {
    v.set(...at).multiplyScalar(s.scale).applyAxisAngle(up, s.yaw)
    const n = position.length / 3
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      position.push(s.x + v.x, v.y, s.z + v.z)
      card.push(a, b, 1, i * 3.1 + k * 1.9)
    }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('aCard', new THREE.Float32BufferAttribute(card, 4))
  g.setIndex(index)
  return g
}
