// The eight goods as geometry, two to a mesh (see goods.ts), made of plain numbers: no file, no canvas. Each corner carries
// its colour (with the shade of the corners and of the ground already in it), its surface and which of the two it is.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng, type Rng } from '../../bases/core/index.ts'
import type { ThemeColors } from '../../bases/city-details/street-props/index.ts'
import type { Kind } from './place.ts'

/** Which goods share an InstancedMesh. */
export const PAIRS: readonly (readonly [Kind, Kind])[] = [['coals', 'tools'], ['arms', 'shields'], ['crates', 'barrel'], ['cloth', 'amphorae']]

/** Channels of the grain picture (paint.ts). */
const GRAIN = { wood: 0, pitted: 1, woven: 2, glazed: 3 } as const

interface Surface { color: number; rough: number; metal: number; grain: number; glow?: number; dye?: 0 | 1 }
type V3 = readonly [number, number, number]

const UP = new THREE.Vector3(0, 1, 0)

/** Gathers one kind's pieces. */
class Bench {
  readonly parts: THREE.BufferGeometry[] = []
  private readonly rnd: Rng
  private readonly part: number

  constructor(part: number) {
    this.part = part
    this.rnd = makeRng(part * 131 + 71)
  }

  /** `size`: metres one turn of the piece's own uv covers. */
  add(g: THREE.BufferGeometry, s: Surface, size: readonly [number, number] = [1, 1]): void {
    const flat = g.index ? g.toNonIndexed() : g
    if (flat !== g) g.dispose()
    const { position, normal, uv } = flat.attributes
    const n = position.count
    const c = new THREE.Color(s.color).multiplyScalar(s.glow ? 1 : 0.88 + this.rnd() * 0.24)
    const [du, dv] = [this.rnd(), this.rnd()]
    const color = new Float32Array(n * 3)
    const finish = new Float32Array(n * 4)
    const part = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      // the ground takes the light from a thing's foot, and most from what looks down
      const y = position.getY(i)
      const shade = s.glow ? 1 : (0.55 + 0.45 * THREE.MathUtils.smoothstep(y, -0.02, 0.32)) * (0.86 + 0.14 * normal.getY(i))
      color.set([c.r * shade, c.g * shade, c.b * shade], i * 3)
      finish.set([s.rough, s.metal, s.glow ?? 0, s.grain], i * 4)
      part.set([this.part, s.dye ?? 0], i * 2)
      uv.setXY(i, uv.getX(i) * size[0] * 1.6 + du, uv.getY(i) * size[1] * 1.6 + dv)
    }
    flat.setAttribute('color', new THREE.BufferAttribute(color, 3))
    flat.setAttribute('aFinish', new THREE.BufferAttribute(finish, 4))
    flat.setAttribute('aPart', new THREE.BufferAttribute(part, 2))
    this.parts.push(flat)
  }

  /** A box whose grain runs along its longest side, about its middle. */
  box(s: Surface, at: V3, w: number, h: number, d: number, turn: V3 = [0, 0, 0]): void {
    const long = Math.max(w, h, d)
    const g = long === h ? new THREE.BoxGeometry(w, h, d) : long === w ? new THREE.BoxGeometry(h, w, d).rotateZ(-Math.PI / 2) : new THREE.BoxGeometry(w, d, h).rotateX(Math.PI / 2)
    this.put(g, s, at, turn, [Math.min(w, h, d) * 2, long])
  }

  /** A round bar from `a` to `b`. */
  bar(s: Surface, a: V3, b: V3, r: number, r2 = r, sides = 7): void {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)]
    const way = q.clone().sub(p)
    const long = way.length()
    const g = new THREE.CylinderGeometry(r2, r, long, sides)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, way.normalize())).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2)
    this.add(g, s, [r * 6.3, long])
  }

  /** Turned on the wheel: [radius, height] from the foot up. */
  lathe(s: Surface, at: V3, line: readonly (readonly [number, number])[], sides = 12): void {
    this.put(new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(r, y)), sides), s, at, [0, 0, 0], [1, 1])
  }

  put(g: THREE.BufferGeometry, s: Surface, at: V3, turn: V3 = [0, 0, 0], size: readonly [number, number] = [1, 1]): void {
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(...at))
    this.add(g, s, size)
  }
}

