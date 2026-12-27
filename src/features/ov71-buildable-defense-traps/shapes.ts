// The solid parts of the three traps and the splinter they throw: plain colours at the corners, flat faces, one geometry
// each, about the trap's middle.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { TrapKind } from './rules.ts'

type V3 = readonly [number, number, number]
const Y = new THREE.Vector3(0, 1, 0)
const TAU = Math.PI * 2

class Pile {
  private readonly list: THREE.BufferGeometry[] = []

  add(g: THREE.BufferGeometry, hex: number, at: V3, bright = 1): this {
    const n = g.index ? g.toNonIndexed() : g
    if (n !== g) g.dispose()
    n.deleteAttribute('uv')
    n.computeVertexNormals()
    const c = new THREE.Color(hex)
    const count = n.attributes.position.count
    const color = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      // (each face a little lighter or darker than the next, so that they read as faces)
      const k = bright * (0.86 + 0.28 * ((Math.floor(i / 3) * 0.618) % 1))
      color[i * 3] = c.r * k
      color[i * 3 + 1] = c.g * k
      color[i * 3 + 2] = c.b * k
    }
    n.setAttribute('color', new THREE.BufferAttribute(color, 3))
    this.list.push(n.translate(...at))
    return this
  }

  /** A thorn from `at` along `way`: its foot in one colour, its point in another. */
  thorn(r: number, h: number, sides: number, foot: number, point: number, at: V3, way: V3): this {
    const q = new THREE.Quaternion().setFromUnitVectors(Y, new THREE.Vector3(...way).normalize())
    const cut = 0.62
    const low = new THREE.CylinderGeometry(r * (1 - cut), r, h * cut, sides, 1, true).translate(0, (h * cut) / 2, 0)
    const top = new THREE.ConeGeometry(r * (1 - cut), h * (1 - cut), sides, 1, true).translate(0, h * cut + (h * (1 - cut)) / 2, 0)
    return this.add(low.applyQuaternion(q), foot, at).add(top.applyQuaternion(q), point, at, 1.15)
  }

  done(): THREE.BufferGeometry {
    const g = mergeGeometries(this.list)
    for (const p of this.list) p.dispose()
    return g
  }
}

/** An iron shell half in the ground, embers in its seams, six studs. */
function mine(): THREE.BufferGeometry {
  const p = new Pile()
  p.add(new THREE.CylinderGeometry(0.56, 0.64, 0.12, 12), 0x2b2a2f, [0, 0.06, 0])
  p.add(new THREE.CylinderGeometry(0.5, 0.52, 0.08, 12), 0xff6a1c, [0, 0.16, 0], 1.7)
  p.add(new THREE.SphereGeometry(0.47, 12, 4, 0, TAU, 0, TAU / 4), 0x3c3a42, [0, 0.19, 0])
  p.add(new THREE.CylinderGeometry(0.1, 0.17, 0.12, 8), 0xffb347, [0, 0.68, 0], 1.8)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU
    p.thorn(0.075, 0.24, 5, 0x55525c, 0xff8a3a, [Math.cos(a) * 0.38, 0.4, Math.sin(a) * 0.38], [Math.cos(a), 0.75, Math.sin(a)])
  }
  return p.done()
}

/** A crown of ice jaws round a clear core. */
function snare(): THREE.BufferGeometry {
  const p = new Pile()
  p.add(new THREE.OctahedronGeometry(0.24).scale(1, 1.5, 1), 0x7fdcff, [0, 0.34, 0], 1.3)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU
    const big = i % 2 === 0
    const r = big ? 0.78 : 0.6
    p.thorn(big ? 0.17 : 0.12, big ? 1.5 : 0.95, 4, 0x4aa9dc, 0xeefaff, [Math.cos(a) * r, 0, Math.sin(a) * r], [-Math.cos(a) * 0.32, 1, -Math.sin(a) * 0.32])
  }
  return p.done()
}

/** A clump of stone teeth, 2 m at the most, leaning out. */
function spikes(): THREE.BufferGeometry {
  const p = new Pile()
  p.thorn(0.3, 2, 5, 0x6d5f4c, 0xe9dcc0, [0, 0, 0], [0.04, 1, 0.03])
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.3
    const r = i % 2 ? 0.52 : 0.72
    p.thorn(0.2, i % 2 ? 1.6 : 1.25, 5, i % 2 ? 0x7a6a54 : 0x65584a, 0xe2d2b2, [Math.cos(a) * r, 0, Math.sin(a) * r], [Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3])
  }
  return p.done()
}

export const solidOf = (kind: TrapKind): THREE.BufferGeometry => (kind === 'ember-mine' ? mine() : kind === 'frost-snare' ? snare() : spikes())
export const splinter = (): THREE.BufferGeometry => new Pile().add(new THREE.OctahedronGeometry(0.5).scale(0.5, 1, 0.4), 0xffffff, [0, 0, 0]).done()
