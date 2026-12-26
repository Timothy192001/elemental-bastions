// The solid parts of the four gate traps: what stands still (`baseOf`) and what moves as one goes off (`moverOf`). Plain
// colours at the corners, uneven so that no face is flat; one geometry each, about the trap's middle, its front at +z.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng } from '../../bases/core/index.ts'
import { GROUND, type TrapKind } from './rules.ts'

type V3 = readonly [number, number, number]
const NONE: V3 = [0, 0, 0]
const { hx, hz } = GROUND
const TAU = Math.PI * 2
const Y = new THREE.Vector3(0, 1, 0)

class Pile {
  private readonly list: THREE.BufferGeometry[] = []
  readonly rnd: () => number

  constructor(seed: number) {
    this.rnd = makeRng(seed)
  }

  /** `bright` over 1 glows a little in the dark. */
  add(g: THREE.BufferGeometry, hex: number, at: V3, turn: V3 = NONE, bright = 1): this {
    const n = g.index ? g.toNonIndexed() : g
    if (n !== g) g.dispose()
    n.deleteAttribute('uv')
    // (flat faces: the normals of the split triangles)
    n.computeVertexNormals()
    const base = new THREE.Color(hex).multiplyScalar(bright)
    const color = new Float32Array(n.attributes.position.count * 3)
    let k = 1
    for (let i = 0; i < n.attributes.position.count; i++) {
      if (i % 3 === 0) k = 0.8 + this.rnd() * 0.4
      color.set([base.r * k, base.g * k, base.b * k], i * 3)
    }
    n.setAttribute('color', new THREE.BufferAttribute(color, 3))
    n.rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(...at)
    this.list.push(n)
    return this
  }

  box(w: number, h: number, d: number, hex: number, at: V3, turn?: V3, bright?: number): this {
    return this.add(new THREE.BoxGeometry(w, h, d), hex, at, turn, bright)
  }

  rod(r0: number, r1: number, h: number, hex: number, at: V3, turn?: V3, sides = 7): this {
    return this.add(new THREE.CylinderGeometry(r1, r0, h, sides), hex, at, turn)
  }

  rock(r: number, hex: number, at: V3, bright = 1): this {
    return this.add(new THREE.DodecahedronGeometry(r, 0), hex, at, [this.rnd() * 3, this.rnd() * 6, 0], bright)
  }

  /** A thorn from `at` along `way`. */
  thorn(r: number, h: number, sides: number, hex: number, at: V3, way: V3, bright = 1): this {
    const q = new THREE.Quaternion().setFromUnitVectors(Y, new THREE.Vector3(...way).normalize())
    return this.add(new THREE.ConeGeometry(r, h, sides).translate(0, h / 2, 0).applyQuaternion(q), hex, at, NONE, bright)
  }

  done(): THREE.BufferGeometry {
    const g = mergeGeometries(this.list, false)
    for (const p of this.list) p.dispose()
    if (!g) throw new Error('gate-defense-traps: parts do not merge')
    return g
  }
}

export function baseOf(kind: TrapKind): THREE.BufferGeometry {
  const p = new Pile(61)
  if (kind === 'frost-snare') {
    // a ring of silver-banded stones, and a frozen basin in the middle
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU
      const [x, z] = [Math.sin(a) * (hx + 0.12), Math.cos(a) * (hz + 0.12)]
      p.box(0.46, 0.34, 0.3, 0x5a7c93, [x, 0.17, z], [0, a, 0]).box(0.49, 0.08, 0.33, 0xb5dcf0, [x, 0.33, z], [0, a, 0])
    }
    p.rod(0.72, 0.6, 0.3, 0x5f8199, [0, 0.15, 0], NONE, 10).rod(0.5, 0.5, 0.06, 0x5cc0f5, [0, 0.32, 0], NONE, 10)
  } else if (kind === 'stone-spikes') {
    // split slabs heaved up at the edges, a cairn at each end
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
      p.box(0.66, 0.2, 0.5, i % 2 ? 0x8a7657 : 0x73624a, [(i - 2.5) * 0.72, 0.16, s * (hz - 0.02)], [s * (0.28 + p.rnd() * 0.18), (p.rnd() - 0.5) * 0.3, 0])
    }
    for (const s of [-1, 1]) {
      p.box(0.34, 0.22, 1.5, 0x80694c, [s * (hx + 0.02), 0.15, 0], [0, 0, -s * 0.25])
      for (let k = 0; k < 4; k++) p.rock(0.34 - k * 0.065, k === 3 ? 0xd9b266 : 0x8f7c5e, [s * (hx + 0.32), 0.18 + k * 0.34, 0], k === 3 ? 1.3 : 1)
    }
  } else if (kind === 'oil-trench') {
    // a plank-lined ditch full of oil, jars of it at one end and a lit brazier at the other
    p.box(hx * 2, 0.05, hz * 1.5, 0x0d0b0a, [0, 0.18, 0])
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) p.box(1.06, 0.3, 0.13, i % 2 ? 0x6b4a2c : 0x59391f, [(i - 1.5) * 1.07, 0.19, s * (hz * 0.8)], [s * 0.22, 0, 0])
      for (let i = 0; i < 5; i++) p.rod(0.07, 0.05, 0.62, 0x3f2a19, [(i - 2) * 1.06, 0.3, s * (hz * 0.8 + 0.1)])
      p.box(0.14, 0.3, hz * 1.6, 0x59391f, [s * hx, 0.19, 0])
    }
    for (const z of [-0.55, 0, 0.55]) p.rod(0.17, 0.24, 0.34, 0x9c4a26, [-hx - 0.36, 0.2, z]).rod(0.24, 0.1, 0.18, 0xad5930, [-hx - 0.36, 0.45, z])
    for (let i = 0; i < 3; i++) p.rod(0.04, 0.04, 0.95, 0x34363b, [hx + 0.4 + Math.sin((i / 3) * TAU) * 0.14, 0.45, Math.cos((i / 3) * TAU) * 0.14], NONE, 5)
    p.rod(0.14, 0.3, 0.26, 0x44474e, [hx + 0.4, 1, 0], NONE, 8).add(new THREE.IcosahedronGeometry(0.2, 0), 0xff7a2a, [hx + 0.4, 1.17, 0], NONE, 1.7)
  } else {
    // a round plinth, and three tall sails behind it that turn the wind up the road
    p.rod(1.25, 1.12, 0.3, 0xcfd6cf, [0, 0.15, 0], NONE, 16).rod(0.98, 0.94, 0.08, 0xc79a4e, [0, 0.33, 0], NONE, 16)
    for (let i = -1; i <= 1; i++) {
      const x = i * 1.35
      const z = -hz * 0.75 + Math.abs(i) * 0.3
      p.rod(0.08, 0.05, 2.1, 0xb98d45, [x, 1.05, z]).box(0.95, 1.35, 0.06, i ? 0x86c5b6 : 0xeaf3ee, [x, 1.15, z + 0.07], [-0.14, -i * 0.42, 0])
      p.add(new THREE.OctahedronGeometry(0.13, 0), 0xffe1a0, [x, 2.2, z], NONE, 1.3)
    }
    for (const s of [-1, 1]) p.rock(0.2, 0xcfd6cf, [s * hx, 0.14, hz * 0.8]).rock(0.16, 0xb4beb8, [s * hx * 0.8, 0.12, hz])
  }
  return p.done()
}

