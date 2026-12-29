// The camp's things as geometry, each about its own middle with its front to +z: canvas (tents, all cloth, hides and stone)
// and timber (poles, stakes, crates, weapons), kept apart because each has its material. Runs without a page.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import type { CampKind } from './rules.ts'

/** What an army's camp is made of. */
export interface Dyes { canvas: number; shade: number; main: number; trim: number; wood: number; hide: number; metal: number }

export const DYES: Readonly<Record<FactionId, Dyes>> = {
  stone: { canvas: 0xcdbf9a, shade: 0xb3a47e, main: 0x3f6b3c, trim: 0xc09a4a, wood: 0x5a4632, hide: 0xb99b6b, metal: 0x8d8f8a },
  tide: { canvas: 0xdfe1da, shade: 0xc2c9c8, main: 0x2c6c9c, trim: 0xdce8ee, wood: 0x6a5a48, hide: 0xc9b896, metal: 0xa9b4bc },
  flame: { canvas: 0xd3c2a0, shade: 0xb79f7c, main: 0x92281f, trim: 0xd09a3c, wood: 0x442f24, hide: 0xb08a5c, metal: 0x77716e },
  gale: { canvas: 0xe6dcc2, shade: 0xcdc0a0, main: 0xc08a2c, trim: 0xf4efe2, wood: 0x8a6a48, hide: 0xcbb58a, metal: 0xb0aca0 },
}
const STONE = 0x77736b
const SOOT = 0x2a2523
const DARK = 0x3b332b

type V3 = readonly [number, number, number]
type Paint = (u: number, v: number) => readonly [hex: number, k: number]

/** Collects parts for the two materials. */
export class Kit {
  readonly canvas: THREE.BufferGeometry[] = []
  readonly timber: THREE.BufferGeometry[] = []

  /** A patch of cloth: `at` gives its points, `paint` the dye of each breadth (whole squares of it: a seam is sharp) and how
   *  much light reaches it. Texture in metres. */
  sheet(nu: number, nv: number, at: (u: number, v: number) => V3, paint: Paint): void {
    let g: THREE.BufferGeometry = new THREE.PlaneGeometry(1, 1, nu, nv)
    const pos = g.getAttribute('position') as THREE.BufferAttribute
    const uv = g.getAttribute('uv') as THREE.BufferAttribute
    const light: number[] = []
    const line: V3[] = []
    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i)
      const v = uv.getY(i)
      const p = at(u, v)
      line.push(p)
      pos.setXYZ(i, p[0], p[1], p[2])
      light.push(paint(u, v)[1])
    }
    // (threads run even: a patch's own middle lines tell how long it is)
    const far = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    const midV = Math.floor(nv / 2) * (nu + 1)
    let wide = 0
    for (let i = 0; i < nu; i++) wide += far(line[midV + i], line[midV + i + 1])
    let tall = 0
    for (let i = 0; i < nv; i++) tall += far(line[i * (nu + 1)], line[(i + 1) * (nu + 1)])
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * wide, uv.getY(i) * tall)
    g.computeVertexNormals()
    const index = g.index!
    const rgb = new Float32Array(index.count * 3)
    const c = new THREE.Color()
    for (let i = 0; i < index.count; i++) {
      const square = Math.floor(i / 6)
      c.set(paint(((square % nu) + 0.5) / nu, 1 - (Math.floor(square / nu) + 0.5) / nv)[0]).multiplyScalar(light[index.getX(i)])
      rgb.set([c.r, c.g, c.b], i * 3)
    }
    const flat = g.toNonIndexed()
    g.dispose()
    g = flat
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
    this.canvas.push(g)
  }

  private put(to: THREE.BufferGeometry[], g: THREE.BufferGeometry, hex: number, k: number): void {
    const n = g.getAttribute('position').count
    const c = new THREE.Color(hex).multiplyScalar(k)
    const rgb = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
    to.push(g)
  }
  /** Something solid that is not wood: a stone, a pot, a skin. */
  lump(g: THREE.BufferGeometry, hex: number, k = 1): void {
    this.put(this.canvas, g, hex, k)
  }
  wood(g: THREE.BufferGeometry, hex: number, k = 1): void {
    this.put(this.timber, g, hex, k)
  }
  /** A round pole from `a` to `b`, thinner at its end. */
  pole(a: V3, b: V3, r: number, hex: number, k = 1, end = r * 0.85, sides = 6): void {
    this.wood(between(a, b, r, end, sides), hex, k)
  }
  /** A rope, on the cloth's side (it has no grain). */
  rope(a: V3, b: V3, hex: number): void {
    this.lump(between(a, b, 0.014, 0.014, 3), hex, 0.8)
  }
}

