// What the squads carry and wear, by kind and tier: spears, focus staves, shields, mauls, body armour and helmets. The same
// shapes stand in the armory and are held in the yard. Each piece is one geometry on the `arms` material; its corners say
// what they are made of (`color`, and `aPlate`: metal, roughness, glow).
import * as THREE from 'three'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { block, joined, lashing, mapMetres, placed, pole, turned } from './pieces.ts'
import type { GearTier, SquadKind } from './rules.ts'

type Stuff = readonly [r: number, g: number, b: number, metal: number, rough: number, glow: number]

const hexStuff = (hex: number, k: number, metal: number, rough: number, glow = 0): Stuff => {
  const c = new THREE.Color(hex)
  return [c.r * k, c.g * k, c.b * k, metal, rough, glow]
}

const faded = (c: Stuff): Stuff => [c[0] * 0.45 + 0.085, c[1] * 0.45 + 0.07, c[2] * 0.45 + 0.05, c[3], c[4], c[5]]

interface Stock { shaft: Stuff; grip: Stuff; steel: Stuff; edge: Stuff; trim: Stuff; cloth: Stuff; leather: Stuff; glow: Stuff }

/** What a tier's smith and tailor work with. */
function stockOf(faction: FactionId, tier: GearTier): Stock {
  const { main, dark } = FACTION_COLORS[faction]
  const bright = [0.16, 0.2, 0.27, 0.36, 0.42][tier - 1]
  const cool = faction === 'flame' ? 0.82 : 1
  return {
    shaft: tier < 3 ? [0.24, 0.145, 0.07, 0, 0.72, 0] : tier < 5 ? [0.13, 0.07, 0.035, 0, 0.5, 0] : [0.05, 0.035, 0.03, 0, 0.36, 0],
    grip: [0.09, 0.05, 0.03, 0, 0.82, 0],
    steel: [bright, bright * 0.99, bright * (faction === 'tide' ? 1.1 : 0.97) * cool, 0.95, 0.52 - tier * 0.05, 0],
    edge: [bright * 1.6, bright * 1.6, bright * 1.62, 1, 0.24, 0],
    // plain iron, then brass, then the faction's own metal
    trim: tier < 3 ? [0.12, 0.115, 0.11, 0.9, 0.55, 0] : tier === 3 ? [0.36, 0.22, 0.08, 1, 0.42, 0] : [0.52, 0.33, 0.11, 1, 0.3, 0],
    // (dyed wool, worn and washed: the faction's colour with the sheep's still in it)
    cloth: faded(hexStuff(faction === 'gale' ? dark : main, faction === 'gale' ? 1.2 : 0.5, 0, 0.92)),
    leather: faction === 'flame' ? [0.07, 0.03, 0.02, 0, 0.62, 0] : [0.14, 0.075, 0.035, 0, 0.66, 0],
    glow: hexStuff(FACTION_COLORS[faction].accent, 0.5, 0, 0.25, 1),
  }
}

class Piece {
  private readonly parts: THREE.BufferGeometry[] = []
  add(shape: THREE.BufferGeometry, stuff: Stuff, at?: THREE.Matrix4): this {
    const g = shape.index ? shape.toNonIndexed() : shape
    if (g !== shape) shape.dispose()
    mapMetres(g, 0.5)
    if (at) g.applyMatrix4(at)
    const n = g.getAttribute('position').count
    const color = new Float32Array(n * 3)
    const plate = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      color.set([stuff[0], stuff[1], stuff[2]], i * 3)
      plate.set([stuff[3], stuff[4], stuff[5]], i * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(color, 3))
    g.setAttribute('aPlate', new THREE.BufferAttribute(plate, 3))
    this.parts.push(g)
    return this
  }
  build(): THREE.BufferGeometry {
    return joined(this.parts)
  }
}

