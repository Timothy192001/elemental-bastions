// A scouts' watchtower, its lookout and the signal flag: plain boxes and tubes with their colours in the corners.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { box, clean, tint } from '../../game/city-geo.ts'
import type { TowerSpot } from './rules.ts'

export const TOWER = {
  /** the platform's floor over the wall walk: headroom for the watch below */
  floor: 3,
  /** the boards round it */
  boards: 0.95,
  /** where the lookout stands, before the roof's edge */
  stand: 0.5,
  /** shoulder of the arm that holds the flag, from the lookout's feet, and how far it reaches */
  shoulder: [-0.24, 1.42, 0] as const,
  arm: 0.62,
  /** the flag: its staff over the hand, and the cloth */
  staff: 1.7,
  cloth: [1.35, 0.85] as const,
} as const

/** Red-orange and cream: the raid's and the sieges' other signs are blue, amber and green. */
export const SIGNAL_COLOR = 0xff5a36
const CREAM = 0xe6d6b4

const TIMBER: Readonly<Record<FactionId, number>> = { stone: 0x64503a, tide: 0x6f675c, flame: 0x4a352a, gale: 0x87704f }

type Geo = THREE.BufferGeometry
const at = (g: Geo, x: number, y: number, z: number): Geo => g.translate(x, y, z)
const tube = (top: number, foot: number, h: number, n = 8): Geo => new THREE.CylinderGeometry(top, foot, h, n)
const ball = (r: number): Geo => new THREE.SphereGeometry(r, 9, 7)
const shade = (hex: number, k: number): number => new THREE.Color(hex).multiplyScalar(k).getHex()

/** One mesh of many parts; the parts are given back. */
function merge(parts: readonly Geo[]): Geo {
  const flat = parts.map(clean)
  const g = mergeGeometries(flat, false)
  for (const p of [...parts, ...flat]) p.dispose()
  g.computeBoundingSphere()
  return g
}

/** Both towers, where they stand. */
export function towers(faction: FactionId, spots: readonly TowerSpot[]): Geo {
  const wood = TIMBER[faction]
  const { main, dark } = FACTION_COLORS[faction]
  const all: Geo[] = []
  for (const s of spots) {
    const parts: Geo[] = []
    const put = (g: Geo, x: number, y: number, z: number, c: number): void => void parts.push(at(tint(g, c), x, y, z))
    const h = s.half
    const F = TOWER.floor
    const edge = h + 0.28
    // legs, and a short brace each way under the floor
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      put(box(0.22, F, 0.22), x * h, F / 2, z * h, wood)
      put(box(0.12, 0.8, 0.12).rotateZ(x * 0.8), x * (h - 0.3), F - 0.45, z * h, shade(wood, 0.8))
      put(box(0.12, 0.8, 0.12).rotateX(-z * 0.8), x * h, F - 0.45, z * (h - 0.3), shade(wood, 0.8))
    }
    for (const z of [-1, 1]) put(box(edge * 2, 0.2, 0.2), 0, F - 0.26, z * h, shade(wood, 0.75))
    // the floor and the boards round it
    const planks = 6
    for (let i = 0; i < planks; i++) put(box((edge * 2) / planks - 0.03, 0.14, edge * 2), -edge + ((i + 0.5) * edge * 2) / planks, F - 0.07, 0, shade(wood, i % 2 ? 0.92 : 1.06))
    const B = TOWER.boards
    for (const k of [-1, 1]) {
      const n = 7
      for (let i = 0; i < n; i++) {
        const u = -edge + ((i + 0.5) * edge * 2) / n
        const c = shade(wood, 0.85 + ((i * 5) % 4) * 0.08)
        put(box((edge * 2) / n - 0.04, B, 0.08), u, F + B / 2, k * edge, c)
        put(box(0.08, B, (edge * 2) / n - 0.04), k * edge, F + B / 2, u, c)
      }
      put(box(edge * 2 + 0.2, 0.12, 0.2), 0, F + B, k * edge, shade(wood, 1.15))
      put(box(0.2, 0.12, edge * 2 + 0.2), k * edge, F + B, 0, shade(wood, 1.15))
    }
    // the city's colours on the front
    put(box(edge * 1.1, 0.5, 0.04), 0, F + B * 0.5, edge + 0.07, main)
    put(box(edge * 1.1, 0.08, 0.05), 0, F + B * 0.5 - 0.2, edge + 0.075, dark)
    // a roof over the back half: the lookout stands before it, under the sky
    for (const x of [-1, 1]) {
      put(box(0.16, 2.2, 0.16), x * (edge - 0.12), F + 1.1, -edge + 0.12, wood)
      put(box(0.16, 2.8, 0.16), x * (edge - 0.12), F + 1.4, -0.2, wood)
    }
    const deep = edge + 0.35
    put(box(edge * 2 + 0.7, 0.14, deep).rotateX(-0.36), 0, F + 2.55, -deep / 2 + 0.05, shade(main, 0.7))
    put(box(edge * 2 + 0.8, 0.2, 0.2), 0, F + 2.9, 0, shade(wood, 0.8))
    // a ladder on the back, on the side of the parapet
    const rung = s.side * Math.cos(s.yaw) * (h - 0.5)
    for (const x of [-0.24, 0.24]) put(box(0.07, F + 0.6, 0.07), rung + x, F / 2 + 0.3, -edge - 0.08, wood)
    for (let y = 0.35; y < F + 0.4; y += 0.36) put(box(0.48, 0.05, 0.05), rung, y, -edge - 0.08, wood)
    for (const g of parts) all.push(at(g.rotateY(s.yaw), s.x, s.y, s.z))
  }
  return merge(all)
}