function between(a: V3, b: V3, r: number, end: number, sides: number): THREE.BufferGeometry {
  const from = new THREE.Vector3(...a)
  const to = new THREE.Vector3(...b)
  const l = from.distanceTo(to)
  const g = new THREE.CylinderGeometry(end, r, l, sides, 1).translate(0, l / 2, 0)
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize())).translate(...a)
}
const boxAt = (w: number, h: number, d: number, x: number, y: number, z: number, yaw = 0): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).rotateY(yaw).translate(x, y, z)

/** Folds of hanging cloth: -1..1. */
const folds = (u: number, n: number, ph: number): number => Math.sin(u * Math.PI * 2 * n + ph) * 0.65 + Math.sin(u * Math.PI * 2 * n * 2.3 + ph * 1.7) * 0.35

/** A wall tent: a ridge pole on two uprights, cloth that sags between, a dyed valance, the front drawn open. */
function ridgeTent(k: Kit, d: Dyes, rng: () => number, s: { w: number; deep: number; wall: number; top: number; grand: boolean }): void {
  const { w, deep, wall, top, grand } = s
  const ph = rng() * 6
  const eave = w + 0.22
  const z0 = -deep
  const z1 = deep
  const bays = grand ? 4 : 3
  const sag = grand ? 0.1 : 0.13
  const ridgeY = (u: number): number => top - 0.09 * Math.sin(u * Math.PI)
  const striped = (u: number): number => Math.floor(u * bays * 2) % 2
  for (const side of [-1, 1]) {
    // the roof hangs in from the ridge to the eaves, and between the ropes that hold it
    const roof = (u: number, v: number): V3 => {
      const y = ridgeY(u) + (wall - ridgeY(u)) * v - sag * Math.sin(v * Math.PI) - 0.06 * v * Math.sin(u * bays * Math.PI) ** 2
      return [side * eave * v, y, z0 + (z1 - z0) * u]
    }
    k.sheet(bays * 4, 5, roof, (u, v) => {
      const band = u < 1 / (bays * 4) || u > 1 - 1 / (bays * 4)
      return [band || (grand && striped(u)) ? d.main : striped(u) ? d.shade : d.canvas, 0.86 + 0.14 * v + 0.04 * folds(u, bays, ph)]
    })
    // the valance: a dyed strip below the eave, cut in points
    k.sheet(bays * 8, 3, (u, v) => {
      const [x, y, z] = roof(u, 1)
      const drop = (grand ? 0.4 : 0.26) * v
      return [x + side * 0.02 * v, y - drop * (v === 1 ? 0.72 + 0.28 * Math.abs(Math.sin(u * bays * 4 * Math.PI)) : 1), z]
    }, (_u, v) => [v > 0.7 ? d.trim : d.main, 0.95])
    // the wall under it, pegged out a little at its foot
    k.sheet(bays * 6, 3, (u, v) => [side * (w - 0.03 + 0.16 * v + 0.035 * folds(u, bays * 2, ph) * (0.3 + v)), (wall - 0.02) * (1 - v) - 0.04 * v, z0 + (z1 - z0) * u], (u, v) => [d.canvas, (0.92 - 0.34 * v * v) * (0.97 + 0.05 * folds(u, bays * 2, ph))])
    // ropes and pegs
    for (let i = 0; i <= bays; i++) {
      const z = z0 + ((z1 - z0) * i) / bays
      const out: V3 = [side * (eave + 0.75), 0.04, z + (i === 0 ? -0.3 : i === bays ? 0.3 : 0)]
      k.rope([side * eave, wall, z], out, d.hide)
      k.pole([out[0] - side * 0.05, -0.1, out[2]], [out[0] + side * 0.07, 0.2, out[2]], 0.03, d.wood)
    }
    // the front flap of this side, gathered and tied to its pole
    k.sheet(8, 6, (u, v) => {
      const y = v * (wall + (top - wall) * 0.42)
      const tied = 1 - 0.5 * Math.exp(-(((y - wall * 0.55) / (wall * 0.35)) ** 2))
      const edge = Math.min(w, (w * (top - y)) / Math.max(0.01, top - wall)) - 0.03
      return [side * (edge - u * w * 0.36 * tied * Math.min(1, edge / w + 0.2)), y, z1 - 0.04 + 0.06 * folds(u, 2, ph + side)]
    }, (u, v) => [u > 0.86 ? d.main : d.canvas, (0.66 + 0.3 * Math.min(1, v * 2)) * (0.94 + 0.09 * folds(u, 2, ph + side))])
  }
  // the gable over the way in, and the back
  const gable = (z: number, foot: number, dye: number, out: number): void => {
    k.sheet(10, 6, (u, v) => {
      const y = foot + (top - 0.02 - foot) * v
      const half = y < wall ? w : (w * (top - y)) / (top - wall)
      return [(u * 2 - 1) * half, y, z + out * 0.03 * folds(u, 3, ph) * (1 - v)]
    }, (u, v) => [dye, (0.62 + 0.38 * Math.min(1, v * 1.6)) * (0.96 + 0.06 * folds(u, 3, ph))])
  }
  gable(z0 + 0.02, 0, d.shade, -1)
  gable(z1 - 0.01, wall + (top - wall) * 0.4, grand ? d.main : d.canvas, 1)
  if (grand) {
    // the commander's mark over the way in: a disc on a disc
    for (const [r, hex, z] of [[0.5, d.trim, 0.05], [0.38, d.main, 0.07], [0.2, d.trim, 0.09]] as const) k.lump(new THREE.CircleGeometry(r, 24).translate(0, wall + (top - wall) * 0.62, z1 + z), hex)
  }
  // it is dark in there: a mat, a bed roll, a chest
  k.lump(boxAt(w * 1.9, 0.05, deep * 1.9, 0, 0.02, 0), DARK, 0.8)
  if (grand) {
    k.wood(boxAt(2, 0.1, 1.1, 0, 0.86, 0.3), d.wood, 1.2)
    k.lump(boxAt(1.5, 0.02, 0.8, 0.1, 0.93, 0.3, 0.06), 0xd9c9a0)
    for (const x of [-0.85, 0.85]) k.wood(boxAt(0.12, 0.84, 0.9, x, 0.42, 0.3), d.wood)
  } else {
    k.lump(new THREE.CylinderGeometry(0.2, 0.2, 0.8, 8).rotateZ(Math.PI / 2).translate(-w * 0.45, 0.24, 0.3), d.main, 0.8)
    k.wood(boxAt(0.8, 0.45, 0.5, w * 0.45, 0.25, 0.1, 0.2), d.wood, 0.9)
  }
  for (const z of [z0 + 0.06, z1 - 0.06]) {
    k.pole([0, 0, z], [0, top + 0.42, z], grand ? 0.08 : 0.055, d.wood)
    k.lump(new THREE.SphereGeometry(grand ? 0.13 : 0.08, 8, 6).translate(0, top + 0.46, z), d.trim)
    for (const x of [-w, w]) k.pole([x, 0, z], [x, wall, z], 0.045, d.wood)
  }
  if (grand) {
    // the front of the roof goes on as an awning on two tall poles
    k.sheet(9, 5, (u, v) => [(u * 2 - 1) * (w * 0.8 + 0.2 * v), wall + 0.12 - 0.1 * v - 0.16 * Math.sin(v * Math.PI) - 0.07 * v * Math.sin(u * Math.PI * 3) ** 2, z1 + 1.5 * v], (u, v) => [Math.floor(u * 9) % 2 ? d.main : d.canvas, 0.9 + 0.1 * v])
    for (const x of [-1, 1]) {
      const at: V3 = [x * (w * 0.8 + 0.2), wall + 0.12, z1 + 1.5]
      k.pole([at[0], 0, at[2]], at, 0.055, d.wood)
      k.rope(at, [at[0] + x * 0.5, 0.03, at[2] + 0.7], d.hide)
    }
  }
}