/** A flat blade, edge to the sides, standing on its guard at the origin, its point up. */
function blade(long: number, wide: number, thick: number): THREE.BufferGeometry {
  const w = wide / 2
  const t = thick / 2
  const y = long - wide * 1.6
  // four faces from the ridge to the edges, front and back, and the point
  const v = (x: number, h: number, z: number): V3 => [x, h, z]
  const tri: V3[] = []
  for (const s of [1, -1]) {
    const quad = (a: V3, b: V3, c: V3, d: V3): void => void tri.push(...(s > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]))
    quad(v(-w, 0, 0), v(0, 0, s * t), v(0, y, s * t), v(-w, y, 0))
    quad(v(0, 0, s * t), v(w, 0, 0), v(w, y, 0), v(0, y, s * t))
    const tip = v(0, long, 0)
    tri.push(...(s > 0 ? [v(-w, y, 0), v(0, y, t), tip, v(0, y, t), v(w, y, 0), tip] : [v(0, y, -t), v(-w, y, 0), tip, v(w, y, 0), v(0, y, -t), tip]))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flat(), 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(tri.flatMap(([x, h]) => [x, h]), 2))
  g.computeVertexNormals()
  return g
}

interface Palette { wood: Surface; dark: Surface; iron: Surface; steel: Surface; quenched: Surface; trim: Surface; leather: Surface; rope: Surface; clay: Surface; glaze: Surface; dyed: Surface; linen: Surface; stone: Surface }

function palette(c: ThemeColors): Palette {
  return {
    wood: { color: c.wood, rough: 0.82, metal: 0, grain: GRAIN.wood },
    dark: { color: c.woodDark, rough: 0.78, metal: 0, grain: GRAIN.wood },
    iron: { color: c.iron, rough: 0.56, metal: 0.8, grain: GRAIN.pitted },
    steel: { color: c.steel, rough: 0.3, metal: 0.95, grain: GRAIN.pitted },
    // steel straight out of the trough: blue where it was hottest
    quenched: { color: 0x5c6f96, rough: 0.27, metal: 0.95, grain: GRAIN.pitted },
    trim: { color: c.trim, rough: 0.4, metal: 0.85, grain: GRAIN.pitted },
    leather: { color: c.leather, rough: 0.7, metal: 0, grain: GRAIN.glazed },
    rope: { color: c.rope, rough: 0.95, metal: 0, grain: GRAIN.woven },
    clay: { color: c.clay, rough: 0.74, metal: 0, grain: GRAIN.glazed },
    glaze: { color: c.clothB, rough: 0.4, metal: 0, grain: GRAIN.glazed },
    dyed: { color: 0xffffff, rough: 0.92, metal: 0, grain: GRAIN.woven, dye: 1 },
    linen: { color: c.clothB, rough: 0.94, metal: 0, grain: GRAIN.woven },
    stone: { color: c.stoneDark, rough: 0.9, metal: 0, grain: GRAIN.pitted },
  }
}

type Build = (b: Bench, p: Palette) => void

