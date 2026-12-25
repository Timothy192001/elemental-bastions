// The solid parts of the four traps: what stands round one (`frameOf`) and what moves as it goes off and comes back
// (`moverOf`). Plain colours at the corners, uneven so that no face is flat; one geometry each, about a trap's middle.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { GROUND } from './rules.ts'

type V3 = readonly [number, number, number]
const NONE: V3 = [0, 0, 0]
const { hx, hz } = GROUND
const TAU = Math.PI * 2

class Pile {
  private readonly list: THREE.BufferGeometry[] = []
  readonly rnd: () => number

  constructor(seed: number) {
    this.rnd = makeRng(seed)
  }

  add(g: THREE.BufferGeometry, hex: number, at: V3, turn: V3 = NONE, bright = 1): this {
    const n = g.index ? g.toNonIndexed() : g
    if (n !== g) g.dispose()
    n.deleteAttribute('uv')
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

  box(w: number, h: number, d: number, hex: number, at: V3, turn?: V3): this {
    return this.add(new THREE.BoxGeometry(w, h, d), hex, at, turn)
  }

  rod(r0: number, r1: number, h: number, hex: number, at: V3, turn?: V3, sides = 6): this {
    return this.add(new THREE.CylinderGeometry(r1, r0, h, sides), hex, at, turn)
  }

  rock(r: number, hex: number, at: V3, bright = 1): this {
    return this.add(new THREE.DodecahedronGeometry(r, 0), hex, at, [this.rnd() * 3, this.rnd() * 6, 0], bright)
  }

  done(): THREE.BufferGeometry {
    const g = mergeGeometries(this.list, false)
    for (const p of this.list) p.dispose()
    if (!g) throw new Error('buildable-defense-traps: parts do not merge')
    return g
  }
}

export function frameOf(f: FactionId): THREE.BufferGeometry {
  const p = new Pile(31)
  if (f === 'flame') {
    // charred beams along both lips, iron clamps, a brazier post at each end
    for (const s of [-1, 1]) {
      p.box(hx * 2 + 0.3, 0.28, 0.22, 0x2c231c, [0, 0.1, s * (hz + 0.05)], [s * 0.15, 0, 0])
      p.box(0.22, 0.24, hz * 2, 0x33281f, [s * (hx + 0.05), 0.08, 0])
      for (const x of [-1.5, 0, 1.5]) p.box(0.1, 0.34, 0.28, 0x55575e, [x, 0.12, s * (hz + 0.05)])
      p.rod(0.07, 0.06, 1.1, 0x4a4c52, [s * (hx + 0.35), 0.5, 0]).rod(0.12, 0.26, 0.26, 0x4a4c52, [s * (hx + 0.35), 1.1, 0])
      p.add(new THREE.IcosahedronGeometry(0.17, 0), 0xff7a2a, [s * (hx + 0.35), 1.26, 0], NONE, 1.6)
    }
  } else if (f === 'tide') {
    // frosted standing stones with a silver band, taller at the corners
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + TAU / 24
      const h = i % 3 === 1 ? 0.42 : 0.68
      const [x, z] = [Math.sin(a) * (hx + 0.2), Math.cos(a) * (hz + 0.2)]
      p.box(0.32, h, 0.22, 0x9db4c0, [x, h / 2 - 0.03, z], [0, a, 0]).box(0.35, 0.07, 0.25, 0xe2f3fa, [x, h * 0.75, z], [0, a, 0])
    }
  } else if (f === 'stone') {
    // a low rim of field stones, and a marker cairn at each end
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU
      p.rock(0.15 + p.rnd() * 0.12, i % 3 ? 0x7d6b50 : 0x94836a, [Math.sin(a) * (hx + 0.2), 0.06, Math.cos(a) * (hz + 0.2)])
    }
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) p.rock(0.32 - k * 0.07, 0x86745a, [s * (hx + 0.35), 0.15 + k * 0.36, 0])
  } else {
    // four leaning posts with bronze caps, ropes from post to post
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      p.rod(0.09, 0.06, 1.35, 0xb7a98a, [sx * hx, 0.6, sz * hz], [sz * 0.16, 0, -sx * 0.16])
      p.add(new THREE.IcosahedronGeometry(0.12, 0), 0xc79a4e, [sx * (hx + 0.1), 1.27, sz * (hz + 0.1)])
    }
    for (const s of [-1, 1]) {
      p.rod(0.025, 0.025, hx * 2, 0xe9e0c6, [0, 0.95, s * (hz + 0.06)], [0, 0, TAU / 4], 5)
      p.rod(0.025, 0.025, hz * 2, 0xe9e0c6, [s * (hx + 0.06), 0.95, 0], [TAU / 4, 0, 0], 5)
    }
  }
  return p.done()
}