/** A flat blade with a ridge down both faces, its middle at the origin: outline as half-width by height. */
function bladeShape(outline: readonly (readonly [w: number, y: number])[], thick: number): { flat: THREE.BufferGeometry; edge: THREE.BufferGeometry } {
  const strip = (from: number, to: number): THREE.BufferGeometry => {
    const p: number[] = []
    const at = (i: number, k: number, side: number, face: number): [number, number, number] => {
      const [w, y] = outline[i]
      return [side * w * k, y, face * thick * (1 - k) * (w > 0.004 ? 1 : 0)]
    }
    for (let i = 0; i < outline.length - 1; i++) for (const side of [-1, 1]) for (const face of [-1, 1]) {
      const a = at(i, from, side, face)
      const b = at(i + 1, from, side, face)
      const c = at(i + 1, to, side, face)
      const d = at(i, to, side, face)
      p.push(...(side * face > 0 ? [...a, ...d, ...c, ...a, ...c, ...b] : [...a, ...c, ...d, ...a, ...b, ...c]))
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((p.length / 3) * 2), 2))
    g.computeVertexNormals()
    return g
  }
  return { flat: strip(0, 0.76), edge: strip(0.76, 1) }
}

/** Pole arms stand along +y with the hand at the origin; their foot is this far below it. */
export const POLE_FOOT = 1.16

function shaft(p: Piece, s: Stock, top: number, r: number, tier: GearTier): void {
  p.add(pole(r, top + POLE_FOOT, 10, r * 0.88), s.shaft, placed(0, -POLE_FOOT, 0))
  // a shoe on its foot, and a leather wrap where it is held
  p.add(turned([[0.001, 0], [r * 0.7, 0.03], [r * 1.25, 0.12], [r * 1.15, 0.15]], 10), s.trim, placed(0, -POLE_FOOT, 0))
  p.add(turned([[r * 1.02, -0.11], [r * 1.16, -0.1], [r * 1.16, 0.1], [r * 1.02, 0.11]], 10), s.grip)
  if (tier >= 4) for (const y of [-0.55, 0.42]) p.add(turned([[r, -0.02], [r * 1.35, 0], [r, 0.02]], 10), s.trim, placed(0, y, 0))
}

function spear(p: Piece, s: Stock, tier: GearTier): void {
  const top = 0.95 + tier * 0.03
  shaft(p, s, top, 0.0165, tier)
  const long = 0.2 + tier * 0.035
  const wide = 0.028 + tier * 0.004
  const lines: [number, number][] = [[0.01, 0], [wide, long * 0.24], [wide * 0.86, long * 0.5], [wide * 0.5, long * 0.82], [0, long]]
  const { flat, edge } = bladeShape(lines, 0.011)
  p.add(turned([[0.021, -0.16], [0.02, -0.02], [0.012, 0.04]], 8), s.steel, placed(0, top, 0))
  p.add(flat, s.steel, placed(0, top, 0)).add(edge, s.edge, placed(0, top, 0))
  if (tier >= 2) p.add(lashing(0.022, 0, 3, 8), s.cloth, placed(0, top - 0.2, 0))
  // wings, then the broad lugs of a partisan
  if (tier >= 3) for (const side of [-1, 1]) {
    const w = bladeShape([[0.012, 0], [0.02, 0.03], [0.012, 0.075], [0, 0.11 + (tier - 3) * 0.03]], 0.007)
    const at = placed(side * 0.012, top + 0.012, 0, 0, 0, -side * (tier >= 4 ? 0.95 : 1.25))
    p.add(w.flat, s.steel, at).add(w.edge, s.edge, at)
  }
  // a tassel below the head stops what runs down a blade
  if (tier >= 2) p.add(turned([[0.02, 0], [0.034, -0.05], [0.026, -0.15 - tier * 0.012], [0.001, -0.14]], 9), s.cloth, placed(0, top - 0.2, 0))
  if (tier === 5) p.add(new THREE.OctahedronGeometry(0.014).scale(0.8, 2.2, 1.1), s.glow, placed(0, top + long * 0.34, 0))
}

