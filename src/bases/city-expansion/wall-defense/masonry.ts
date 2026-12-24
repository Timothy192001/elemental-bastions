// Geometry helpers: textures laid by the metre, colours in the corners, everything of one material in one mesh.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Area } from './rampartWalkway.ts'

export type Rgb = readonly [number, number, number]
export const rgb = (hex: number, k = 1): Rgb => {
  const c = new THREE.Color(hex)
  return [c.r * k, c.g * k, c.b * k]
}

/** UVs by the metre, off whichever way a face looks: no stretching, and courses that meet round corners. */
export function layTexture(g: THREE.BufferGeometry, tile: number): THREE.BufferGeometry {
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i))
    const ay = Math.abs(n.getY(i))
    const az = Math.abs(n.getZ(i))
    const flat = ay > ax && ay > az
    uv[i * 2] = (flat || az >= ax ? p.getX(i) : p.getZ(i)) / tile
    uv[i * 2 + 1] = (flat ? p.getZ(i) : p.getY(i)) / tile
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

export function paint(g: THREE.BufferGeometry, c: Rgb | ((x: number, y: number, z: number, ny: number) => Rgb)): THREE.BufferGeometry {
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) col.set(typeof c === 'function' ? c(p.getX(i), p.getY(i), p.getZ(i), n.getY(i)) : c, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

/** A box with its edges taken off (`cut` m), 24 triangles more than a plain one. */
export function block(w: number, h: number, d: number, cut = 0): THREE.BufferGeometry {
  if (cut <= 0) return new THREE.BoxGeometry(w, h, d).toNonIndexed()
  const s = new THREE.Shape()
  const a = w / 2 - cut
  const b = d / 2 - cut
  s.moveTo(-a, -b).lineTo(a, -b).lineTo(a, b).lineTo(-a, b).closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: h - cut * 2, bevelEnabled: true, bevelSize: cut, bevelThickness: cut, bevelSegments: 1, steps: 1 })
  g.rotateX(-Math.PI / 2).translate(0, -h / 2 + cut, 0)
  return g
}

export class Heap {
  private readonly list: THREE.BufferGeometry[] = []

  add(g: THREE.BufferGeometry): void {
    const flat = g.index ? g.toNonIndexed() : g
    for (const name of Object.keys(flat.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) flat.deleteAttribute(name)
    this.list.push(flat)
  }

  /** A box over an area, from `y0` to `y1`. */
  box(a: Area, y0: number, y1: number, c: Parameters<typeof paint>[1], cut = 0): void {
    this.add(paint(block(a.maxX - a.minX, y1 - y0, a.maxZ - a.minZ, cut).translate((a.minX + a.maxX) / 2, (y0 + y1) / 2, (a.minZ + a.maxZ) / 2), c))
  }

  build(tile = 0): THREE.BufferGeometry {
    const g = this.list.length ? mergeGeometries(this.list.map((o) => (tile > 0 ? layTexture(o, tile) : o)), false) : new THREE.BufferGeometry()
    for (const o of this.list) o.dispose()
    this.list.length = 0
    if (g.getAttribute('position')) g.computeBoundingSphere()
    return g
  }
}

export const grow = (a: Area, r: number): Area => ({ minX: a.minX - r, maxX: a.maxX + r, minZ: a.minZ - r, maxZ: a.maxZ + r })