/** A round officers' tent: one mast, a roof of dyed and plain breadths, a scalloped valance, its door tied back. */
function roundTent(k: Kit, d: Dyes, rng: () => number): void {
  const ph = rng() * 6
  const R = 2
  const wall = 1.25
  const top = 3.35 + rng() * 0.3
  const seams = 12
  const door = 0.42 // half the way in (rad)
  const taut = (a: number): number => 1 - 0.035 * Math.sin((a * seams) / 2) ** 2
  k.sheet(seams * 3, 7, (u, v) => {
    const a = u * Math.PI * 2
    const r = (0.05 + (R + 0.2 - 0.05) * v ** 1.12) * (1 - (1 - taut(a)) * v)
    return [Math.sin(a) * r, top + (wall - top) * v - 0.24 * Math.sin(v * Math.PI) * (1 - v * 0.3), Math.cos(a) * r]
  }, (u, v) => [Math.floor(u * seams + 1e-6) % 2 ? d.main : d.canvas, 0.84 + 0.16 * v])
  k.sheet(seams * 6, 3, (u, v) => {
    const a = u * Math.PI * 2
    const r = (R + 0.2) * taut(a) + 0.02 * v
    return [Math.sin(a) * r, wall - 0.32 * v * (v === 1 ? 0.7 + 0.3 * Math.abs(Math.sin(a * seams)) : 1), Math.cos(a) * r]
  }, (_u, v) => [v > 0.7 ? d.trim : d.main, 0.96])
  k.sheet(48, 3, (u, v) => {
    const a = door + (Math.PI * 2 - door * 2) * u
    const r = R + 0.14 * v + 0.05 * folds(u, 9, ph) * (0.3 + v)
    return [Math.sin(a) * r, (wall + 0.02) * (1 - v) - 0.04 * v, Math.cos(a) * r]
  }, (u, v) => [d.canvas, (0.92 - 0.34 * v * v) * (0.97 + 0.06 * folds(u, 9, ph))])
  for (const s of [-1, 1]) {
    // the door's two halves
    k.sheet(6, 5, (u, v) => {
      const tied = 1 - 0.55 * Math.exp(-(((v - 0.45) / 0.3) ** 2))
      const a = s * (door - u * 0.26 * tied)
      const r = R + 0.05 + 0.07 * folds(u, 1.5, ph) + 0.06 * (1 - v)
      return [Math.sin(a) * r, wall * v, Math.cos(a) * r]
    }, (u, v) => [u > 0.8 ? d.trim : d.main, (0.68 + 0.3 * v) * (0.95 + 0.08 * folds(u, 1.5, ph))])
  }
  k.lump(new THREE.CylinderGeometry(R - 0.05, R - 0.05, 0.05, 20).translate(0, 0.02, 0), DARK, 0.75)
  k.pole([0, 0, 0], [0, top + 0.55, 0], 0.07, d.wood)
  k.lump(new THREE.ConeGeometry(0.1, 0.34, 8).translate(0, top + 0.68, 0), d.trim)
  k.lump(new THREE.SphereGeometry(0.11, 8, 6).translate(0, top + 0.5, 0), d.trim)
  k.wood(boxAt(0.9, 0.45, 0.5, -0.8, 0.25, -0.5, 0.5), d.wood, 0.9)
  k.lump(new THREE.CylinderGeometry(0.2, 0.2, 0.9, 8).rotateZ(Math.PI / 2).rotateY(0.4).translate(0.75, 0.24, -0.3), d.trim, 0.8)
  for (let i = 0; i < seams / 2; i++) {
    const a = ((i + 0.5) / (seams / 2)) * Math.PI * 2 + 0.01
    const r = R + 0.2
    k.rope([Math.sin(a) * r, wall, Math.cos(a) * r], [Math.sin(a) * (r + 0.55), 0.04, Math.cos(a) * (r + 0.55)], d.hide)
    k.pole([Math.sin(a) * (r + 0.5), -0.1, Math.cos(a) * (r + 0.5)], [Math.sin(a) * (r + 0.62), 0.2, Math.cos(a) * (r + 0.62)], 0.03, d.wood)
  }
}