function focus(p: Piece, s: Stock, tier: GearTier): void {
  const top = 0.62 + tier * 0.02
  shaft(p, s, top, 0.0155, tier)
  // the faction's stone, held in a cage that gets finer with every tier
  const r = 0.042 + tier * 0.005
  const y = top + r + 0.045
  p.add(new THREE.IcosahedronGeometry(r, 1).scale(0.82, 1.25, 0.82), s.glow, placed(0, y, 0, 0.2, 0.4))
  p.add(turned([[0.018, -0.12], [0.022, -0.02], [0.036, 0.02], [0.02, 0.03]], 10), s.trim, placed(0, top, 0))
  const claws = tier === 1 ? 3 : tier < 4 ? 4 : 5
  for (let i = 0; i < claws; i++) {
    const a = (i / claws) * Math.PI * 2
    const out = r * 1.2
    const reach = tier === 3 ? 1.9 : 1.15
    const curve = new THREE.CatmullRomCurve3([[0.02, 0], [out, r * 0.8], [out * 1.04, r * 1.7], [out * (tier === 3 ? 1.5 : 0.62), r * (1.3 + reach)]].map(([d, h]) => new THREE.Vector3(Math.cos(a) * d, top + h, Math.sin(a) * d)))
    p.add(new THREE.TubeGeometry(curve, 7, 0.0055, 5), tier === 1 ? s.leather : s.steel)
  }
  if (tier === 1) p.add(lashing(0.022, top - 0.03, 4, 8), s.leather)
  if (tier >= 4) p.add(new THREE.TorusGeometry(r * 1.75, 0.0065, 6, 26), s.trim, placed(0, y, 0))
  if (tier === 5) {
    p.add(new THREE.TorusGeometry(r * 1.75, 0.0065, 6, 26), s.trim, placed(0, y, 0, 0, Math.PI / 2))
    for (const side of [-1, 1]) p.add(new THREE.OctahedronGeometry(0.013), s.glow, placed(side * r * 1.75, y, 0))
  }
  if (tier >= 2) for (const side of [-1, 1]) p.add(block(0.022, 0.2, 0.004, 0.001), s.cloth, placed(side * 0.02, top - 0.2, 0.012, 0.05, 0, side * 0.12))
}

function maul(p: Piece, s: Stock, tier: GearTier): void {
  const top = 0.56
  shaft(p, s, top, 0.021, tier)
  const w = 0.24 + tier * 0.012
  const h = 0.13 + tier * 0.006
  // langets down the shaft, a head let onto it, and a wedge to hold it there
  for (const side of [-1, 1]) p.add(block(0.012, 0.3, 0.028, 0.003), s.steel, placed(side * 0.024, top - 0.12, 0))
  p.add(block(w, h, h, 0.018), s.steel, placed(0, top, 0))
  p.add(block(0.055, h + 0.03, h + 0.03, 0.012), s.trim, placed(0, top, 0))
  for (const side of tier >= 3 ? [1] : [-1, 1]) p.add(new THREE.CylinderGeometry(h * 0.62, h * 0.56, 0.05, tier >= 2 ? 8 : 4).rotateZ(Math.PI / 2), s.edge, placed(side * (w / 2 + 0.02), top, 0, Math.PI / 8))
  if (tier >= 3) {
    // a beak behind, for prying
    p.add(new THREE.ConeGeometry(h * 0.5, 0.2, 4).rotateY(Math.PI / 4).rotateZ(Math.PI / 2), s.edge, placed(-w / 2 - 0.1, top - 0.012, 0, 0, 0, 0.12))
  }
  if (tier >= 4) p.add(turned([[0.024, 0], [0.028, 0.04], [0.001, 0.2]], 4), s.edge, placed(0, top + h / 2, 0))
  if (tier === 5) for (const side of [-1, 1]) p.add(block(w * 0.62, 0.012, 0.006, 0.002), s.glow, placed(0, top, side * (h / 2 + 0.002)))
}

export const SHIELD_SIZE = { w: 0.6, h: 1.08, bow: 0.1 } as const

