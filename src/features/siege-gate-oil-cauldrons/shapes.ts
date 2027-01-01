// Timber, iron and pots of the cauldrons, in the gate's own frame: x along the wall, +z out of the gate, y from the deck.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { FactionId } from '../../bases/core/index.ts'
import { HANG } from './rules.ts'

const IRON = 0x3f4146
const DARK = 0x26272b
const WOOD: Readonly<Record<FactionId, number>> = { stone: 0x6b4c30, tide: 0x6d6255, flame: 0x4a3024, gale: 0x8a6c49 }

class Heap {
  private readonly parts: THREE.BufferGeometry[] = []

  put(g: THREE.BufferGeometry, hex: number): this {
    const flat = g.index ? g.toNonIndexed() : g
    if (flat !== g) g.dispose()
    flat.deleteAttribute('uv')
    const c = new THREE.Color(hex)
    const n = flat.getAttribute('position').count
    const rgb = new Float32Array(n * 3)
    // (each face its own tone: planks and beaten iron, not plastic)
    for (let i = 0; i < n; i++) {
      const k = 0.86 + 0.28 * ((Math.floor(i / 6) * 0.618) % 1)
      rgb.set([c.r * k, c.g * k, c.b * k], i * 3)
    }
    flat.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
    this.parts.push(flat)
    return this
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number): this {
    return this.put(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex)
  }

  /** A beam between two points. */
  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, thick: number, hex: number): this {
    const way = new THREE.Vector3(bx - ax, by - ay, bz - az)
    const g = new THREE.BoxGeometry(thick, way.length(), thick)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()))
    return this.put(g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), hex)
  }

  done(): THREE.BufferGeometry {
    const all = mergeGeometries(this.parts)!
    for (const g of this.parts) g.dispose()
    return all
  }
}

/** Two cranes on the parapet, clear of the wall walk: post, boom, strut, winch, and the irons each pot hangs from. */
export function cranes(faction: FactionId): THREE.BufferGeometry {
  const wood = WOOD[faction]
  const h = new Heap()
  const foot = -0.35
  const top = HANG.y + 1.75
  const arm = HANG.radius + 0.17
  for (const s of [-1, 1]) {
    const x = s * HANG.x
    h.box(0.36, top + 0.5, 0.36, x, (top + 0.5) / 2 - 0.25, foot, wood)
    h.box(0.3, 0.3, HANG.z + 1.75, x, top, (HANG.z - 0.95) / 2, wood)
    h.beam(x, top - 1.5, foot, x, top - 0.1, foot + 1.35, 0.2, wood)
    for (const y of [0.35, top - 1.55, top]) h.box(0.44, 0.13, 0.44, x, y, foot, IRON)
    // the bar over the pot, and an iron down to each of its lugs
    h.box(arm * 2 + 0.16, 0.16, 0.2, x, top - 0.2, HANG.z, wood)
    h.box(0.38, 0.38, 0.12, x, top, HANG.z + 0.32, IRON)
    for (const k of [-1, 1]) h.beam(x + k * arm, top - 0.2, HANG.z, x + k * arm, HANG.y - 0.08, HANG.z, 0.075, IRON)
    // the winch that tips it
    h.put(new THREE.CylinderGeometry(0.15, 0.15, 0.62, 8).rotateZ(Math.PI / 2).translate(x, 1.35, foot - 0.3), wood)
    for (const k of [-1, 1]) h.put(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 10).rotateZ(Math.PI / 2).translate(x + k * 0.34, 1.35, foot - 0.3), IRON)
    h.beam(x, 1.4, foot - 0.3, x, top + 0.18, foot - 0.45, 0.04, DARK)
  }
  return h.done()
}

/** One pot, open at the top; its lugs are the origin, its spout looks out. */
export function pot(): THREE.BufferGeometry {
  const r = HANG.radius
  const h = new Heap()
  const line = [[0.001, -0.86], [r * 0.5, -0.82], [r * 0.84, -0.6], [r, -0.2], [r * 0.95, 0.24], [r * 1.05, 0.42], [r * 1.04, 0.5], [r * 0.9, 0.48], [r * 0.86, 0.1], [r * 0.7, -0.5], [0.001, -0.7]]
  h.put(new THREE.LatheGeometry(line.map(([x, y]) => new THREE.Vector2(x, y)), 18), DARK)
  for (const y of [-0.36, 0.12]) h.put(new THREE.TorusGeometry(r * 0.985, 0.05, 5, 18).rotateX(Math.PI / 2).translate(0, y, 0), IRON)
  h.box(0.52, 0.08, 0.34, 0, 0.44, r + 0.06, IRON)
  for (const k of [-1, 1]) {
    h.box(0.08, 0.2, 0.3, k * 0.27, 0.5, r + 0.06, IRON)
    h.put(new THREE.CylinderGeometry(0.1, 0.1, 0.3, 8).rotateZ(Math.PI / 2).translate(k * (r + 0.1), 0, 0), IRON)
  }
  return h.done()
}