/** The lookout without the arm that holds the flag: feet at 0, looking along +z, the other hand on the boards. */
export function lookout(faction: FactionId): Geo {
  const { main, dark } = FACTION_COLORS[faction]
  const leather = 0x4a3526
  const skin = 0xb98a68
  const parts: Geo[] = []
  const put = (g: Geo, x: number, y: number, z: number, c: number): void => void parts.push(at(tint(g, c), x, y, z))
  for (const x of [-0.11, 0.11]) {
    put(tube(0.09, 0.065, 0.82), x, 0.46, 0, dark)
    put(box(0.12, 0.1, 0.26), x, 0.05, 0.05, leather)
  }
  put(tube(0.17, 0.25, 0.4, 10).scale(1, 1, 0.78), 0, 0.9, 0, main)
  put(tube(0.2, 0.16, 0.42, 10).scale(1, 1, 0.72), 0, 1.25, 0, main)
  put(tube(0.175, 0.175, 0.08, 10).scale(1, 1, 0.8), 0, 1.06, 0, leather)
  put(ball(0.2).scale(1.15, 0.5, 0.8), 0, 1.46, 0, dark)
  // a hood, and the face in it
  put(ball(0.115), 0, 1.66, 0.03, skin)
  put(ball(0.15).scale(1, 1.15, 1), 0, 1.68, -0.035, dark)
  put(box(0.42, 0.95, 0.05).rotateX(0.08), 0, 1.02, -0.2, dark)
  put(tube(0.045, 0.055, 0.36).rotateX(-0.9), 0.27, 1.3, 0.12, main)
  put(tube(0.04, 0.045, 0.34).rotateX(-1.45), 0.27, 1.17, 0.4, leather)
  put(ball(0.05), 0.27, 1.15, 0.58, skin)
  return merge(parts)
}

/** That arm, up from its shoulder at 0. */
export function arm(faction: FactionId): Geo {
  const { main } = FACTION_COLORS[faction]
  return merge([
    at(tint(tube(0.05, 0.06, 0.34), main), 0, 0.15, 0),
    at(tint(tube(0.04, 0.045, 0.3), 0x4a3526), 0, 0.43, 0),
    at(tint(ball(0.052), 0xb98a68), 0, TOWER.arm - 0.02, 0),
  ])
}

/** The flag, held at 0. `aLoose`: how far along the cloth a corner is (0 on the staff), for the wind. */
export function flag(): Geo {
  const [w, h] = TOWER.cloth
  const S = TOWER.staff
  const cloth = clean(new THREE.PlaneGeometry(w, h, 10, 4))
  const p = cloth.getAttribute('position')
  const c = new Float32Array(p.count * 3)
  const red = new THREE.Color(SIGNAL_COLOR)
  const pale = new THREE.Color(CREAM)
  // (by the triangle: a clean edge between the two colours)
  for (let i = 0; i < p.count; i += 3) {
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3
    const tone = Math.abs(y) < h / 4 ? pale : red
    for (let k = 0; k < 3; k++) tone.toArray(c, (i + k) * 3)
  }
  cloth.setAttribute('color', new THREE.BufferAttribute(c, 3))
  at(cloth, w / 2 + 0.02, S - h / 2 - 0.06, 0)
  const g = merge([at(tint(tube(0.022, 0.026, S + 0.35, 6), 0x5a4330), 0, S / 2 - 0.17, 0), at(tint(ball(0.05), CREAM), 0, S + 0.02, 0), cloth])
  const all = g.getAttribute('position')
  const loose = new Float32Array(all.count)
  for (let i = 0; i < all.count; i++) loose[i] = Math.max(0, (all.getX(i) - 0.06) / w)
  g.setAttribute('aLoose', new THREE.BufferAttribute(loose, 1))
  return g
}