/** The bearers' tall shield, facing +z, its middle at the origin: bowed round the body, cut to a shallow point below. */
function tallShield(p: Piece, s: Stock, tier: GearTier): void {
  const { w, h, bow } = SHIELD_SIZE
  const foot = (x: number): number => -h / 2 - 0.09 * (1 - Math.min(1, Math.abs(x) / (w / 2)) ** 1.6)
  const head = (x: number): number => h / 2 - 0.035 * Math.min(1, Math.abs(x) / (w / 2)) ** 2
  const z = (x: number): number => bow * (1 - (x / (w / 2)) ** 2)
  const board = (x0: number, x1: number, y0: (x: number) => number, y1: (x: number) => number, out: number, thick: number, nx = 3): THREE.BufferGeometry => {
    const g = new THREE.BoxGeometry(1, 1, 1, nx, 8, 1)
    const pos = g.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      const x = x0 + (x1 - x0) * (pos.getX(i) + 0.5)
      const u = pos.getY(i) + 0.5
      pos.setXYZ(i, x, y0(x) + (y1(x) - y0(x)) * u, z(x) + out + pos.getZ(i) * thick)
    }
    g.computeVertexNormals()
    return g
  }
  const planks = 5
  for (let i = 0; i < planks; i++) {
    const x0 = -w / 2 + (w * i) / planks
    const k = 0.86 + ((i * 37) % 5) * 0.06
    const wood = [s.shaft[0] * 0.62, s.shaft[1] * 0.58, s.shaft[2] * 0.55, 0, 0.78, 0]
    p.add(board(x0 + 0.002, x0 + w / planks - 0.002, foot, head, 0, 0.018), tier >= 4 ? s.steel : [wood[0] * k, wood[1] * k, wood[2] * k, 0, wood[4], 0])
  }
  // the squad's side painted on, then iron: rim, straps, boss
  if (tier >= 2) p.add(board(-w * 0.13, w * 0.13, foot, head, 0.0105, 0.006), s.cloth)
  const rim: THREE.Vector3[] = []
  for (let i = 0; i <= 10; i++) rim.push(new THREE.Vector3(-w / 2 + (w * i) / 10, head(-w / 2 + (w * i) / 10), z(-w / 2 + (w * i) / 10)))
  for (let i = 10; i >= 0; i--) rim.push(new THREE.Vector3(-w / 2 + (w * i) / 10, foot(-w / 2 + (w * i) / 10), z(-w / 2 + (w * i) / 10)))
  p.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, true, 'catmullrom', 0.1), 44, tier === 1 ? 0.011 : 0.0145, 5, true), tier === 1 ? s.leather : s.trim)
  for (const y of tier >= 3 ? [-0.3, 0, 0.3] : tier === 2 ? [0] : [0.28, -0.28]) p.add(board(-w / 2 + 0.01, w / 2 - 0.01, () => y - 0.022, () => y + 0.022, 0.014, 0.007, 7), tier === 1 ? s.leather : s.trim)
  const boss = (r: number): THREE.BufferGeometry => turned([[r, 0], [r * 0.96, 0.014], [r * 0.72, 0.045], [r * 0.34, 0.064], [0.001, 0.07]], 16).rotateX(Math.PI / 2)
  p.add(boss(tier === 1 ? 0.07 : 0.095), tier >= 4 ? s.trim : s.steel, placed(0, 0, bow + 0.016))
  if (tier >= 2) for (const y of [-0.42, 0.42]) for (const x of [-0.24, 0.24]) p.add(new THREE.SphereGeometry(0.012, 6, 4), s.trim, placed(x, y, z(x) + 0.012))
  if (tier >= 4) for (const y of [-0.17, 0.17]) p.add(new THREE.OctahedronGeometry(0.05, 0).scale(1, 1.5, 0.35), s.trim, placed(0, y * 1.15, bow + 0.016))
  if (tier === 5) p.add(new THREE.OctahedronGeometry(0.03, 1).scale(1, 1, 0.6), s.glow, placed(0, 0, bow + 0.09))
  // straps for the arm behind
  for (const y of [-0.13, 0.13]) p.add(new THREE.TorusGeometry(0.055, 0.009, 4, 10, Math.PI), s.leather, placed(0, y, bow - 0.014, 0, Math.PI, Math.PI / 2))
}