export function moverOf(kind: TrapKind): THREE.BufferGeometry {
  const p = new Pile(83)
  if (kind === 'frost-snare') {
    // jaws of ice all round, bent in over whoever stands there
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU
      const [sx, cz] = [Math.sin(a), Math.cos(a)]
      p.thorn(0.21, 1.35 + p.rnd() * 0.6, 5, i % 2 ? 0x3fa4e0 : 0x8fd6fa, [sx * hx * 0.88, 0, cz * hz * 0.88], [-sx * 0.55, 1, -cz * 0.45])
    }
    for (let i = 0; i < 7; i++) p.thorn(0.13, 0.6 + p.rnd() * 0.5, 5, 0x6cc8f7, [(p.rnd() - 0.5) * 1.5, 0.1, (p.rnd() - 0.5) * 0.9], [p.rnd() - 0.5, 1.4, p.rnd() - 0.5])
  } else if (kind === 'stone-spikes') {
    // three ranks of broad stone points, leaning at the raiders
    for (let i = 0; i < 17; i++) {
      const row = i < 6 ? 0 : i < 11 ? 1 : 2
      const n = row === 1 ? 5 : 6
      const x = ((row === 0 ? i : row === 1 ? i - 6 : i - 11) / (n - 1) - 0.5) * hx * (row === 1 ? 1.45 : 1.75)
      const h = 1.5 + p.rnd() * 0.75
      const at: V3 = [x + (p.rnd() - 0.5) * 0.15, 0, (row - 1) * hz * 0.6]
      const way: V3 = [(p.rnd() - 0.5) * 0.35, 1, 0.22 + p.rnd() * 0.15]
      p.thorn(0.27, h, 5, i % 3 ? 0x9b8560 : 0x77664b, at, way).rock(0.2, 0x6d5c43, at)
    }
  } else if (kind === 'oil-trench') {
    // brushwood and split logs laid across the oil
    for (let i = 0; i < 11; i++) p.rod(0.075, 0.06, hz * 1.7, i % 3 ? 0x7a5531 : 0x4d331d, [(i - 5) * 0.37, 0.3 + (i % 2) * 0.05, 0], [TAU / 4, (p.rnd() - 0.5) * 0.5, 0], 5)
    for (const z of [-0.35, 0.35]) p.rod(0.09, 0.08, hx * 1.85, 0x5f4126, [0, 0.42, z], [0, 0, TAU / 4], 6)
  } else {
    // a ring of vanes about a pale stone
    p.add(new THREE.TorusGeometry(0.72, 0.055, 5, 24).rotateX(TAU / 4), 0xd8a953, NONE, NONE, 1.15)
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU
      p.box(0.24, 0.04, 0.52, i % 3 ? 0xeaf5f0 : 0x7cc9b7, [Math.sin(a) * 0.82, 0, Math.cos(a) * 0.82], [0.5, a, 0], 1.1)
    }
    p.add(new THREE.IcosahedronGeometry(0.3, 0), 0xc9fff0, NONE, NONE, 1.5)
  }
  return p.done()
}
