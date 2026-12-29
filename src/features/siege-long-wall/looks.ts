// The wall's further stretches and their towers, one mesh a side in the material of the siege's own walls (so no shader is made
// for it), and the size of the stones on the round towers the siege builds itself.
import * as THREE from 'three'
import { WORLD } from '../../bases/integration/stage3/siege-world.ts'
import { FACE, type Spot } from '../../bases/integration/stage3/ground.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { LAYOUT } from '../../bases/layout/index.ts'
import { Parts, box, place, tint } from '../../game/city-geo.ts'
import { LONG, MIDDLE, drumOf, stretches, type Drum } from './plan.ts'

/** Wall and coping, as the siege's own walls have them (`TONES` in siege-world.ts, which it keeps to itself; the test compares). */
export const TONE: Readonly<Record<FactionId, { wall: number; cap: number }>> = {
  stone: { wall: 0xa9aa9c, cap: 0x66706a },
  tide: { wall: 0xdfe9ee, cap: 0x9fc4d8 },
  flame: { wall: 0x6a605e, cap: 0x3a3032 },
  gale: { wall: 0xe4dfd0, cap: 0xb7a98c },
}
/** The inside of an arrow loop. */
const DARK = 0x14110e
/** Metres a repeat of the stone, as on the walls. */
export const TILE = 1.6
const H = LAYOUT.wallHeight
const SIDES = 20

/** A round of stone whose courses are as high as the wall's, and meet where the round closes. */
function round(top: number, foot: number, h: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(top, foot, h, SIDES)
  const n = g.getAttribute('normal')
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  const about = Math.round((Math.PI * (top + foot)) / TILE)
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(n.getY(i)) > 0.9) uv.setXY(i, (uv.getX(i) * top * 2) / TILE, (uv.getY(i) * top * 2) / TILE)
    else uv.setXY(i, uv.getX(i) * about, (uv.getY(i) * h) / TILE)
  }
  return g
}

function tower(P: Parts, x: number, d: Drum, t: { wall: number; cap: number }): void {
  const S = WORLD.sunk
  const h = H + d.over
  P.add(place(tint(round(d.top, d.foot, h + S), t.wall), x, (h - S) / 2, MIDDLE))
  // a band at the height of the wall's own, and the platform on its corbels
  const at = d.foot + ((d.top - d.foot) * H) / h
  P.add(place(tint(round(at + 0.12, at + 0.12, 0.35), t.cap), x, H - 0.2, MIDDLE))
  const wide = d.top + 0.42
  const corbels = 16
  for (let i = 0; i < corbels; i++) {
    const a = (i / corbels) * Math.PI * 2
    P.add(place(tint(box(0.36, 0.6, 0.6), t.cap), x + Math.sin(a) * (d.top + 0.12), h - 0.72, MIDDLE + Math.cos(a) * (d.top + 0.12), a))
  }
  P.add(place(tint(round(wide, wide, 0.45), t.cap), x, h - 0.22, MIDDLE))
  const merlons = 10
  for (let i = 0; i < merlons; i++) {
    const a = ((i + 0.5) / merlons) * Math.PI * 2
    P.add(place(tint(box(1.15, 0.95, 0.5), t.wall), x + Math.sin(a) * (wide - 0.27), h + 0.46, MIDDLE + Math.cos(a) * (wide - 0.27), a))
  }
  // arrow loops toward the field, each under its lintel
  for (const [a, y] of [[-0.62, 3.1], [0.62, 3.1], [0, H - 1.7]] as const) {
    const r = d.foot + ((d.top - d.foot) * y) / h - 0.03
    const px = x + Math.sin(a) * r
    const pz = MIDDLE - Math.cos(a) * r
    P.add(place(tint(box(0.24, 1.5, 0.16), DARK), px, y, pz, -a))
    P.add(place(tint(box(0.8, 0.26, 0.3), t.cap), px, y + 0.88, pz, -a))
  }
}

