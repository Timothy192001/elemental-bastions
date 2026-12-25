// What the camp is built of. Racks, crates and barrels are the very shapes the street props' library holds already;
// the banner, the shields, the tent and the fire are made once with the same kit. All of them are stamped into one buffer,
// drawn with the props' one material: no texture, no shader and no light more.
import * as THREE from 'three'
import { paint, paints } from '../../bases/city-details/street-props/goods.ts'
import { PropMesh } from '../../bases/city-details/street-props/mesh-kit.ts'
import type { PropDetail, StreetPropLibrary, ThemeConfig } from '../../bases/city-details/street-props/index.ts'
import type { Item, Shaped } from './rules.ts'

const TAU = Math.PI * 2
type Own = Exclude<Shaped, 'weapon-rack' | 'weapon-rack-2' | 'armor-rack' | 'crates' | 'barrel'>

const DRAW: Readonly<Record<Own, (g: PropMesh, t: ThemeConfig) => void>> = {
  /** A tall war banner on a stone foot, its cloth hung from a crossbar. */
  banner(g, t) {
    const p = paints(t)
    g.lathe([[0.26, 0], [0.24, 0.16], [0.13, 0.22], [0.12, 0.34], [0, 0.34]], 8, p.stone, { flat: true })
    g.lathe([[0.045, 0.2], [0.034, 4.1], [0, 4.1]], 8, p.dark)
    g.at(0, 4.08, 0, () => g.lathe([[0.05, 0], [0.075, 0.07], [0.03, 0.14], [0.022, 0.2], [0, 0.42]], 8, p.trim))
    g.beam([-0.52, 3.86, 0.06], [0.52, 3.86, 0.06], 0.05, 0.05, p.wood)
    g.fine(() => { for (const s of [-1, 1]) g.at(s * 0.53, 3.86, 0.06, () => g.lump(0.045, p.trim)) })
    const cloth = (x0: number, x1: number, y0: number, y1: number, z: number, dye: typeof p.clothA, cut = 0): void =>
      g.sheet(g.far ? 2 : 4, g.far ? 2 : 7, (u, v) => {
        const x = x0 + (x1 - x0) * u
        const low = y0 + cut * (1 - Math.abs(u * 2 - 1))
        const y = y1 + (low - y1) * v
        return [x, y, z + Math.sin(x * 5 + y * 1.7) * 0.03 * v]
      }, dye, 0, 1, x1 - x0, y1 - y0)
    g.flutter(3.84, 0.4, () => {
      cloth(-0.46, 0.46, 1.5, 3.84, 0.09, p.clothA, 0.34)
      cloth(-0.46, 0.46, 3.42, 3.6, 0.105, p.clothB)
      // a diamond, on the ripples of the cloth under it
      g.sheet(2, 2, (u, v) => {
        const [x, y] = [(u - v) * 0.3, 2.72 + (1 - u - v) * 0.42]
        return [x, y, 0.108 + Math.sin(x * 5 + y * 1.7) * 0.03 * ((3.84 - y) / 2.34)]
      }, p.clothB, 0, 1, 0.5, 0.5)
    })
  },

  /** Four spare shields leaning on a rail. */
  shields(g, t) {
    const p = paints(t)
    for (const s of [-1, 1]) {
      g.beam([s * 0.98, 0, 0.1], [s * 0.98, 0.86, -0.2], 0.07, 0.07, p.dark)
      g.beam([s * 0.98, 0, -0.38], [s * 0.98, 0.86, -0.2], 0.06, 0.06, p.dark)
    }
    g.beam([-1.05, 0.82, -0.2], [1.05, 0.82, -0.2], 0.07, 0.06, p.wood)
    g.beam([-1.02, 0.1, 0.12], [1.02, 0.1, 0.12], 0.06, 0.06, p.wood)
    for (let i = 0; i < 4; i++) {
      const [face, band] = i % 2 ? [p.clothB, p.clothA] : [p.clothA, p.clothB]
      const r = 0.27
      g.at(-0.72 + i * 0.48, 0.42, 0.13, () => g.at(0, 0, 0, () => {
        g.lathe([[r, -0.014], [r, 0.014], [r * 0.6, 0.045], [r * 0.24, 0.056]], 16, face)
        g.lathe([[r * 0.24, 0.054], [r * 0.2, 0.1], [0, 0.12]], 8, p.trim)
        g.lathe([[0, -0.012], [r, -0.014]], 12, p.dark)
        g.fine(() => {
          g.ring(r, 0.018, 0, 16, p.trim)
          g.lathe([[r * 0.72, 0.037], [r * 0.6, 0.05]], 16, band)
        })
      }, 0, Math.PI / 2), 0, -0.3)
    }
  },

  /** A soldier's ridge tent, open to +z, with a bedroll in it. */
  tent(g, t) {
    const p = paints(t)
    const [w, h, d] = [1.16, 1.95, 1.38]
    const canvas = paint('cloth', new THREE.Color(t.colors.clothA).lerp(new THREE.Color(0xcdbd9c), 0.72).getHex(), 0.05)
    for (const z of [-d, d]) for (const s of [-1, 1]) g.beam([s * w, 0, z], [-s * 0.1, h + 0.14, z], 0.055, 0.055, p.wood)
    g.beam([0, h - 0.02, -d - 0.1], [0, h - 0.02, d + 0.1], 0.06, 0.06, p.dark)
    const slope = (s: number, up: number, down: number, out: number, dye: typeof canvas): void =>
      g.sheet(g.far ? 1 : 4, g.far ? 2 : 5, (u, v) => {
        const k = up + (down - up) * v
        // the cloth hangs in a little between ridge and pegs
        return [s * (w * k * (1 + out) + 0.02), h * (1 - k) - Math.sin(k * Math.PI) * 0.07 + out, (s > 0 ? 1 - u * 2 : u * 2 - 1) * (d - 0.05)]
      }, dye, 0, 1, d * 2, h)
    for (const s of [-1, 1]) {
      slope(s, 0, 0.98, 0, canvas)
      slope(s, 0.8, 0.96, 0.012, p.clothA)
    }
    g.shade(0.62, () => g.sheet(2, 2, (u, v) => [(u * 2 - 1) * w * v, h * (1 - v), -d + 0.08], canvas, 0, 1, w * 2, h))
    // one flap of the door tied back
    g.sheet(1, 2, (u, v) => [-w * v * (1 - u * 0.42), h * (1 - v), d - 0.07 + u * 0.1], p.clothB, 0, 1, 0.7, h)
    g.at(0.3, 0.05, -0.1, () => g.box(0.66, 0.1, 1.9, p.clothB, { bevel: 0.04 }))
    g.at(0.3, 0.17, -0.92, () => g.at(0, 0, 0, () => g.lathe([[0, -0.3], [0.11, -0.3], [0.11, 0.3], [0, 0.3]], 8, p.leather), 0, 0, Math.PI / 2))
    g.fine(() => {
      for (const s of [-1, 1]) for (const z of [-d + 0.1, 0, d - 0.1]) g.at(s * (w + 0.03), 0, z, () => g.block(0.05, 0.13, 0.05, p.dark))
    })
  },

  /** A ring of stones round live coals, a pot over it. */
  fire(g, t) {
    const p = paints(t)
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU
      g.at(Math.sin(a) * 0.5, 0.05, Math.cos(a) * 0.5, () => g.lump(g.choose(0.1, 0.14), i % 2 ? p.stone : p.stoneDark, 0.8, 6), a)
    }
    g.disc(0.42, 0.03, 12, paint('coal', 0x2b2725))
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4
      g.beam([Math.sin(a) * 0.4, 0.04, Math.cos(a) * 0.4], [-Math.sin(a) * 0.08, 0.24, -Math.cos(a) * 0.08], 0.075, 0.075, p.dark)
    }
    g.at(0, 0.07, 0, () => g.lump(0.17, paint('coal', 0xff7a2a, 0.2, 0.9), 0.5, 7))
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU
      g.beam([Math.sin(a) * 0.52, 0, Math.cos(a) * 0.52], [0, 1.24, 0], 0.04, 0.04, p.wood)
    }
    g.fine(() => g.tube([[0, 1.2, 0], [0, 0.72, 0]], 0.012, 4, p.iron))
    g.at(0, 0.44, 0, () => g.lathe([[0, 0], [0.13, 0.03], [0.19, 0.13], [0.17, 0.25], [0.19, 0.28], [0.15, 0.28], [0, 0.22]], 12, p.iron))
  },
}