/** Where a fire burns over the ground (m), for whoever draws the flames. */
export const HEARTH = { y: 0.12, wide: 0.62, high: 0.95 } as const

function firePit(k: Kit, d: Dyes, rng: () => number): void {
  k.lump(new THREE.CylinderGeometry(0.62, 0.7, 0.05, 14).translate(0, 0.01, 0), SOOT, 0.7)
  for (let i = 0; i < 9; i++) {
    const a = ((i + rng() * 0.4) / 9) * Math.PI * 2
    k.lump(new THREE.DodecahedronGeometry(0.15 + rng() * 0.05, 0).scale(1, 0.7, 1.15).rotateY(rng() * 6).translate(Math.sin(a) * 0.62, 0.07, Math.cos(a) * 0.62), STONE, 0.8 + rng() * 0.3)
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rng()
    k.pole([Math.sin(a) * 0.46, 0.06, Math.cos(a) * 0.46], [-Math.sin(a) * 0.06, 0.34, -Math.cos(a) * 0.06], 0.06, d.wood, 0.55)
  }
  // a pot on three legs over it
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5
    k.pole([Math.sin(a) * 0.8, 0, Math.cos(a) * 0.8], [0, 1.75, 0], 0.035, d.wood)
  }
  k.rope([0, 1.7, 0], [0, 1.25, 0], SOOT)
  k.lump(new THREE.SphereGeometry(0.25, 12, 8, 0, Math.PI * 2, 0.9, Math.PI).translate(0, 1.08, 0), SOOT, 1.4)
  k.lump(new THREE.TorusGeometry(0.2, 0.025, 5, 14).rotateX(Math.PI / 2).translate(0, 1.23, 0), SOOT, 2)
}