/** What a kind carries at a tier; for the bearers this is the shield, and their spear is `sidearm`. */
export function weaponShape(faction: FactionId, kind: SquadKind, tier: GearTier): THREE.BufferGeometry {
  const p = new Piece()
  const s = stockOf(faction, tier)
  if (kind === 'infantry') spear(p, s, tier)
  else if (kind === 'skirmisher') focus(p, s, tier)
  else if (kind === 'breaker') maul(p, s, tier)
  else tallShield(p, s, tier)
  return p.build()
}

/** The bearers' plain spear. */
export function sidearmShape(faction: FactionId, tier: GearTier): THREE.BufferGeometry {
  const p = new Piece()
  spear(p, stockOf(faction, tier), Math.min(2, tier) as GearTier)
  return p.build()
}

/** An open helmet, its rim round the origin (the brow's height), looking along +z. Fits a head 0.2 m deep. */
function helmet(p: Piece, s: Stock, kind: SquadKind, tier: GearTier, y: number): void {
  const at = (x: number, dy: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 => placed(x, y + dy, z, rx, ry, rz)
  const steel = tier === 1 ? s.leather : s.steel
  const trim = tier === 1 ? s.grip : s.trim
  const tall = kind === 'breaker' ? 0.112 : kind === 'shield' ? 0.128 : 0.122
  p.add(turned([[0.118, -0.02], [0.121, 0.03], [0.108, 0.075], [0.078, tall - 0.014], [0.03, tall + 0.012], [0.001, tall + 0.016]], 20).scale(0.94, 1, 1.1), steel, at(0, 0, 0))
  p.add(new THREE.TorusGeometry(0.12, 0.0075, 5, 24).rotateX(Math.PI / 2).scale(0.94, 1, 1.1), trim, at(0, -0.014, 0))
  // two straps over the crown where its quarters meet, riveted down
  for (const yaw of [0, Math.PI / 2]) {
    p.add(turned([[0.1215, 0], [0.1235, 0.03], [0.1105, 0.0765], [0.0805, tall - 0.011], [0.03, tall + 0.0155], [0.001, tall + 0.0185]], 20).applyMatrix4(new THREE.Matrix4().makeScale(0.13, 1, 1)), trim, at(0, 0, 0, 0, yaw).scale(yaw ? new THREE.Vector3(1.1, 1, 0.94) : new THREE.Vector3(1, 1, 1.1)))
  }
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * Math.PI * 2
    p.add(new THREE.SphereGeometry(0.0062, 5, 3), trim, at(Math.sin(a) * 0.121 * 0.94, 0.012, Math.cos(a) * 0.121 * 1.1))
  }
  // the neck is covered by plates that lap like shingles
  const laps = kind === 'skirmisher' ? 1 : 1 + Math.min(2, tier - 1)
  for (let i = 0; i < laps; i++) {
    const g = new THREE.CylinderGeometry(0.121 + i * 0.013, 0.137 + i * 0.013, 0.05, 18, 1, true, Math.PI * 0.32, Math.PI * 1.36).scale(0.94, 1, 1.1)
    // (open sheets: give them a back)
    const back = g.clone()
    back.scale(0.97, 1, 0.97)
    const ix = back.index!
    for (let k = 0; k < ix.count; k += 3) {
      const a = ix.getX(k)
      ix.setX(k, ix.getX(k + 1))
      ix.setX(k + 1, a)
    }
    back.computeVertexNormals()
    p.add(g, steel, at(0, -0.045 - i * 0.04, 0)).add(back, s.leather, at(0, -0.045 - i * 0.04, 0))
  }
  if (kind === 'infantry' || kind === 'shield') p.add(turned([[0.012, 0], [0.016, 0.03], [0.001, 0.1 + tier * 0.012]], 8), trim, at(0, tall, 0))
  if (kind === 'infantry' && tier >= 3) p.add(block(0.026, 0.05 + tier * 0.006, 0.23, 0.01), s.cloth, at(0, tall - 0.005, -0.02, -0.25))
  if (kind === 'shield' && tier >= 2) p.add(block(0.02, 0.085, 0.012, 0.004), trim, at(0, -0.045, 0.134, 0.06))
  if (kind === 'breaker') p.add(new THREE.CylinderGeometry(0.128, 0.19, 0.03, 20, 1).scale(0.95, 1, 1.08), steel, at(0, -0.012, 0))
  if (kind === 'skirmisher' && tier >= 2) for (const side of [-1, 1]) p.add(new THREE.ConeGeometry(0.018, 0.11 + tier * 0.01, 5).scale(1, 1, 0.45), trim, at(side * 0.112, 0.075, -0.02, -0.5, 0, -side * 0.32))
  if (tier === 5) p.add(new THREE.OctahedronGeometry(0.017).scale(1, 1.5, 0.6), s.glow, at(0, 0.045, 0.131))
}