const BUILD: Readonly<Record<Kind, Build>> = {
  /** An iron basket on three legs, heaped with live coals. */
  coals(b, p) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5
      const [x, z] = [Math.sin(a), Math.cos(a)]
      b.bar(p.iron, [x * 0.4, 0, z * 0.4], [x * 0.27, 0.62, z * 0.27], 0.024, 0.02, 6)
    }
    b.put(new THREE.TorusGeometry(0.335, 0.014, 5, 18), p.iron, [0, 0.26, 0], [Math.PI / 2, 0, 0], [2.1, 0.1])
    // the pan, inside and out
    b.lathe(p.iron, [0, 0.52, 0], [[0, 0], [0.2, 0.015], [0.32, 0.12], [0.38, 0.27], [0.4, 0.27], [0.4, 0.3], [0.36, 0.3], [0.33, 0.2], [0, 0.17]], 16)
    b.put(new THREE.TorusGeometry(0.4, 0.02, 5, 20), p.iron, [0, 0.81, 0], [Math.PI / 2, 0, 0], [2.4, 0.1])
    const rnd = makeRng(91)
    for (let i = 0; i < 30; i++) {
      const r = 0.31 * Math.sqrt((i + 0.4) / 30)
      const a = i * 2.39996
      const size = 0.058 + rnd() * 0.034
      const y = 0.79 + (1 - r / 0.31) * 0.1
      const hot = i < 21 ? 0.75 + rnd() * 0.6 : 0.22 + rnd() * 0.3
      const lump = new THREE.IcosahedronGeometry(size, 0).scale(1, 0.75, 1.15)
      b.put(lump, { color: hot > 0.6 ? 0x2a1210 : 0x1c1817, rough: 0.95, metal: 0, grain: GRAIN.pitted, glow: hot }, [Math.sin(a) * r, y, Math.cos(a) * r], [rnd() * 3, rnd() * 3, rnd() * 3], [size * 5, size * 5])
    }
    // a poker left in the fire: its end has the colour of the coals
    b.bar(p.iron, [0.34, 0.97, 0.2], [0.16, 0.88, 0.09], 0.012, 0.012, 6)
    b.bar({ ...p.iron, color: 0xa03a10, glow: 1.1 }, [0.16, 0.88, 0.09], [0.03, 0.82, 0.02], 0.013, 0.011, 6)
  },

  /** A trestle at the anvil's height: hammers, tongs, and two blades just quenched. */
  tools(b, p) {
    for (const s of [-1, 1]) {
      for (const k of [-1, 1]) b.box(p.dark, [s * 0.44, 0.37, k * 0.17], 0.075, 0.76, 0.075, [k * -0.1, 0, 0])
      b.box(p.wood, [s * 0.44, 0.24, 0], 0.05, 0.07, 0.4)
    }
    b.box(p.wood, [0, 0.24, 0], 0.86, 0.06, 0.05)
    for (const [i, z] of [-0.185, 0, 0.185].entries()) b.box(i % 2 ? p.wood : p.dark, [0, 0.78, z], 1.08, 0.055, 0.178)
    b.box(p.iron, [0, 0.755, 0.279], 1.08, 0.03, 0.012)
    const top = 0.81
    // a small stake anvil at one end
    b.box(p.steel, [-0.38, top + 0.035, 0.02], 0.13, 0.07, 0.13)
    b.box(p.iron, [-0.38, top + 0.1, 0.02], 0.07, 0.07, 0.09)
    b.box(p.steel, [-0.38, top + 0.165, 0.02], 0.13, 0.065, 0.2)
    b.put(new THREE.ConeGeometry(0.046, 0.14, 8), p.steel, [-0.38, top + 0.17, 0.18], [Math.PI / 2, 0, 0], [0.3, 0.14])
    // hammers: head and shaft
    for (const [x, z, yaw, k] of [[-0.1, 0.13, 0.25, 1], [0.08, 0.16, -0.2, 0.8]] as const) {
      const [s, c] = [Math.sin(yaw), Math.cos(yaw)]
      b.box(p.steel, [x, top + 0.032 * k, z], 0.14 * k, 0.062 * k, 0.062 * k, [0, yaw, 0])
      b.bar(p.wood, [x, top + 0.03 * k, z], [x - s * 0.33 * k, top + 0.02, z - c * 0.33 * k], 0.015, 0.018, 6)
    }
    // tongs, a little open
    for (const s of [-1, 1]) {
      b.bar(p.iron, [0.22 + s * 0.045, top + 0.012, -0.22], [0.22, top + 0.02, 0.1], 0.01, 0.012, 6)
      b.bar(p.iron, [0.22, top + 0.02, 0.1], [0.22 - s * 0.04, top + 0.012, 0.19], 0.014, 0.011, 6)
    }
    b.bar(p.steel, [0.22, top, 0.1], [0.22, top + 0.04, 0.1], 0.017, 0.017, 8)
    // blades with no grip yet, on the boards
    for (const [i, x] of [0.36, 0.46].entries()) {
      b.put(blade(0.42, 0.055, 0.016), i ? p.steel : p.quenched, [x, top + 0.012, -0.2], [Math.PI / 2, 0, 0])
      b.box(p.quenched, [x, top + 0.01, -0.235], 0.018, 0.012, 0.08)
    }
    // on the rail below: chisels and a coil of wire
    for (const [i, x] of [-0.2, -0.13, -0.06].entries()) b.bar(i === 1 ? p.quenched : p.iron, [x, 0.28, 0.035], [x + 0.02, 0.46, 0.05], 0.011, 0.014, 6)
    b.put(new THREE.TorusGeometry(0.075, 0.012, 5, 14), p.trim, [0.2, 0.345, 0.04], [0.15, 0, 0], [0.5, 0.1])
  },

  /** A wooden rack: three swords, two spears and an axe, held by pegs. */
  arms(b, p) {
    for (const s of [-1, 1]) {
      b.box(p.dark, [s * 0.72, 0.62, -0.08], 0.09, 1.24, 0.09)
      b.box(p.dark, [s * 0.72, 0.045, 0], 0.11, 0.09, 0.64)
      b.box(p.wood, [s * 0.72, 0.24, 0.12], 0.05, 0.42, 0.05, [-0.72, 0, 0])
      b.box(p.iron, [s * 0.72, 1.2, -0.08], 0.1, 0.035, 0.1)
    }
    b.box(p.wood, [0, 1.06, -0.08], 1.5, 0.11, 0.06)
    b.box(p.wood, [0, 0.62, -0.08], 1.36, 0.09, 0.06)
    b.box(p.wood, [0, 0.12, 0.08], 1.36, 0.06, 0.2)
    b.box(p.dark, [0, 0.165, 0.17], 1.36, 0.04, 0.03)
    const lean = -0.13
    const spot = (x: number, y: number): V3 => [x, y, 0.1 + (y - 0.15) * Math.tan(lean)]
    for (const x of [-0.6, 0.6]) {
      b.bar(p.wood, spot(x, 0.15), spot(x, 1.56), 0.017, 0.015, 6)
      b.bar(p.iron, spot(x, 1.52), spot(x, 1.6), 0.022, 0.018, 7)
      b.put(blade(0.24, 0.07, 0.022), p.steel, spot(x, 1.59), [lean, 0, 0])
      b.bar(p.dyed, spot(x, 1.42), spot(x, 1.51), 0.026, 0.021, 7)
    }
    // swords, points down in the trough
    for (const [i, x] of [-0.36, -0.12, 0.12].entries()) {
      const y = 0.17
      b.put(blade(0.8, 0.066, 0.018), i === 1 ? p.quenched : p.steel, spot(x, y + 0.8), [Math.PI + lean, 0, 0])
      b.box(p.trim, spot(x, y + 0.815), 0.2, 0.032, 0.036, [lean, 0, 0])
      b.bar(p.leather, spot(x, y + 0.83), spot(x, y + 1.0), 0.016, 0.018, 7)
      b.put(new THREE.IcosahedronGeometry(0.027, 0), p.trim, spot(x, y + 1.02))
    }
    // the axe
    b.bar(p.wood, spot(0.36, 0.15), spot(0.36, 1.12), 0.018, 0.02, 6)
    const axe = new THREE.CylinderGeometry(0.15, 0.15, 0.022, 10, 1, false, 0.95, 1.3).rotateX(Math.PI / 2)
    b.put(axe, p.steel, spot(0.36, 1.0), [lean, 0, 0], [0.4, 0.2])
    b.box(p.iron, spot(0.36, 1.02), 0.06, 0.11, 0.045, [lean, 0, 0])
    for (const x of [-0.6, -0.36, -0.12, 0.12, 0.36, 0.6]) b.bar(p.iron, [x + 0.055, 1.07, -0.05], [x + 0.055, 1.085, 0.06], 0.009, 0.009, 5)
  },

  /** Three round shields leaning on a low rail, planked, rimmed and bossed. */
  shields(b, p) {
    for (const s of [-1, 1]) {
      b.box(p.dark, [s * 0.76, 0.42, -0.2], 0.08, 0.84, 0.08)
      b.box(p.dark, [s * 0.76, 0.04, -0.02], 0.1, 0.08, 0.6)
    }
    b.box(p.wood, [0, 0.72, -0.2], 1.62, 0.09, 0.06)
    b.box(p.wood, [0, 0.1, 0.17], 1.52, 0.07, 0.07)
    const tilt = -0.27
    for (const [i, x] of [-0.51, 0, 0.51].entries()) {
      const r = i === 1 ? 0.3 : 0.255
      const mid = new THREE.Matrix4().makeRotationX(tilt).setPosition(x, 0.13 + r, 0.13 - r * 0.28)
      const on = (g: THREE.BufferGeometry, s: Surface, size: readonly [number, number]): void => b.add(g.applyMatrix4(mid), s, size)
      // boards across a shallow dome: dyed, the middle one with a bare cross board
      on(new THREE.SphereGeometry(r * 1.9, 14, 3, 0, Math.PI * 2, 0, Math.asin(1 / 1.9)).translate(0, -r * 1.9 * Math.cos(Math.asin(1 / 1.9)), 0).rotateX(Math.PI / 2), { ...p.dyed, rough: 0.7, grain: GRAIN.wood }, [1, 0.5])
      on(new THREE.CircleGeometry(r, 14).rotateY(Math.PI), p.wood, [r * 2, r * 2])
      on(new THREE.TorusGeometry(r, 0.018, 5, 18), i === 1 ? p.trim : p.iron, [r * 6, 0.1])
      on(new THREE.SphereGeometry(0.068, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).translate(0, 0, r * 0.25), p.steel, [0.4, 0.1])
      on(new THREE.TorusGeometry(0.072, 0.011, 4, 12).translate(0, 0, r * 0.27), p.trim, [0.4, 0.1])
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2
        on(new THREE.IcosahedronGeometry(0.013, 0).translate(Math.sin(a) * r * 0.82, Math.cos(a) * r * 0.82, r * 0.12), p.trim, [0.1, 0.1])
      }
    }
  },

  /** Two crates and a smaller one on top, planked and framed; one stands open on straw. */
  crates(b, p) {
    const crate = (x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, open: boolean): void => {
      const [s, c] = [Math.sin(yaw), Math.cos(yaw)]
      const at = (dx: number, dy: number, dz: number): V3 => [x + dx * c + dz * s, y + dy, z - dx * s + dz * c]
      const t = 0.022
      const rows = 3
      for (let i = 0; i < rows; i++) {
        const hh = h / rows
        const yy = hh * (i + 0.5)
        for (const k of [-1, 1]) {
          b.box(p.wood, at(0, yy, k * (d / 2 - t)), w - 0.03, hh - 0.008, t, [0, yaw, 0])
          b.box(p.wood, at(k * (w / 2 - t), yy, 0), t, hh - 0.008, d - 0.03, [0, yaw, 0])
        }
      }
      // corner posts, and one board aslant on the front
      for (const i of [-1, 1]) for (const k of [-1, 1]) b.box(p.dark, at(i * (w / 2 - 0.022), h / 2, k * (d / 2 - 0.022)), 0.05, h, 0.05, [0, yaw, 0])
      for (const k of [-1, 1]) {
        const long = Math.hypot(w - 0.1, h - 0.08)
        const g = new THREE.BoxGeometry(0.05, long, 0.014).rotateZ(k * Math.atan2(w - 0.1, h - 0.08))
        b.put(g, p.dark, at(0, h / 2, k * (d / 2 - 0.004)), [0, yaw, 0], [0.1, long])
        b.box(p.iron, at(k * (w / 2 - 0.02), h - 0.03, d / 2 + 0.005), 0.062, 0.05, 0.008, [0, yaw, 0])
      }
      if (open) {
        b.box(p.rope, at(0, h - 0.09, 0), w - 0.06, 0.04, d - 0.06, [0, yaw, 0])
        for (const [i, dx] of [-0.1, 0.03, 0.13].entries()) b.put(new THREE.SphereGeometry(0.075, 8, 6), i === 1 ? p.glaze : p.clay, at(dx, h - 0.03, (i - 1) * 0.06), [0, 0, 0], [0.4, 0.2])
      } else for (let i = 0; i < 4; i++) b.box(p.wood, at(((i - 1.5) * w) / 4, h + 0.008, 0), w / 4 - 0.008, 0.022, d + 0.01, [0, yaw, 0])
    }
    crate(-0.33, 0, 0, 0.62, 0.58, 0.62, 0.04, false)
    crate(0.37, 0, 0.02, 0.56, 0.52, 0.56, -0.07, true)
    crate(-0.31, 0.6, -0.02, 0.46, 0.42, 0.46, 0.2, false)
    // a rope round the upper one
    b.box(p.rope, [-0.31, 1.045, -0.02], 0.024, 0.014, 0.49, [0, 0.2, 0])
  },

  /** Oak staves under four iron hoops, a lid with its bung. */
  barrel(b, p) {
    const sides = 14
    const out = (y: number): number => 0.27 + 0.065 * Math.sin(((y + 0.02) / 0.99) * Math.PI)
    for (let i = 0; i < sides; i++) {
      const w = (Math.PI * 2) / sides
      const g = new THREE.CylinderGeometry(1, 1, 0.94, 1, 4, true, i * w + 0.012, w - 0.024)
      const pos = g.attributes.position
      for (let k = 0; k < pos.count; k++) {
        const y = pos.getY(k) + 0.47
        pos.setXYZ(k, pos.getX(k) * out(y), y, pos.getZ(k) * out(y))
      }
      g.computeVertexNormals()
      b.add(g, i % 5 === 2 ? p.dark : p.wood, [0.14, 0.94])
    }
    // dark between the staves
    b.lathe({ ...p.dark, color: 0x1a120c }, [0, 0, 0], [0.01, 0.24, 0.47, 0.7, 0.93].map((y) => [out(y) - 0.012, y] as const), sides)
    for (const y of [0.07, 0.29, 0.65, 0.87]) {
      const h = 0.022
      b.lathe(p.iron, [0, y, 0], [[out(y - h) + 0.002, -h], [out(y - h) + 0.009, -h], [out(y + h) + 0.009, h], [out(y + h) + 0.002, h]], sides)
    }
    b.put(new THREE.CircleGeometry(0.262, sides).rotateX(-Math.PI / 2), p.wood, [0, 0.905, 0], [0, 0, 0], [0.52, 0.52])
    b.box(p.dark, [0, 0.912, 0], 0.46, 0.014, 0.07)
    b.bar(p.rope, [0.08, 0.905, 0.12], [0.08, 0.94, 0.12], 0.026, 0.022, 8)
  },

  /** Rolled cloth in a cradle: six bolts lying, three standing behind, one with its end hanging out. */
  cloth(b, p) {
    for (const s of [-1, 1]) {
      b.box(p.dark, [s * 0.42, 0.17, 0.06], 0.06, 0.34, 0.06)
      b.box(p.dark, [s * 0.42, 0.04, 0], 0.07, 0.08, 0.64)
      for (const k of [-1, 1]) b.box(p.wood, [s * 0.42, 0.45, 0.06 + k * 0.265], 0.05, 0.32, 0.04, [k * 0.12, 0, 0])
    }
    b.box(p.wood, [0, 0.33, 0.06], 0.96, 0.045, 0.5)
    b.box(p.wood, [0, 0.62, -0.27], 0.92, 0.06, 0.035)
    b.box(p.wood, [0, 0.12, -0.27], 0.92, 0.05, 0.1)
    for (const s of [-1, 1]) b.box(p.dark, [s * 0.44, 0.34, -0.29], 0.05, 0.68, 0.05)
    const r = 0.083
    const roll = (s: Surface, a: V3, e: V3): void => {
      b.bar(s, a, e, r, r, 11)
      // the wooden core shows at both ends
      const [x, y, z] = [e[0] - a[0], e[1] - a[1], e[2] - a[2]].map((v) => v * 0.02)
      b.bar(p.wood, [a[0] - x, a[1] - y, a[2] - z], [e[0] + x, e[1] + y, e[2] + z], 0.024, 0.024, 6)
    }
    const pale: Surface = { ...p.dyed, color: 0xb8aa98 }
    const base = 0.355 + r
    for (const [i, z] of [-0.11, 0.06, 0.23].entries()) roll([p.dyed, p.linen, pale][i], [-0.53, base, z], [0.53 - i * 0.03, base, z])
    for (const [i, z] of [-0.025, 0.145].entries()) roll([pale, p.dyed][i], [-0.51, base + r * 1.74, z], [0.5, base + r * 1.74, z])
    roll(p.linen, [-0.5, base + r * 3.48, 0.06], [0.52, base + r * 3.48, 0.06])
    // the end of the front bolt hangs down
    b.box(pale, [0.05, base - 0.13, 0.31], 0.62, 0.3, 0.008, [-0.05, 0, 0])
    b.box(p.trim, [0.05, base - 0.275, 0.318], 0.62, 0.02, 0.008)
    for (const [i, x] of [-0.28, -0.02, 0.27].entries()) roll([p.linen, p.dyed, pale][i], [x, 0.15, -0.2 - (i % 2) * 0.01], [x + 0.03, 0.96 - i * 0.05, -0.215])
  },

  /** Three jars on a slatted stand: two handles each, a painted band, one sealed with cloth. */
  amphorae(b, p) {
    for (const z of [-0.2, 0, 0.2]) b.box(p.wood, [0, 0.075, z], 0.94, 0.035, 0.13)
    for (const s of [-1, 1]) b.box(p.dark, [s * 0.36, 0.03, 0], 0.07, 0.06, 0.58)
    const jar = (x: number, z: number, k: number, yaw: number, skin: Surface, band: Surface, tied: boolean): void => {
      const y = 0.09
      const line = [[0, 0], [0.075, 0], [0.085, 0.025], [0.065, 0.05], [0.125, 0.18], [0.172, 0.34], [0.166, 0.44], [0.11, 0.54], [0.062, 0.585], [0.055, 0.67], [0.088, 0.7], [0.088, 0.722], [0.05, 0.715], [0.042, 0.6]] as const
      b.lathe(skin, [x, y, z], line.map(([r, h]) => [r * k, h * k] as const), 14)
      b.lathe(band, [x, y, z], ([[0.1735, 0.355], [0.1735, 0.4], [0.169, 0.432]] as const).map(([r, h]) => [r * k + 0.002, h * k] as const), 14)
      for (const s of [-1, 1]) {
        const [dx, dz] = [Math.sin(yaw) * s, Math.cos(yaw) * s]
        const at = (r: number, h: number): V3 => [x + dx * r * k, y + h * k, z + dz * r * k]
        b.bar(skin, at(0.055, 0.655), at(0.128, 0.645), 0.014 * k, 0.014 * k, 6)
        b.bar(skin, at(0.126, 0.655), at(0.138, 0.485), 0.014 * k, 0.014 * k, 6)
      }
      if (tied) {
        b.lathe(p.dyed, [x, y, z], ([[0.1, 0.655], [0.092, 0.7], [0.09, 0.73], [0, 0.742]] as const).map(([r, h]) => [r * k, h * k] as const), 12)
        b.put(new THREE.TorusGeometry(0.092 * k, 0.009, 4, 12), p.rope, [x, y + 0.685 * k, z], [Math.PI / 2, 0, 0], [0.5, 0.1])
      }
    }
    jar(-0.27, -0.06, 1.03, 0.4, p.clay, p.glaze, true)
    jar(0.08, 0.08, 0.88, 1.2, { ...p.glaze, color: 0xc9b79a }, p.dyed, false)
    jar(0.34, -0.1, 0.74, 2.2, { ...p.clay, rough: 0.45 }, p.glaze, false)
  },
}

/** Triangles without area are white-hot squares under a bloom, and paid for: out with them. */
function solid(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const keep: number[] = []
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, i + 1).sub(a)
    c.fromBufferAttribute(p, i + 2).sub(a)
    if (b.cross(c).lengthSq() > 1e-13) keep.push(i, i + 1, i + 2)
  }
  if (keep.length === p.count) return g
  const out = new THREE.BufferGeometry()
  for (const [name, at] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    const data = new Float32Array(keep.length * at.itemSize)
    keep.forEach((v, i) => { for (let k = 0; k < at.itemSize; k++) data[i * at.itemSize + k] = at.array[v * at.itemSize + k] })
    out.setAttribute(name, new THREE.BufferAttribute(data, at.itemSize))
  }
  g.dispose()
  return out
}

/** One mesh's geometry: both kinds of a pair, told apart by `aPart.x`. */
export function pairGeometry(pair: readonly [Kind, Kind], colors: ThemeColors): THREE.BufferGeometry {
  const p = palette(colors)
  const parts = pair.flatMap((kind, i) => {
    const b = new Bench(i)
    BUILD[kind](b, p)
    return b.parts
  })
  const g = mergeGeometries(parts)
  for (const one of parts) one.dispose()
  return solid(g)
}