function rack(k: Kit, d: Dyes, rng: () => number): void {
  for (const x of [-1.1, 1.1]) for (const s of [-1, 1]) k.pole([x, 0, s * 0.42], [x, 1.25, -s * 0.05], 0.05, d.wood)
  k.pole([-1.25, 1.15, 0], [1.25, 1.15, 0], 0.045, d.wood, 1.1, 0.045)
  for (let i = 0; i < 6; i++) {
    const x = -0.9 + i * 0.36 + (rng() - 0.5) * 0.08
    const top = 2.3 + rng() * 0.25
    k.pole([x, 0, 0.5], [x + (rng() - 0.5) * 0.1, top, -0.35], 0.022, d.wood, 1.3)
    k.lump(new THREE.ConeGeometry(0.055, 0.32, 4).scale(1, 1, 0.4).rotateX(-0.36).translate(x, top + 0.13, -0.4), d.metal)
    k.lump(new THREE.ConeGeometry(0.06, 0.2, 6).rotateX(Math.PI - 0.36).translate(x, top - 0.12, -0.31), d.main)
  }
  // two shields leaning on it
  for (const x of [-0.62, 0.55]) {
    k.lump(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 18).rotateX(Math.PI / 2 - 0.3).translate(x, 0.42, 0.62), d.main)
    k.lump(new THREE.TorusGeometry(0.42, 0.035, 5, 18).rotateX(-0.3).translate(x, 0.42, 0.63), d.metal)
    k.lump(new THREE.SphereGeometry(0.12, 8, 6).translate(x, 0.43, 0.65), d.trim)
  }
}

function stores(k: Kit, d: Dyes, rng: () => number): void {
  const crate = (x: number, y: number, z: number, s: number, yaw: number): void => {
    k.wood(boxAt(s, s * 0.8, s, x, y + s * 0.4, z, yaw), d.wood, 1.35)
    // (its corner posts and lid stand out from the boards)
    for (const u of [-1, 1]) for (const v of [-1, 1]) {
      const c = Math.cos(yaw)
      const n = Math.sin(yaw)
      const a = (u * s) / 2
      const b = (v * s) / 2
      k.wood(boxAt(0.09, s * 0.84, 0.09, x + a * c + b * n, y + s * 0.41, z - a * n + b * c, yaw), d.wood, 0.85)
    }
    k.wood(boxAt(s * 1.06, 0.05, s * 1.06, x, y + s * 0.82, z, yaw), d.wood, 1.05)
  }
  crate(-0.72, 0, -0.2, 0.82, 0.1 + rng() * 0.2)
  crate(-0.66, 0.68, -0.22, 0.58, -0.3 + rng() * 0.3)
  crate(0.1, 0, -0.35, 0.7, -0.15)
  const barrel = (x: number, z: number): void => {
    const r = [0.26, 0.32, 0.34, 0.32, 0.26]
    k.wood(new THREE.LatheGeometry([new THREE.Vector2(0.001, 0), ...r.map((q, i) => new THREE.Vector2(q, (i / 4) * 0.86)), new THREE.Vector2(0.001, 0.84)], 12).translate(x, 0, z), d.wood, 1.15)
    for (const y of [0.16, 0.7]) k.lump(new THREE.TorusGeometry(0.31, 0.02, 4, 14).rotateX(Math.PI / 2).translate(x, y, z), d.metal, 0.6)
  }
  barrel(0.86, -0.28)
  barrel(0.7, 0.42)
  // full sacks in front
  for (const [x, z, s] of [[-0.3, 0.45, 0.3], [0.12, 0.52, 0.27], [-0.1, 0.4, 0.26]] as const) k.lump(new THREE.SphereGeometry(s, 9, 7).scale(1, s < 0.27 ? 0.72 : 0.85, 0.9).translate(x, s < 0.27 ? 0.52 : 0.2, z), d.hide, 0.92 + rng() * 0.12)
}