export function helmetShape(faction: FactionId, kind: SquadKind, tier: GearTier): THREE.BufferGeometry {
  const p = new Piece()
  helmet(p, stockOf(faction, tier), kind, tier, 0)
  return p.build()
}

/** A body's outline at a height: half-width and half-depth (metres). */
const TORSO: readonly (readonly [y: number, w: number, d: number])[] = [[0.86, 0.19, 0.135], [0.95, 0.176, 0.125], [1.06, 0.168, 0.122], [1.18, 0.19, 0.14], [1.3, 0.208, 0.15], [1.4, 0.196, 0.128], [1.46, 0.13, 0.095], [1.48, 0.085, 0.08]]

function torso(y0: number, y1: number, out: number, rows: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1, 1, 1, 26, rows, true)
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const y = y0 + (y1 - y0) * (pos.getY(i) + 0.5)
    let k = 0
    while (k < TORSO.length - 2 && TORSO[k + 1][0] < y) k++
    const [a, b] = [TORSO[k], TORSO[k + 1]]
    const u = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])))
    const s = u * u * (3 - 2 * u)
    const x = pos.getX(i)
    const z = pos.getZ(i)
    // squarer than an ellipse, as ribs are
    const q = Math.pow(Math.pow(Math.abs(x), 2.5) + Math.pow(Math.abs(z), 2.5), -1 / 2.5)
    pos.setXYZ(i, x * q * (a[1] + (b[1] - a[1]) * s + out), y, z * q * (a[2] + (b[2] - a[2]) * s + out))
  }
  g.computeVertexNormals()
  return g
}