/** A stretch of wall with its band, its battlements and a sloped foot, as the base's own. */
function wall(P: Parts, from: number, to: number, t: { wall: number; cap: number }): void {
  const S = WORLD.sunk
  const M = WORLD.merlon
  const w = to - from
  const x = (from + to) / 2
  P.add(place(tint(box(w, H + S, LAYOUT.wallThickness), t.wall), x, (H - S) / 2, MIDDLE))
  P.add(place(tint(box(w, 0.35, LAYOUT.wallThickness + 0.24), t.cap), x, H - 0.2, MIDDLE))
  const n = Math.max(1, Math.round(w / (M.w + M.gap)))
  for (let i = 0; i < n; i++) P.add(place(tint(box(M.w, M.h, M.d), t.cap), from + ((i + 0.5) * w) / n, H + M.h / 2, FACE + M.d / 2))
  // buttresses, or thirty metres of it are one bare sheet
  const m = Math.max(1, Math.round(w / 8.5))
  for (let i = 1; i < m; i++) {
    const at = from + (i * w) / m
    P.add(place(tint(box(1.3, H - 1.6 + S, 0.8), t.wall), at, (H - 1.6 - S) / 2, FACE - 0.4))
    P.add(place(tint(box(1.5, 0.28, 0.98), t.cap), at, H - 1.5, FACE - 0.42))
  }
}

export class LongWall {
  readonly group = new THREE.Group()

  constructor(faction: FactionId, stone: THREE.Material) {
    this.group.name = 'siege-long-wall'
    const t = TONE[faction]
    for (const side of [1, -1] as const) {
      const P = new Parts()
      LONG.towers.forEach((x, i) => tower(P, side * x, drumOf(i), t))
      for (const s of stretches()) wall(P, Math.min(side * s.from, side * s.to), Math.max(side * s.from, side * s.to), t)
      this.group.add(P.mesh(stone)!)
    }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of this.group.children) (o as THREE.Mesh).geometry.dispose()
  }
}

/**
 * The siege's own round towers wear the stone once round and once from top to bottom: blocks two metres high beside a wall of
 * twenty-centimetre courses. Gives their sides the wall's courses; returns how many corners it has changed.
 */
export function evenStones(g: THREE.BufferGeometry, drums: readonly Spot[]): number {
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const uv = g.getAttribute('uv') as THREE.BufferAttribute | undefined
  if (!uv) return 0
  let done = 0
  // (three corners a triangle, as `Parts` merges them: a triangle belongs to a round as a whole or not at all)
  for (let i = 0; i + 2 < p.count; i += 3) {
    const d = drums.find((q) => onRound(p, n, i, q) && onRound(p, n, i + 1, q) && onRound(p, n, i + 2, q))
    if (!d) continue
    let lo = Infinity
    let hi = -Infinity
    let r = 0
    for (let k = i; k < i + 3; k++) {
      lo = Math.min(lo, p.getY(k))
      hi = Math.max(hi, p.getY(k))
      r = Math.max(r, away(p, k, d))
    }
    const about = Math.round((Math.PI * 2 * r) / TILE)
    for (let k = i; k < i + 3; k++) {
      uv.setXY(k, uv.getX(k) * about, (uv.getY(k) * (hi - lo)) / TILE)
      done++
    }
  }
  if (done) uv.needsUpdate = true
  return done
}

const away = (p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number, d: Spot): number => Math.sqrt((p.getX(i) - d.x) ** 2 + (p.getZ(i) - d.z) ** 2)

/** Is a corner on the side of a round about `d`? Its normal then points straight away from the middle, which a box's never does. */
function onRound(p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, n: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number, d: Spot): boolean {
  const r = away(p, i, d)
  if (r < 1.2 || r > 3.4 || Math.abs(n.getY(i)) > 0.5) return false
  const flat = Math.sqrt(n.getX(i) ** 2 + n.getZ(i) ** 2)
  return ((p.getX(i) - d.x) * n.getX(i) + (p.getZ(i) - d.z) * n.getZ(i)) / (r * flat) > 0.9999
}