/** The drum the march is beaten on: a barrel on its side in a frame, skins to front and back. */
function drum(k: Kit, d: Dyes): void {
  const y = 1.15
  k.wood(new THREE.LatheGeometry([0.56, 0.66, 0.7, 0.66, 0.56].map((r, i) => new THREE.Vector2(r, i * 0.24 - 0.48)), 18).rotateX(Math.PI / 2).translate(0, y, 0), d.main, 0.9)
  for (const s of [-1, 1]) {
    k.lump(new THREE.CircleGeometry(0.56, 20).rotateY(s > 0 ? 0 : Math.PI).translate(0, y, s * 0.485), 0xe0d2b0)
    k.lump(new THREE.CircleGeometry(0.2, 16).rotateY(s > 0 ? 0 : Math.PI).translate(0, y, s * 0.492), d.main)
    k.lump(new THREE.TorusGeometry(0.565, 0.035, 5, 20).translate(0, y, s * 0.47), d.trim)
    for (const x of [-0.78, 0.78]) k.pole([x, 0, s * 0.5], [x * 0.93, 1.5, s * 0.06], 0.055, d.wood)
  }
  for (const x of [-0.72, 0.72]) k.pole([x, y, -0.02], [x * 0.85, y, 0.02], 0.07, d.wood)
  k.pole([-0.9, 0.3, 0.38], [0.9, 0.3, 0.38], 0.04, d.wood, 1, 0.04)
  k.pole([-0.9, 0.3, -0.38], [0.9, 0.3, -0.38], 0.04, d.wood, 1, 0.04)
}

/** A stretch of sharpened logs, leaning out over the ditch. */
function stakes(k: Kit, d: Dyes, rng: () => number): void {
  for (let i = 0; i < 8; i++) {
    const x = -1.72 + i * 0.49 + (rng() - 0.5) * 0.08
    const h = 1.9 + rng() * 0.45
    const r = 0.11 + rng() * 0.03
    const lean = 0.25 + rng() * 0.12
    const dir = new THREE.Vector3((rng() - 0.5) * 0.12, 1, lean).normalize()
    const tip = dir.clone().multiplyScalar(h)
    k.pole([x, -0.1, -0.2], [x + tip.x, tip.y - 0.1, tip.z - 0.2], r, d.wood, 0.9 + rng() * 0.25, r * 0.92, 7)
    const end = dir.clone().multiplyScalar(h + 0.42)
    k.pole([x + tip.x, tip.y - 0.1, tip.z - 0.2], [x + end.x, end.y - 0.1, end.z - 0.2], r * 0.92, d.hide, 1, 0.01, 7)
  }
  k.pole([-1.85, 0.95, 0.24], [1.85, 0.95, 0.24], 0.07, d.wood, 0.8, 0.07)
}

export function build(kind: CampKind, d: Dyes, seed: number): Kit {
  const k = new Kit()
  const rng = makeRng(seed)
  if (kind === 'command') ridgeTent(k, d, rng, { w: 2.7, deep: 1.9, wall: 1.95, top: 3.9, grand: true })
  else if (kind === 'ridge') ridgeTent(k, d, rng, { w: 1.45, deep: 1.95, wall: 1.05, top: 2.45 + rng() * 0.2, grand: false })
  else if (kind === 'round') roundTent(k, d, rng)
  else if (kind === 'fire') firePit(k, d, rng)
  else if (kind === 'rack') rack(k, d, rng)
  else if (kind === 'stores') stores(k, d, rng)
  else if (kind === 'drum') drum(k, d)
  else stakes(k, d, rng)
  return k
}

/** Everything of one material as one geometry; the parts are given back. */
export function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((g) => {
    if (!g.index) return g
    const n = g.toNonIndexed()
    g.dispose()
    return n
  })
  const all = mergeGeometries(flat)
  for (const g of flat) g.dispose()
  if (!all) throw new Error('the parts do not fit together')
  return all
}