const STOCK = { 'weapon-rack': ['weapon-rack', 0], 'weapon-rack-2': ['weapon-rack', 1], 'armor-rack': ['armor-rack', 0], crates: ['crates', 1], barrel: ['barrel', 1] } as const

/** Everything the camp may ever show, in one set of buffers; `ranges[i]` is where the i-th place's triangles lie. */
export interface Stamped {
  attributes: Readonly<Record<string, THREE.BufferAttribute>>
  index: Uint32Array
  ranges: readonly { start: number; count: number }[]
  sphere: THREE.Sphere
}

export function stamp(places: readonly Item[], library: Pick<StreetPropLibrary, 'geometry' | 'theme'>, detail: PropDetail): Stamped {
  // each shape is made once, or taken from the library, whatever the number of places it stands at
  const own = new Map<Shaped, THREE.BufferGeometry>()
  const shapeOf = (s: Shaped): THREE.BufferGeometry => {
    if (Object.hasOwn(STOCK, s)) {
      const [kind, variant] = STOCK[s as keyof typeof STOCK]
      return library.geometry(kind, variant, detail)
    }
    let g = own.get(s)
    if (!g) {
      const mesh = new PropMesh(library.theme.seed * 613 + s.length * 37, detail === 'far')
      DRAW[s as Own](mesh, library.theme)
      own.set(s, (g = mesh.geometry()))
    }
    return g
  }
  const shapes = places.map((p) => shapeOf(p.shape))
  const verts = shapes.reduce((n, g) => n + g.attributes.position.count, 0)
  const index = new Uint32Array(shapes.reduce((n, g) => n + g.index!.count, 0))
  const sizes = { position: 3, normal: 3, uv: 2, color: 3, aGlow: 1, aHang: 4 } as const
  const out = Object.fromEntries(Object.entries(sizes).map(([k, n]) => [k, new Float32Array(verts * n)])) as Record<keyof typeof sizes, Float32Array>
  const box = new THREE.Box3()
  const v = new THREE.Vector3()
  const ranges: { start: number; count: number }[] = []
  let at = 0
  let start = 0
  places.forEach((p, i) => {
    const g = shapes[i]
    const n = g.attributes.position.count
    for (const [k, size] of Object.entries(sizes) as [keyof typeof sizes, number][]) out[k].set(g.attributes[k].array as Float32Array, at * size)
    const [s, c] = [Math.sin(p.yaw), Math.cos(p.yaw)]
    const turn = (a: Float32Array, o: number, dx: number, dz: number): void => {
      const [x, z] = [a[o], a[o + 2]]
      a[o] = x * c + z * s + dx
      a[o + 2] = z * c - x * s + dz
    }
    for (let j = at; j < at + n; j++) {
      turn(out.position, j * 3, p.x, p.z)
      turn(out.normal, j * 3, 0, 0)
      // (what hangs keeps the point it hangs from)
      turn(out.aHang, j * 4, p.x, p.z)
      box.expandByPoint(v.fromArray(out.position, j * 3))
    }
    const from = g.index!.array
    for (let j = 0; j < from.length; j++) index[start + j] = from[j] + at
    ranges.push({ start, count: from.length })
    start += from.length
    at += n
  })
  for (const g of own.values()) g.dispose()
  const attributes = Object.fromEntries(Object.entries(out).map(([k, a]) => [k, new THREE.BufferAttribute(a, sizes[k as keyof typeof sizes])]))
  return { attributes, index, ranges, sphere: box.getBoundingSphere(new THREE.Sphere()) }
}