export function moverOf(f: FactionId): THREE.BufferGeometry {
  const p = new Pile(47)
  const spot = (k = 0.85): [number, number] => [(p.rnd() * 2 - 1) * hx * k, (p.rnd() * 2 - 1) * hz * k]
  if (f === 'flame') {
    for (let i = 0; i < 26; i++) {
      const [x, z] = spot()
      const hot = i % 3 !== 0
      p.rock(0.12 + p.rnd() * 0.13, hot ? 0xe8420a : 0x2a1812, [x, 0.12 + p.rnd() * 0.12, z])
    }
  } else if (f === 'tide') {
    // three rows of ice, leaning a little to the raiders
    for (let i = 0; i < 21; i++) {
      const x = ((i % 7) / 6 - 0.5) * 2 * hx * 0.86 + (p.rnd() - 0.5) * 0.25
      const z = (Math.floor(i / 7) - 1) * hz * 0.66 + (p.rnd() - 0.5) * 0.25
      const h = 1.1 + p.rnd() * 1
      p.add(new THREE.ConeGeometry(0.17 + p.rnd() * 0.08, h, 5).translate(0, h / 2, 0), i % 2 ? 0xa9def5 : 0xe3f7ff, [x, 0, z], [0.12 + p.rnd() * 0.2, 0, (p.rnd() - 0.5) * 0.35], 1.1)
    }
  } else if (f === 'stone') {
    // caltrops: four stone thorns, one always up
    const up = new THREE.Vector3(0, 1, 0)
    const q = new THREE.Quaternion()
    const way = new THREE.Vector3()
    for (let i = 0; i < 15; i++) {
      const x = ((i % 5) / 4 - 0.5) * 2 * hx * 0.84 + (p.rnd() - 0.5) * 0.3
      const z = (Math.floor(i / 5) - 1) * hz * 0.66 + (p.rnd() - 0.5) * 0.3
      const turn = p.rnd() * TAU
      for (let k = 0; k < 4; k++) {
        if (k === 0) way.copy(up)
        else way.set(Math.sin(turn + (k * TAU) / 3) * 0.94, -0.33, Math.cos(turn + (k * TAU) / 3) * 0.94)
        const h = k === 0 ? 0.62 : 0.42
        p.add(new THREE.ConeGeometry(0.11, h, 4).translate(0, h / 2, 0).applyQuaternion(q.setFromUnitVectors(up, way)), k === 0 ? 0xc2a878 : 0x8d7757, [x, 0.16, z])
      }
    }
  } else {
    // a hoop with eight vanes, turned by the wind under it
    p.add(new THREE.TorusGeometry(1.05, 0.05, 5, 28).rotateX(TAU / 4), 0xc79a4e, NONE)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU
      p.box(0.34, 0.04, 0.78, i % 2 ? 0xe8f2ee : 0x8fc4b8, [Math.sin(a) * 0.62, 0, Math.cos(a) * 0.62], [0.35, a, 0])
    }
    p.rod(0.12, 0.12, 0.14, 0xc79a4e, NONE)
  }
  return p.done()
}