/** A suit on its wooden stand, foot at the ground, facing +z. */
export function armorShape(faction: FactionId, kind: SquadKind, tier: GearTier): THREE.BufferGeometry {
  const p = new Piece()
  const s = stockOf(faction, tier)
  const wood: Stuff = [0.2, 0.125, 0.065, 0, 0.78, 0]
  for (const yaw of [Math.PI / 4, -Math.PI / 4]) p.add(block(0.62, 0.055, 0.07, 0.012), wood, placed(0, 0.03, 0, 0, yaw))
  p.add(pole(0.03, 1.62, 8), wood)
  p.add(pole(0.026, 0.5, 8).rotateZ(Math.PI / 2), wood, placed(0.25, 1.39, 0))
  p.add(new THREE.SphereGeometry(0.088, 12, 9).scale(0.9, 1.2, 1), wood, placed(0, 1.66, 0))
  const under = tier < 3 ? s.cloth : s.leather
  p.add(torso(0.84, 1.48, 0, 9), under)
  // what goes over it: quilting, studs, bands, lamellae or whole plate
  if (tier === 1) for (let i = 0; i < 6; i++) p.add(torso(0.9 + i * 0.088, 0.965 + i * 0.088, 0.011, 3), kind === 'breaker' || kind === 'shield' ? s.leather : under)
  else if (kind === 'shield' || (kind === 'skirmisher' && tier >= 3)) {
    // small plates laced in rows, each row over the one below
    const rows = kind === 'shield' ? 8 : 6
    for (let r = 0; r < rows; r++) {
      const y = 0.9 + r * (0.48 / rows)
      p.add(torso(y, y + 0.48 / rows + 0.014, 0.014 + (r % 2) * 0.003, 1), r % 2 ? s.steel : tier >= 4 ? s.trim : s.leather)
      for (let i = 0; i < 9; i++) {
        const a = (i / 9 - 0.5) * 2.5
        const [, w, d] = TORSO[Math.min(5, 1 + Math.floor(r / 2))]
        p.add(new THREE.SphereGeometry(0.007, 5, 3), s.trim, placed(Math.sin(a) * (w + 0.018), y + 0.03, Math.cos(a) * (d + 0.024)))
      }
    }
  } else {
    p.add(torso(1.06, 1.45, 0.016, 7), tier === 2 ? s.leather : s.steel)
    const bands = tier >= 4 ? 2 : 3
    for (let i = 0; i < bands; i++) p.add(torso(0.9 + i * 0.06, 0.975 + i * 0.06, 0.02 + (bands - i) * 0.004, 1), tier === 2 ? s.leather : s.steel)
    if (tier === 2) for (let r = 0; r < 4; r++) for (let i = 0; i < 7; i++) {
      const a = (i / 7 - 0.43) * 2.3
      const [, w, d] = TORSO[2 + Math.min(3, r)]
      p.add(new THREE.SphereGeometry(0.009, 5, 3), s.trim, placed(Math.sin(a) * (w + 0.018), 1.08 + r * 0.095, Math.cos(a) * (d + 0.026)))
    }
    if (tier >= 4) p.add(block(0.018, 0.3, 0.014, 0.005), s.trim, placed(0, 1.23, 0.163, -0.02))
  }
  p.add(torso(1.018, 1.058, 0.026, 1), s.grip).add(block(0.055, 0.05, 0.014, 0.006), s.trim, placed(0, 1.037, 0.155))
  p.add(torso(1.43, 1.485, 0.016, 2), tier < 3 ? s.leather : s.trim)
  // shoulders and skirt: lames that lap, more of them for the heavy kinds
  const lames = tier === 1 ? 1 : kind === 'skirmisher' ? 2 : 3
  const plate = tier < 3 ? s.leather : s.steel
  for (const side of [-1, 1]) {
    for (let i = 0; i < lames; i++) {
      const g = new THREE.SphereGeometry(0.1 - i * 0.005, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.9, 0.7, 1.05)
      p.add(g, i % 2 && tier >= 4 ? s.trim : plate, placed(side * (0.225 + i * 0.028), 1.385 - i * 0.05, 0, 0, 0, -side * (0.35 + i * 0.22)))
    }
    if (tier >= 4) p.add(new THREE.SphereGeometry(0.014, 7, 5), s.trim, placed(side * 0.27, 1.435, 0.06))
  }
  const panels = 7
  const skirt = kind === 'skirmisher' ? 0.17 : 0.24
  for (let i = 0; i < panels; i++) {
    const a = ((i + 0.5) / panels) * Math.PI * 2
    for (let r = 0; r < (tier === 1 ? 1 : 2); r++) {
      const drop = (skirt / 2) * r
      p.add(block(0.145, tier === 1 ? skirt : skirt / 2 + 0.02, 0.012, 0.004), tier < 3 ? s.leather : r ? s.steel : s.trim, placed(Math.sin(a) * (0.2 + drop * 0.18), 0.84 - drop - (tier === 1 ? skirt / 2 - 0.04 : 0.02), Math.cos(a) * (0.15 + drop * 0.18), -0.16, a, 0))
    }
  }
  if (tier === 5) p.add(new THREE.OctahedronGeometry(0.026, 1).scale(1, 1.2, 0.5), s.glow, placed(0, 1.3, 0.176))
  if (tier >= 3) p.add(block(0.12, 0.42, 0.007, 0.002), s.cloth, placed(0, 0.73, 0.185, -0.1))
  helmet(p, s, kind, tier, 1.7)
  return p.build()
}
