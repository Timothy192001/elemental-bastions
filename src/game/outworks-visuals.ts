// The Hollow Citadel's outworks (Fortress Siege 10.5), drawn only from `fortressFeatures`: the trenches (plank
// revetments, posts, duckboards, sandbags on the lip; nothing where a crossing fills them), the palisade (one
// breakable group per run, 'palisade-0..3'), the plank crossings, the two watch forts (log walls, corner tower,
// walkway, open gate), the redoubt (low stone star walls with embrasures, fire steps, stairs, an open gate),
// the batteries (sandbag rings open to the north, a catapult whose arm swings: `fire(id)`), your camp (tents,
// the war table inside curtain screens, nobori banners in the war band's dyes and crests from `getWarband()`,
// repainted when the band changes) and the litter of the siege (broken carts, spent stones, burnt stakes).
//
// Called from `buildFortress` (fortress-visuals.ts) so it shares the castle's materials and chunks: everything
// here goes in chunks named `works-<col>-<row>` (140 x 60 m cells) or `camp`, each a LOD like the castle's, not
// drawn at all past `FORT_ART.cull`. Glow (fires) is near only, so a far chunk is one draw call. No lights.
//
// Nothing here may run at module load: fortress-visuals.ts imports this file and this file imports it back.

import * as THREE from 'three'
import { LOOK, Sink, banner, brazier, bx, cyl, frame, hash, mergeAll, pick, rod, slateRoof, solidLine, solidRect, type Mats } from './fortress-visuals.ts'
import type { FortFeature, Pt } from './fortress.ts'
import { heightAt, surfaceAt } from './terrain.ts'
import { crestSvg, getWarband } from './army-builder.ts'
import { DYES, type Warband } from './warband.ts'

export type F<K extends FortFeature['k']> = Extract<FortFeature, { k: K }>

export interface WorksKit {
  /** a chunk's sink (made on first use) */
  ch(name: string): Sink
  /** a part that can be broken or burnt (10.9): its own group in the chunk's near level */
  breakable(id: string, chunk: string, far: boolean, stage?: number): Sink
  /** a breakable part drawn once per break stage (10.9): `draw(sink, stage)` now for 0, later (idle) for 1-3 */
  stages(id: string, chunk: string, far: boolean, draw: (s: Sink, st: number) => void): void
  /** a moving part (world coordinates) drawn with the chunk's near level */
  near(chunk: string, o: THREE.Object3D): void
  /** a part drawn at every distance, outside the chunks (water) */
  always(o: THREE.Object3D): void
  mats: Mats
}

export interface WorksLooks {
  fire(id: string): boolean
}

export const WOOD = [0x6b5236, 0x5d4730, 0x76603f, 0x54412c]
export const RAW = [0x8a6d48, 0x7d6241]
export const SACK = [0x8d7b58, 0x9a8862, 0x7f6f4f, 0x86775a]
export const CANVAS = [0xd9d0bb, 0xcfc4ab, 0xe2dac6]
export const CHAR = [0x2e2824, 0x3a312b, 0x45392f]
export const STONE_BALL = [0x7d7a80, 0x8c8890, 0x6f6c73]
export const ROPE = 0xa48d63
export const EMBER = 0xff7a26
export const EMBER_CORE = 0xffd08a

/** Ground under a part: never below the drawn ground (it is made of 2 m triangles), nor below the true height. */
export const gy = (x: number, z: number) => Math.max(heightAt(x, z), surfaceAt(x, z))

/** The chunk for a point: 140 m columns, 60 m rows. */
function cell(x: number, z: number): string {
  const col = Math.max(-1, Math.min(1, Math.round(x / 140)))
  const row = Math.floor((z + 180) / 60)
  return `works-${col}-${row}`
}

/** A sandbag (about 0.8 x 0.34 x 0.5 m), its long side along local x. */
export function bag(): THREE.BufferGeometry {
  return new THREE.SphereGeometry(1, 7, 4).scale(0.41, 0.17, 0.26)
}

/** Parts that are only drawn near (fires): kept out of a chunk's far mesh. */
export function nearOnly(into: Sink, draw: (s: Sink) => void): void {
  const s = new Sink(null)
  draw(s)
  into.stone.push(...s.stone)
  into.plain.push(...s.plain)
  into.glow.push(...s.glow)
}

/** A camp fire on the ground at world (x, z): a ring of stones, crossed logs, an orange flame. */
export function campFire(s: Sink, x: number, z: number, seed: number): void {
  nearOnly(s, (n) => {
    const y = gy(x, z)
    n.world()
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2
      n.add('plain', new THREE.DodecahedronGeometry(0.22, 0).translate(x + Math.sin(a) * 0.75, y + 0.08, z + Math.cos(a) * 0.75), pick(STONE_BALL, seed + i))
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI + seed
      n.add('plain', rod(x - Math.sin(a) * 0.6, y + 0.05, z - Math.cos(a) * 0.6, x + Math.sin(a) * 0.6, y + 0.22, z + Math.cos(a) * 0.6, 0.08), CHAR[i % 3])
    }
    n.add('glow', new THREE.ConeGeometry(0.42, 1.2, 7).translate(x, y + 0.75, z), EMBER, true, 1.5)
    n.add('glow', new THREE.ConeGeometry(0.22, 0.7, 6).translate(x, y + 0.5, z), EMBER_CORE, true, 1.6)
  })
}

// ---------- the trenches ----------

function trench(k: WorksKit, ft: F<'trench'>, crossings: F<'crossing'>[], seed: number): void {
  const half = ft.w / 2
  const floor = half - 1.5
  const north = (nx: number, nz: number) => (nz >= 0 ? [nx, nz] : [-nx, -nz])
  for (let i = 0; i + 1 < ft.pts.length; i++) {
    const a = ft.pts[i]
    const b = ft.pts[i + 1]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const ux = (b.x - a.x) / len
    const uz = (b.z - a.z) / len
    const [nx, nz] = north(-uz, ux)
    const pieces = Math.max(1, Math.round(len / 3))
    const L = len / pieces
    for (let j = 0; j < pieces; j++) {
      const n0 = seed + i * 97 + j * 7.3
      const mx = a.x + ux * (j + 0.5) * L
      const mz = a.z + uz * (j + 0.5) * L
      // a crossing fills the trench: nothing of it there
      if (crossings.some((c) => Math.abs(mx - c.x) < c.w / 2 + 1.2 && Math.abs(mz - c.z) < c.len / 2 + 1.5)) continue
      const s = k.ch(cell(mx, mz))
      for (const side of [-1, 1]) {
        const ox = nx * side
        const oz = nz * side
        // the revetment leans on the trench's side: from below the floor's edge up to just short of the lip
        const yb = gy(mx + ox * floor, mz + oz * floor) - 0.35
        const yt = gy(mx + ox * (half + 0.3), mz + oz * (half + 0.3)) + 0.14
        const zb = floor - 0.15
        const zt = half - 0.15
        const dy = yt - yb
        const dz = zt - zb
        const th = Math.atan2(dz, dy)
        const sl = Math.hypot(dy, dz)
        s.at(frame(mx, 0, mz, ox, oz))
        for (let q = 0; q < 3; q++) {
          const f = (q + 0.5) / 3
          s.add('plain', bx(L - 0.05, sl / 3 - 0.03, 0.09).rotateX(th).translate(0, yb + dy * f, zb + dz * f), pick(WOOD, n0 + side * 3 + q))
        }
        // a post at the piece's start (and at the run's end)
        for (const px of j === pieces - 1 ? [-L / 2, L / 2] : [-L / 2]) {
          s.add('plain', rod(px, yb, zb - 0.1, px, yt + 0.35, zt - 0.05, 0.1, 5), pick(RAW, n0 + px))
        }
        // sandbags on the south lip now and then (the attackers' side)
        if (oz < 0 && hash(n0 * 1.7) < 0.22) {
          const yl = gy(mx + ox * (half + 0.9), mz + oz * (half + 0.9))
          for (let q = 0; q < 4; q++) s.add('plain', bag().translate(-1.2 + q * 0.8, yl + 0.12, half + 0.9), pick(SACK, n0 + q))
          for (let q = 0; q < 3; q++) s.add('plain', bag().translate(-0.8 + q * 0.8, yl + 0.42, half + 0.95), pick(SACK, n0 + q + 9))
        }
      }
      // duckboards down the floor
      if (hash(n0 * 2.3) < 0.75) {
        const yf = gy(mx, mz) + 0.05
        s.at(frame(mx, 0, mz, nx, nz))
        for (const z of [-0.45, 0.45]) s.add('plain', bx(L - 0.1, 0.08, 0.1).translate(0, yf, z), pick(RAW, n0 + z), false)
        for (let q = 0; q < 6; q++) s.add('plain', bx(0.24, 0.05, 1.25).translate(-L / 2 + (q + 0.5) * (L / 6), yf + 0.065, 0), pick(WOOD, n0 + q * 1.1), false)
      }
    }
  }
}

// ---------- the palisade ----------

function palisade(k: WorksKit, ft: F<'palisade'>, seed: number): void {
  const first = ft.pts[0]
  const last = ft.pts[ft.pts.length - 1]
  const chunk = cell((first.x + last.x) / 2, (first.z + last.z) / 2)
  k.stages(ft.id, chunk, true, (sk, st) => palisadeStage(sk, ft, seed, st))
}

/**
 * One palisade run at break stage `st` (10.9): 0 whole; 1 a few stakes snapped or knocked flat; 2 half of them,
 * the rails broken; 3 burnt down: charred stumps, fallen stakes, a few still glowing.
 */
function palisadeStage(s: Sink, ft: F<'palisade'>, seed: number, st: number): void {
  s.world()
  const snap = [0, 0.14, 0.45, 0.82][st]
  const fall = [0, 0.05, 0.15, 0.14][st]
  let n = seed
  for (let i = 0; i + 1 < ft.pts.length; i++) {
    const a = ft.pts[i]
    const b = ft.pts[i + 1]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const ux = (b.x - a.x) / len
    const uz = (b.z - a.z) / len
    // south: the side facing the trench and the attackers
    let sx = -uz
    let sz = ux
    if (sz > 0) {
      sx = -sx
      sz = -sz
    }
    const count = Math.max(1, Math.round(len / 0.42))
    for (let j = 0; j < count; j++) {
      n += 1.31
      const t = (j + 0.5) / count
      const x = a.x + (b.x - a.x) * t + sx * (hash(n) - 0.5) * 0.08
      const z = a.z + (b.z - a.z) * t + sz * (hash(n) - 0.5) * 0.08
      const y0 = gy(x, z) - 0.35
      const h = ft.h + 0.35 + (hash(n * 1.9) - 0.5) * 0.5
      const lean = 0.22 + hash(n * 2.7) * 0.12
      const tx = x + sx * lean + ux * (hash(n * 3.1) - 0.5) * 0.1
      const tz = z + sz * lean + uz * (hash(n * 3.1) - 0.5) * 0.1
      const r = 0.15 + hash(n * 4.3) * 0.04
      // the same stakes break at every stage once broken (the roll is the stake's, not the stage's)
      const roll = hash(n * 5.9 + 0.3)
      const burnt = st === 3
      const wood = burnt ? pick(CHAR, n) : pick(WOOD, n)
      if (roll < fall) {
        // knocked flat, towards the inside (north)
        const fx = x - sx * (h * 0.85) + ux * (hash(n * 6.1) - 0.5) * 1.2
        const fz = z - sz * (h * 0.85) + uz * (hash(n * 6.1) - 0.5) * 1.2
        s.add('plain', rod(x, gy(x, z) + 0.12, z, fx, gy(fx, fz) + 0.15, fz, r, 6), wood, false)
        s.add('plain', rod(x, y0, z, x + sx * 0.05, y0 + 0.65, z + sz * 0.05, r, 6), wood, false)
        continue
      }
      if (roll < fall + snap) {
        // snapped (or burnt) to a stump, its top splintered or glowing
        const k = burnt ? 0.25 + hash(n * 7.3) * 0.35 : 0.3 + hash(n * 7.3) * 0.4
        const yt = y0 + h * k
        s.add('plain', rod(x, y0, z, x + (tx - x) * k, yt, z + (tz - z) * k, r, 6), wood, false)
        if (burnt && hash(n * 8.7) < 0.22) s.add('glow', new THREE.ConeGeometry(r * 0.9, 0.22, 6).translate(x + (tx - x) * k, yt + 0.08, z + (tz - z) * k), EMBER, false, 1.3)
        else s.add('plain', new THREE.ConeGeometry(r * 0.8, 0.28, 3).translate(x + (tx - x) * k, yt + 0.12, z + (tz - z) * k), burnt ? pick(CHAR, n + 1) : pick(RAW, n), false)
        // the broken-off top in front of it
        if (!burnt && hash(n * 9.1) < 0.6) {
          const lx = x + sx * (0.8 + hash(n * 9.3) * 1.5)
          const lz = z + sz * (0.8 + hash(n * 9.3) * 1.5)
          s.add('plain', rod(lx, gy(lx, lz) + 0.12, lz, lx + ux * h * (1 - k), gy(lx, lz) + 0.2, lz + uz * h * (1 - k), r, 5), wood, false)
        }
        continue
      }
      s.add('plain', rod(x, y0, z, tx, y0 + h, tz, r, 6), wood)
      s.add('plain', new THREE.ConeGeometry(r, 0.5, 6).translate(tx + sx * 0.02, y0 + h + 0.25, tz + sz * 0.02), burnt ? pick(CHAR, n) : pick(RAW, n), false)
    }
    // two rails behind (north) and a brace: whole, then broken through the middle, then burnt away
    const bxn = -sx * 0.24
    const bzn = -sz * 0.24
    const railCol = st === 3 ? pick(CHAR, n) : pick(RAW, n)
    if (st < 3) {
      for (const hy of [0.7, 1.85]) {
        const pa = { x: a.x + bxn, y: gy(a.x, a.z) + hy, z: a.z + bzn }
        const pb = { x: b.x + bxn, y: gy(b.x, b.z) + hy, z: b.z + bzn }
        if (st < 2) s.add('plain', rod(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z, 0.07, 5), pick(RAW, n + hy))
        else {
          // broken in two, the ends sagging to the ground
          const m1 = { x: (pa.x * 0.6 + pb.x * 0.4), z: (pa.z * 0.6 + pb.z * 0.4) }
          const m2 = { x: (pa.x * 0.4 + pb.x * 0.6), z: (pa.z * 0.4 + pb.z * 0.6) }
          s.add('plain', rod(pa.x, pa.y, pa.z, m1.x, gy(m1.x, m1.z) + 0.1, m1.z, 0.07, 5), railCol, false)
          s.add('plain', rod(pb.x, pb.y, pb.z, m2.x, gy(m2.x, m2.z) + 0.1, m2.z, 0.07, 5), railCol, false)
        }
      }
    }
    const mx = (a.x + b.x) / 2
    const mz = (a.z + b.z) / 2
    if (st < 2) s.add('plain', rod(mx - sx * 1.6, gy(mx - sx * 1.6, mz - sz * 1.6), mz - sz * 1.6, mx + bxn, gy(mx, mz) + 1.7, mz + bzn, 0.08, 5), pick(RAW, n * 0.7), false)
    // burnt ground: ash and char along the run
    if (st === 3) {
      for (let q = 0; q < Math.ceil(len / 3); q++) {
        const t = (q + hash(n + q)) / Math.ceil(len / 3)
        const px = a.x + (b.x - a.x) * t - sx * 0.6
        const pz = a.z + (b.z - a.z) * t - sz * 0.6
        const g = new THREE.CircleGeometry(1.1 + hash(n * 2 + q) * 0.9, 9).rotateX(-Math.PI / 2)
        g.scale(1.6, 1, 1).rotateY(Math.atan2(ux, uz) + Math.PI / 2)
        s.add('plain', g.translate(px, gy(px, pz) + 0.04, pz), pick(CHAR, q + n), false)
      }
    }
  }
}

// ---------- crossings ----------

function crossing(k: WorksKit, ft: F<'crossing'>, seed: number): void {
  const s = k.ch(cell(ft.x, ft.z))
  // the crossing's ground is filled (no cut): planks laid across it, kerbs, a post at each corner
  const along = ft.len + 1
  const n = Math.round(along / 0.45)
  s.world()
  for (let i = 0; i < n; i++) {
    const z = ft.z - along / 2 + (i + 0.5) * (along / n)
    const y = Math.max(gy(ft.x - ft.w / 2 + 0.6, z), gy(ft.x, z), gy(ft.x + ft.w / 2 - 0.6, z)) + 0.06
    s.add('plain', bx(ft.w - 0.6 + (hash(seed + i) - 0.5) * 0.4, 0.08, 0.4).translate(ft.x + (hash(seed * 2 + i) - 0.5) * 0.2, y, z), pick(WOOD, seed + i * 1.7), i % 2 === 0)
  }
  for (const side of [-1, 1]) {
    const x = ft.x + side * (ft.w / 2 - 0.2)
    const z0 = ft.z - along / 2
    const z1 = ft.z + along / 2
    s.add('plain', rod(x, gy(x, z0) + 0.15, z0, x, gy(x, z1) + 0.15, z1, 0.14, 5), pick(RAW, seed + side))
    for (const z of [z0 + 0.2, z1 - 0.2]) {
      s.add('plain', rod(x, gy(x, z) - 0.3, z, x, gy(x, z) + 1.3, z, 0.13, 6), pick(WOOD, seed + z))
      s.add('plain', new THREE.SphereGeometry(0.15, 6, 4).translate(x, gy(x, z) + 1.3, z), LOOK.iron, false)
    }
  }
}

// ---------- the watch forts ----------

function logWall(s: Sink, ax: number, az: number, bx_: number, bz: number, h: number, seed: number, skip?: (x: number, z: number) => boolean): void {
  const len = Math.hypot(bx_ - ax, bz - az)
  const count = Math.round(len / 0.48)
  for (let i = 0; i <= count; i++) {
    const t = i / count
    const x = ax + (bx_ - ax) * t
    const z = az + (bz - az) * t
    if (skip?.(x, z)) continue
    const n = seed + i * 1.37
    const top = gy(x, z) + h + (hash(n) - 0.5) * 0.5
    const r = 0.22 + hash(n * 1.3) * 0.05
    s.add('plain', rod(x, gy(x, z) - 0.4, z, x, top, z, r, 7), pick(WOOD, n))
    s.add('plain', new THREE.ConeGeometry(r, 0.55, 7).translate(x, top + 0.27, z), pick(RAW, n), false)
  }
}

function watchFort(k: WorksKit, ft: F<'fort'>, seed: number): void {
  const s = k.ch(cell(ft.x, ft.z))
  const h = ft.wallH
  const hs = ft.size / 2
  const x0 = ft.x - hs
  const x1 = ft.x + hs
  const z0 = ft.z - hs
  const z1 = ft.z + hs
  const base = gy(ft.x, ft.z)
  const gate = ft.gateW / 2
  s.world()
  logWall(s, x0, z1, x1, z1, h, seed)
  logWall(s, x0, z0, x0, z1, h, seed + 40)
  logWall(s, x1, z0, x1, z1, h, seed + 80)
  logWall(s, x0, z0, x1, z0, h, seed + 120, (x) => Math.abs(x - ft.x) < gate + 0.15)
  // the corner posts
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) s.add('plain', rod(x, base - 0.4, z, x, base + h + 0.9, z, 0.36, 8), pick(WOOD, seed + x))
  // the walkway inside the north, west and east walls (the archers stand on the north one)
  const wy = base + h - 1.2
  const deck = (ax: number, az: number, bx_: number, bz: number, ix: number, iz: number) => {
    const len = Math.hypot(bx_ - ax, bz - az)
    const steps = Math.ceil(len / 3)
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps
      const t1 = (i + 1) / steps
      const ca = { x: ax + (bx_ - ax) * t0, z: az + (bz - az) * t0 }
      const cb = { x: ax + (bx_ - ax) * t1, z: az + (bz - az) * t1 }
      const mx = (ca.x + cb.x) / 2 + ix * 0.95
      const mz = (ca.z + cb.z) / 2 + iz * 0.95
      s.at(frame(mx, 0, mz, ix, iz))
      s.add('plain', bx(len / steps + 0.02, 0.14, 1.4).translate(0, wy - 0.07, 0), pick(WOOD, seed + i + ax), false)
      s.world()
      const px = ca.x + ix * 1.55
      const pz = ca.z + iz * 1.55
      s.add('plain', rod(px, gy(px, pz) - 0.2, pz, px, wy - 0.1, pz, 0.12, 5), pick(RAW, seed + i))
      if (i % 2 === 0) s.add('plain', rod(px, gy(px, pz) + 0.3, pz, cb.x + ix * 0.3, wy - 0.25, cb.z + iz * 0.3, 0.07, 4), pick(RAW, seed + i * 3), false)
    }
  }
  deck(x0 + 0.4, z1, x1 - 0.4, z1, 0, -1)
  deck(x0, z0 + 2, x0, z1 - 1.6, 1, 0)
  deck(x1, z0 + 2, x1, z1 - 1.6, -1, 0)
  // a ladder up to the west walkway
  s.world()
  const lz = ft.z - 2
  for (const dz of [-0.3, 0.3]) s.add('plain', rod(x0 + 3.2, base, lz + dz, x0 + 1.7, wy + 0.9, lz + dz, 0.06, 4), pick(RAW, seed + dz))
  for (let i = 1; i < 8; i++) {
    const t = i / 8
    s.add('plain', rod(x0 + 3.2 - 1.5 * t, base + (wy + 0.9 - base) * t, lz - 0.3, x0 + 3.2 - 1.5 * t, base + (wy + 0.9 - base) * t, lz + 0.3, 0.04, 4), pick(RAW, seed + i), false)
  }
  // the gate: two posts, a log over them, both leaves swung open inward
  for (const side of [-1, 1]) {
    const x = ft.x + side * (gate + 0.15)
    s.add('plain', rod(x, base - 0.4, z0, x, base + h + 1.4, z0, 0.32, 8), pick(WOOD, seed + side * 2))
    const lw = gate - 0.1
    const dir = { x: side * Math.sin(0.2), z: Math.cos(0.2) }
    s.at(frame(x - side * 0.2, 0, z0 + 0.25, -dir.z, dir.x))
    // local +x runs along the leaf from its hinge
    for (let q = 0; q < 6; q++) s.add('plain', bx(lw / 6 - 0.03, h - 0.5, 0.12).translate((q + 0.5) * (lw / 6), base + (h - 0.5) / 2 + 0.15, 0), pick(WOOD, seed + q + side))
    for (const hy of [0.9, h - 1.2]) s.add('plain', bx(lw - 0.1, 0.24, 0.1).translate(lw / 2, base + hy, 0.11), pick(RAW, seed + hy), false)
    s.world()
  }
  s.add('plain', rod(ft.x - gate - 0.9, base + h + 0.9, z0, ft.x + gate + 0.9, base + h + 0.9, z0, 0.26, 7), pick(WOOD, seed * 1.3))
  // the corner tower: four posts, a fighting platform at the walk's height, a breastwork, a little roof
  const t = ft.tower
  const py = base + h + 3
  const P = 1.65
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    s.add('plain', rod(t.x + dx * P, base - 0.4, t.z + dz * P, t.x + dx * P * 0.9, py + 2.3, t.z + dz * P * 0.9, 0.2, 6), pick(WOOD, seed + dx * 3 + dz))
  }
  for (const [ax, az, bx2, bz2] of [[-1, -1, 1, -1], [1, -1, 1, 1], [-1, 1, 1, 1], [-1, -1, -1, 1]]) {
    s.add('plain', rod(t.x + ax * P, base + 0.5, t.z + az * P, t.x + bx2 * P, py - 0.4, t.z + bz2 * P, 0.07, 4), pick(RAW, seed + ax + bz2), false)
    s.add('plain', rod(t.x + bx2 * P, base + 0.5, t.z + bz2 * P, t.x + ax * P, py - 0.4, t.z + az * P, 0.07, 4), pick(RAW, seed + az + bx2), false)
  }
  s.add('plain', bx(2 * P + 0.6, 0.2, 2 * P + 0.6).translate(t.x, py - 0.1, t.z), pick(WOOD, seed + 5))
  for (const [ox, oz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    s.at(frame(t.x + ox * (P + 0.25), 0, t.z + oz * (P + 0.25), ox, oz))
    s.add('plain', bx(2 * P + 0.6, 1.1, 0.12).translate(0, py + 0.55, 0), pick(WOOD, seed + ox + oz * 2))
  }
  s.world()
  s.add('plain', slateRoof(2.7, 1.7, 4, 5).translate(t.x, py + 2.2, t.z), pick(RAW, seed + 7))
  // the Legion's banner off the tower's front and a brazier by the gate
  s.at(frame(t.x, 0, t.z - P - 0.35, 0, -1))
  banner(s, 0, py - 0.3, 0, 3.4, 1.7)
  nearOnly(s, (n) => {
    n.at(frame(ft.x + gate + 1.8, 0, z0 + 1.6, 0, -1))
    brazier(n, 0, base, 0, 0.75)
  })
  // stores inside: barrels and crates against the east wall
  s.world()
  for (let i = 0; i < 4; i++) {
    const x = x1 - 2.4 - (i % 2) * 0.9
    const z = ft.z - 3 + i * 1.1
    if (i < 2) s.add('plain', cyl(0.42, 0.38, 1.0, 10).translate(x, base + 0.5, z), pick(WOOD, seed + i * 5))
    else s.add('plain', bx(0.9, 0.8, 0.9).rotateY(hash(seed + i)).translate(x, base + 0.4, z), pick(RAW, seed + i * 5))
  }
}

// ---------- the redoubt ----------

function redoubt(k: WorksKit, ft: F<'redoubt'>, seed: number): void {
  const s = k.ch(cell(ft.x, ft.z))
  const o = ft.outline
  const base = gy(ft.x, ft.z)
  const walk = base + ft.wallH - 1.2
  const top = base + ft.wallH
  const th = 2.2
  const g = ft.gateW / 2 + 0.8
  const tint = (n: number) => pick(LOOK.stone, n)
  const gateEnds: { x: number; z: number; ux: number; uz: number }[] = []
  for (let i = 0; i < o.length; i++) {
    const a = o[i]
    const b = o[(i + 1) % o.length]
    const len0 = Math.hypot(b.x - a.x, b.z - a.z)
    const ux = (b.x - a.x) / len0
    const uz = (b.z - a.z) / len0
    const ta = i === 0 ? g : 0
    const tb = (i + 1) % o.length === 0 ? g : 0
    const ax = a.x + ux * ta
    const az = a.z + uz * ta
    const len = len0 - ta - tb
    const mx = ax + (ux * len) / 2
    const mz = az + (uz * len) / 2
    // outward: away from the middle
    let ox = -uz
    let oz = ux
    if (ox * (mx - ft.x) + oz * (mz - ft.z) < 0) {
      ox = -ox
      oz = -oz
    }
    // the joint ends overlap a little so the corners close; `along(d)`: d m from the middle towards b, in the frame
    const L = len + (ta ? 0 : 1.1) + (tb ? 0 : 1.1)
    const sgn = oz * ux - ox * uz
    const along = (d: number) => sgn * d
    const mid = ((tb ? 0 : 1.1) - (ta ? 0 : 1.1)) / 2
    const shift = along(mid)
    if (i === 0) gateEnds.push({ x: ax, z: az, ux, uz })
    if ((i + 1) % o.length === 0) gateEnds.push({ x: ax + ux * len, z: az + uz * len, ux: -ux, uz: -uz })
    s.at(frame(mx, 0, mz, ox, oz))
    const n = seed + i * 11
    s.add('stone', bx(L, walk - base + 1.2, th).translate(shift, (walk + base - 1.2) / 2, 0), tint(n))
    s.add('stone', bx(L + 0.6, 1.8, th + 1.2).translate(shift, base - 0.3, 0.2), tint(n + 1))
    s.add('plain', bx(L, 0.22, 0.14).translate(shift, walk - 0.6, th / 2 + 0.05), LOOK.boneDim)
    // the parapet on the outer edge, cut by embrasures every 3.2 m
    const pd = 0.9
    s.add('stone', bx(L, 0.45, pd).translate(shift, walk + 0.22, th / 2 - pd / 2), tint(n + 2))
    const cuts = Math.max(1, Math.floor(L / 3.2))
    const step = L / cuts
    for (let q = 0; q < cuts; q++) {
      const cx = shift - L / 2 + (q + 0.5) * step
      s.add('stone', bx(step - 1.0, top - walk - 0.45, pd).translate(cx, (top + walk + 0.45) / 2, th / 2 - pd / 2), tint(n + q + 3))
      s.add('plain', bx(step - 0.95, 0.14, pd + 0.1).translate(cx, top + 0.07, th / 2 - pd / 2), LOOK.bone, false)
    }
    // the fire step: a timber platform along the inner face at the walk's height, on posts
    s.add('plain', bx(L - 0.3, 0.16, 1.8).translate(shift, walk - 0.08, -th / 2 - 0.9), pick(WOOD, n), false)
    for (let q = 0; q <= Math.floor(L / 3); q++) {
      const px = shift - L / 2 + 0.4 + q * ((L - 0.8) / Math.max(1, Math.floor(L / 3)))
      s.add('plain', bx(0.2, walk - base, 0.2).translate(px, (walk + base) / 2 - 0.1, -th / 2 - 1.65), pick(RAW, n + q), false)
    }
    // stairs up beside the gate
    if (i === 0 || i === o.length - 1) {
      const steps = 8
      const run = 0.62
      const dir = i === 0 ? 1 : -1
      const d0 = i === 0 ? mid - L / 2 + 1.2 : mid + L / 2 - 1.2
      for (let q = 0; q < steps; q++) {
        const hq = ((q + 1) / steps) * (walk - base)
        s.add('stone', bx(run + 0.02, hq, 1.6).translate(along(d0 + dir * (q + 0.5) * run), base + hq / 2, -th / 2 - 0.8), tint(n + q + 20))
      }
    }
    // a round bartizan at each outer point (the salients) closes the corner and watches both faces
    if (i % 2 === 0) {
      s.world()
      const bxp = b.x + (b.x - ft.x) * 0.03
      const bzp = b.z + (b.z - ft.z) * 0.03
      s.add('stone', cyl(1.5, 1.7, top - base + 1.2, 12).translate(bxp, (top + base - 1.2) / 2 + 0.6, bzp), tint(n + 9))
      s.add('plain', cyl(1.62, 1.62, 0.2, 12).translate(bxp, top + 0.7, bzp), LOOK.boneDim)
      s.add('plain', slateRoof(1.9, 2.0, 12, 5).translate(bxp, top + 0.8, bzp), pick(LOOK.slate, n))
    }
  }
  // the inner dips (not the gate): a pillar closes the corner
  s.world()
  for (let i = 2; i < o.length; i += 2) s.add('stone', cyl(1.2, 1.3, top - base + 1.2, 10).translate(o[i].x, (top + base - 1.2) / 2 + 0.2, o[i].z), tint(seed + i))
  // the gate: two piers with bone caps, braziers before them
  for (const e of gateEnds) {
    // a pier closing each wall's end at the gap, a brazier before it (the gate looks south)
    s.at(frame(e.x + e.ux * 0.6, 0, e.z + e.uz * 0.6, e.uz, -e.ux))
    s.add('stone', bx(2.0, top - base + 2.2, 2.8).translate(0, (top + base) / 2 + 0.1, 0), tint(seed + e.x))
    s.add('plain', bx(2.3, 0.3, 3.1).translate(0, top + 1.3, 0), LOOK.bone)
    s.world()
    const bx_ = e.x + e.ux * 0.6
    const bz = e.z - 3
    nearOnly(s, (n) => {
      n.at(frame(bx_, 0, bz, 0, -1))
      brazier(n, 0, gy(bx_, bz), 0, 0.8)
    })
  }
  s.world()
  // inside: the Legion's banner on a mast, a stack of shot, barrels
  const mx = ft.x
  const mz = ft.z + 4
  s.add('plain', rod(mx, base - 0.3, mz, mx, base + 11, mz, 0.16, 8), LOOK.iron)
  s.add('plain', rod(mx - 1.6, base + 10.6, mz, mx + 1.6, base + 10.6, mz, 0.07, 5), LOOK.iron, false)
  s.at(frame(mx, 0, mz + 0.12, 0, -1))
  banner(s, 0, base + 10.6, 0, 5, 2.8)
  s.world()
  for (let i = 0; i < 10; i++) {
    const layer = i < 6 ? 0 : i < 9 ? 1 : 2
    const idx = i < 6 ? i : i < 9 ? i - 6 : 0
    const x = ft.x + 6 + (idx % 3) * 0.7 + layer * 0.35
    const z = ft.z - 3 + Math.floor(idx / 3) * 0.7 + layer * 0.35
    s.add('plain', new THREE.IcosahedronGeometry(0.36, 1).translate(x, base + 0.36 + layer * 0.56, z), pick(STONE_BALL, seed + i))
  }
  for (let i = 0; i < 3; i++) s.add('plain', cyl(0.42, 0.38, 1.0, 10).translate(ft.x - 7 + i * 0.95, base + 0.5, ft.z - 2), pick(WOOD, seed + i * 3))
}

// ---------- the batteries ----------

interface Arm {
  g: THREE.Group
  t0: number
}

function battery(k: WorksKit, ft: F<'battery'>, seed: number, arms: Map<string, Arm>): void {
  const chunk = cell(ft.x, ft.z)
  const s = k.ch(chunk)
  const base = gy(ft.x, ft.z)
  s.world()
  // the sandbag ring, open to the north (the crew's way in), four courses, two bags deep but the top one
  for (let c = 0; c < 4; c++) {
    const rows = c < 3 ? [ft.r - 0.27, ft.r + 0.27] : [ft.r]
    for (const r of rows) {
      const step = 0.8 / r
      const off = c % 2 ? step / 2 : 0
      for (let ang = off; ang < Math.PI * 2; ang += step) {
        if (Math.cos(ang) > 0.72) continue
        const x = ft.x + Math.sin(ang) * r
        const z = ft.z + Math.cos(ang) * r
        const n = seed + c * 31 + ang * 17 + r
        s.add('plain', bag().rotateY(ang + Math.PI / 2 + (hash(n) - 0.5) * 0.2).translate(x, base + 0.15 + c * 0.31, z), pick(SACK, n), c > 0)
      }
    }
  }
  // the catapult: a sled of beams, two A-frames, the axle; it throws south
  const ay = base + 2.5
  const W = 0.85
  for (const side of [-1, 1]) {
    const x = ft.x + side * W
    s.add('plain', bx(0.3, 0.32, 4.4).translate(x, base + 0.2, ft.z), pick(WOOD, seed + side))
    s.add('plain', rod(x, base + 0.3, ft.z - 1.8, x, ay + 0.1, ft.z, 0.12, 5), pick(WOOD, seed + side * 2))
    s.add('plain', rod(x, base + 0.3, ft.z + 1.8, x, ay + 0.1, ft.z, 0.12, 5), pick(WOOD, seed + side * 3))
    s.add('plain', rod(x, base + 1.2, ft.z - 1.1, x, base + 1.2, ft.z + 1.1, 0.07, 4), pick(RAW, seed), false)
    for (const z of [-1.4, 1.4]) s.add('plain', cyl(0.55, 0.55, 0.16, 10).rotateZ(Math.PI / 2).translate(x + side * 0.24, base + 0.55, ft.z + z), pick(WOOD, seed + z), true)
  }
  for (const z of [-1.9, 0.6, 1.9]) s.add('plain', bx(2 * W + 0.3, 0.24, 0.26).translate(ft.x, base + 0.3, ft.z + z), pick(WOOD, seed + z * 2))
  s.add('plain', cyl(0.13, 0.13, 2 * W + 0.5, 8).rotateZ(Math.PI / 2).translate(ft.x, ay, ft.z), LOOK.iron)
  // the winch at the back
  s.add('plain', cyl(0.2, 0.2, 2 * W - 0.2, 8).rotateZ(Math.PI / 2).translate(ft.x, base + 0.75, ft.z + 1.7), pick(RAW, seed + 4), false)
  // shot piled behind, and a fire for burning loads
  for (let i = 0; i < 6; i++) {
    const layer = i < 4 ? 0 : 1
    const x = ft.x + 2.2 + (i % 2) * 0.75 + layer * 0.37
    const z = ft.z + 2.3 + Math.floor((i % 4) / 2) * 0.75 + layer * 0.37
    s.add('plain', new THREE.IcosahedronGeometry(0.38, 1).translate(x, base + 0.38 + layer * 0.6, z), pick(STONE_BALL, seed + i))
  }
  nearOnly(s, (n) => {
    n.at(frame(ft.x - 2.8, 0, ft.z + 2.6, 0, 1))
    brazier(n, 0, base, 0, 0.7)
  })
  // the arm (it moves, so it is its own mesh): pivot on the axle, the long end north with the sling's cup
  const arm = new Sink(null)
  arm.world()
  arm.add('plain', bx(0.26, 0.3, 5.8).translate(0, 0, 1.35), pick(WOOD, seed + 9))
  arm.add('plain', bx(0.34, 0.36, 0.5).translate(0, 0, 0), LOOK.iron)
  arm.add('plain', bx(1.1, 0.95, 1.0).translate(0, -0.75, -1.25), pick(WOOD, seed + 10))
  for (const y of [-0.45, -1.05]) arm.add('plain', bx(1.14, 0.1, 1.04).translate(0, y, -1.25), LOOK.iron)
  arm.add('plain', cyl(0.42, 0.3, 0.3, 10).translate(0, 0.25, 4.1), pick(RAW, seed + 11))
  arm.add('plain', new THREE.IcosahedronGeometry(0.34, 1).translate(0, 0.5, 4.1), pick(STONE_BALL, seed + 12))
  const mesh = new THREE.Mesh(mergeAll(arm.plain), k.mats.plain)
  mesh.geometry.computeBoundingSphere()
  mesh.castShadow = true
  mesh.receiveShadow = true
  const g = new THREE.Group()
  g.name = `${ft.id}-arm`
  g.position.set(ft.x, ay, ft.z)
  g.rotation.x = ARM.rest
  g.add(mesh)
  const st: Arm = { g, t0: -1 }
  arms.set(ft.id, st)
  mesh.onBeforeRender = () => {
    if (st.t0 < 0) return
    const t = performance.now() / 1000 - st.t0
    g.rotation.x = armAngle(t)
    if (t > ARM.back) st.t0 = -1
  }
  k.near(chunk, g)
}

const ARM = { rest: 0.62, throw: -1.95, swing: 0.42, hold: 1.1, back: 4.2 }

/** The arm's angle `t` s after it lets go: a fast swing up and over to the south, a pause, winched back. */
function armAngle(t: number): number {
  if (t < ARM.swing) {
    const k = t / ARM.swing
    return ARM.rest + (ARM.throw - ARM.rest) * (1 - Math.pow(1 - k, 3))
  }
  if (t < ARM.hold) return ARM.throw + Math.sin((t - ARM.swing) * 18) * 0.04 * Math.exp(-(t - ARM.swing) * 5)
  if (t < ARM.back) return ARM.throw + (ARM.rest - ARM.throw) * ((t - ARM.hold) / (ARM.back - ARM.hold))
  return ARM.rest
}

// ---------- your camp ----------

/** Cells in the banner texture: four nobori (one per squad), the war band's curtain. */
const ATLAS = { w: 1024, h: 512, nobori: { w: 128, h: 512 }, curtain: { x: 512, y: 0, w: 512, h: 256 } }

const css = (n: number) => `#${n.toString(16).padStart(6, '0')}`

function crestImage(crest: number, colour: number, bg: number, size: number): Promise<HTMLImageElement | null> {
  const svg = crestSvg(crest, css(colour))
    .replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" `)
    .split('var(--ebv-bg)')
    .join(css(bg))
  return new Promise((done) => {
    const img = new Image()
    img.onload = () => done(img)
    img.onerror = () => done(null)
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  })
}

/** Light or dark, whichever stands out on `bg`. */
function against(bg: number, a: number): number {
  const lum = (n: number) => ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114
  if (Math.abs(lum(a) - lum(bg)) > 70) return a
  return lum(bg) > 128 ? 0x1c1a1e : 0xe9e1cf
}

function bandKey(w: Warband): string {
  return JSON.stringify([w.banner, w.squads.map((q) => [q.dyes, q.crest])])
}

/** Paint the war band's banners: each squad's nobori in its dyes and crest, the band's curtain with its banner. */
function paintBanners(ctx: CanvasRenderingContext2D, tex: THREE.Texture, w: Warband, isCurrent: () => boolean): void {
  const dye = (i: number) => DYES[i]?.hex ?? 0xe9e1cf
  const jobs: Promise<void>[] = []
  const N = ATLAS.nobori
  for (let i = 0; i < 4; i++) {
    const q = w.squads[i % w.squads.length]
    const bg = dye(q.dyes[0])
    const fg = against(bg, dye(q.dyes[1]))
    const x = i * N.w
    ctx.fillStyle = css(bg)
    ctx.fillRect(x, 0, N.w, N.h)
    ctx.fillStyle = css(fg)
    ctx.fillRect(x, 0, N.w, 56)
    ctx.fillRect(x, N.h - 26, N.w, 26)
    // the loops down the pole's side
    for (let y = 80; y < N.h - 40; y += 64) ctx.fillRect(x, y, 10, 22)
    ctx.fillStyle = css(against(bg, 0xe9e1cf))
    ctx.beginPath()
    ctx.arc(x + N.w / 2, 170, 54, 0, Math.PI * 2)
    ctx.fill()
    const disc = against(bg, 0xe9e1cf)
    jobs.push(
      crestImage(q.crest, against(disc, bg), disc, 88).then((img) => {
        if (img && isCurrent()) ctx.drawImage(img, x + N.w / 2 - 44, 126, 88, 88)
      }),
    )
  }
  // the curtain: undyed cloth, two bands in the first squad's dye, the band's crest large
  const C = ATLAS.curtain
  const main = dye(w.squads[0].dyes[0])
  ctx.fillStyle = '#e9e1cf'
  ctx.fillRect(C.x, C.y, C.w, C.h)
  ctx.fillStyle = css(main)
  ctx.fillRect(C.x, C.y + 36, C.w, 30)
  ctx.fillRect(C.x, C.y + C.h - 66, C.w, 30)
  ctx.fillStyle = 'rgba(0,0,0,0.08)'
  for (let x = C.x + 127; x < C.x + C.w; x += 128) ctx.fillRect(x, C.y, 3, C.h)
  jobs.push(
    crestImage(w.banner, against(0xe9e1cf, main), 0xe9e1cf, 120).then((img) => {
      if (img && isCurrent()) ctx.drawImage(img, C.x + C.w / 2 - 60, C.y + C.h / 2 - 60, 120, 120)
    }),
  )
  tex.needsUpdate = true
  void Promise.all(jobs).then(() => {
    if (isCurrent()) tex.needsUpdate = true
  })
}

/** A cloth quad (world corners a → b along the top, hanging `h`) mapped to an atlas rectangle. */
function cloth(pos: number[], uv: number[], ax: number, ay: number, az: number, bx_: number, by: number, bz: number, h: number, r: { x: number; y: number; w: number; h: number }, sag = 0): void {
  const u0 = r.x / ATLAS.w
  const u1 = (r.x + r.w) / ATLAS.w
  const v1 = 1 - r.y / ATLAS.h
  const v0 = 1 - (r.y + r.h) / ATLAS.h
  const cols = 4
  for (let i = 0; i < cols; i++) {
    const t0 = i / cols
    const t1 = (i + 1) / cols
    const sg0 = Math.sin(t0 * Math.PI) * sag
    const sg1 = Math.sin(t1 * Math.PI) * sag
    const p = (t: number, dy: number, sg: number) => [ax + (bx_ - ax) * t, ay + (by - ay) * t - dy - sg, az + (bz - az) * t]
    const A = p(t0, 0, sg0)
    const B = p(t1, 0, sg1)
    const Cc = p(t1, h, sg1 * 0.4)
    const D = p(t0, h, sg0 * 0.4)
    const ua = u0 + (u1 - u0) * t0
    const ub = u0 + (u1 - u0) * t1
    pos.push(...A, ...D, ...B, ...B, ...D, ...Cc)
    uv.push(ua, v1, ua, v0, ub, v1, ub, v1, ua, v0, ub, v0)
  }
}

function camp(k: WorksKit, ft: F<'camp'>, seed: number): void {
  const s = k.ch('camp')
  const base = gy(ft.x, ft.z)
  const pos: number[] = []
  const uv: number[] = []
  // the war table under curtain screens (jinmaku), open to the north where the band steps out
  const tx = ft.x
  const tz = ft.z - 3
  s.world()
  solidRect(tx, tz, 1.7, 1.15, 0)
  s.add('plain', bx(3.2, 0.12, 2.1).translate(tx, base + 0.82, tz), pick(WOOD, seed))
  for (const [dx, dz] of [[-1.4, -0.85], [1.4, -0.85], [-1.4, 0.85], [1.4, 0.85]]) s.add('plain', bx(0.12, 0.8, 0.12).translate(tx + dx, base + 0.4, tz + dz), pick(WOOD, seed + 1), false)
  s.add('plain', bx(2.6, 0.02, 1.6).translate(tx, base + 0.89, tz), 0xcbb994, false)
  // the plan of the siege on it: the lines as dark strokes, a red marker for each squad
  for (const [z, w] of [[-0.55, 2.3], [-0.15, 2.3], [0.25, 2.0], [0.55, 1.4]]) s.add('plain', bx(w, 0.01, 0.05).translate(tx, base + 0.905, tz + z), 0x3b2f27, false)
  for (let i = 0; i < 4; i++) s.add('plain', cyl(0.05, 0.07, 0.14, 6).translate(tx - 0.6 + i * 0.4, base + 0.97, tz - 0.75), 0x9a2a1d, false)
  for (const [dx, dz] of [[-2.1, 0], [2.1, 0], [-0.8, -1.5], [0.8, -1.5], [0, 1.5]]) s.add('plain', cyl(0.26, 0.22, 0.48, 8).translate(tx + dx, base + 0.24, tz + dz), pick(WOOD, seed + dx + dz), false)
  // screens: a square 9 x 8 m round the table, posts at every 3 m, the north side open in the middle
  const half = { x: 4.5, z: 4 }
  const posts: [number, number][] = []
  const runs: [number, number, number, number][] = [
    [-half.x, -half.z, half.x, -half.z],
    [-half.x, -half.z, -half.x, half.z],
    [half.x, -half.z, half.x, half.z],
    [-half.x, half.z, -1.6, half.z],
    [1.6, half.z, half.x, half.z],
  ]
  for (const [ax, az, bx2, bz2] of runs) {
    solidLine(tx + ax, tz + az, tx + bx2, tz + bz2, 0.3)
    const len = Math.hypot(bx2 - ax, bz2 - az)
    const n = Math.max(1, Math.round(len / 3))
    for (let i = 0; i < n; i++) {
      const t0 = i / n
      const t1 = (i + 1) / n
      const x0 = tx + ax + (bx2 - ax) * t0
      const z0 = tz + az + (bz2 - az) * t0
      const x1 = tx + ax + (bx2 - ax) * t1
      const z1 = tz + az + (bz2 - az) * t1
      const y0 = gy(x0, z0) + 2.15
      const y1 = gy(x1, z1) + 2.15
      const w = Math.hypot(x1 - x0, z1 - z0)
      // each 3 m panel carries the band's crest once (a narrower panel shows the middle of the cell)
      const cw = Math.min(1, w / 3) * ATLAS.curtain.w
      cloth(pos, uv, x0, y0, z0, x1, y1, z1, 1.6, { ...ATLAS.curtain, x: ATLAS.curtain.x + (ATLAS.curtain.w - cw) / 2, w: cw }, 0.12)
      posts.push([x0, z0], [x1, z1])
    }
  }
  for (const [x, z] of posts) s.add('plain', rod(x, gy(x, z) - 0.2, z, x, gy(x, z) + 2.45, z, 0.055, 5), pick(WOOD, seed + x), false)
  // the nobori: one per squad either side of the way out, on poles with a cross arm
  const N = ATLAS.nobori
  for (let i = 0; i < 4; i++) {
    const side = i % 2 ? 1 : -1
    const x = ft.x + side * (4.2 + Math.floor(i / 2) * 3)
    const z = ft.z + 9 + Math.floor(i / 2) * 1.5
    const y = gy(x, z)
    const H = 6.4
    s.add('plain', rod(x, y - 0.3, z, x, y + H, z, 0.07, 6), 0x2b231d)
    s.add('plain', rod(x, y + H - 0.25, z, x + 0.95 * -side, y + H - 0.25, z, 0.04, 4), 0x2b231d, false)
    s.add('plain', bx(0.5, 0.5, 0.5).translate(x, y - 0.05, z), pick(STONE_BALL, seed + i), false)
    // the cloth hangs from the arm and down the pole, facing south (towards the citadel it faces north too: two sides)
    cloth(pos, uv, x, y + H - 0.27, z + 0.04, x + 0.95 * -side, y + H - 0.27, z + 0.04, 4.0, { x: i * N.w, y: 0, w: N.w, h: N.h })
  }
  // tents round the outside, doors to the middle, none on the way out (north)
  const tents = 9
  for (let i = 0; i < tents; i++) {
    const a = Math.PI * 0.18 + (i / (tents - 1)) * Math.PI * 1.64 + (hash(seed + i) - 0.5) * 0.12
    const r = 15 + hash(seed * 2 + i) * 6
    const x = ft.x + Math.sin(a) * r
    const z = ft.z + Math.cos(a) * r
    const y = gy(x, z)
    const big = hash(seed * 3 + i) < 0.35
    const L = big ? 5 : 3.6
    const Wd = big ? 3.8 : 2.8
    const Ht = big ? 2.6 : 2.1
    s.at(frame(x, 0, z, -Math.sin(a), -Math.cos(a)))
    solidRect(x, z, Wd / 2, L / 2, a + Math.PI)
    // a ridge tent: ridge from the door to the back (local z), the canvas to the ground
    const sh = new THREE.Shape()
    sh.moveTo(-Wd / 2, 0)
    sh.lineTo(Wd / 2, 0)
    sh.lineTo(0, Ht)
    sh.closePath()
    const tent = new THREE.ExtrudeGeometry(sh, { depth: L, bevelEnabled: false }).translate(0, y - 0.05, -L / 2)
    s.add('plain', tent, pick(CANVAS, seed + i))
    // the door: a dark triangle, a flap pinned back
    const door = new THREE.Shape()
    door.moveTo(-0.55, 0)
    door.lineTo(0.55, 0)
    door.lineTo(0, Ht * 0.75)
    door.closePath()
    s.add('plain', new THREE.ShapeGeometry(door).translate(0, y, L / 2 + 0.02), 0x2a241e, false)
    s.add('plain', rod(0, y + Ht - 0.05, -L / 2 - 0.3, 0, y + Ht - 0.05, L / 2 + 0.3, 0.06, 4), pick(WOOD, seed + i), false)
    for (const zz of [-L / 2 - 0.25, L / 2 + 0.25]) s.add('plain', rod(0, y - 0.2, zz, 0, y + Ht + 0.15, zz, 0.06, 4), pick(WOOD, seed + i * 2), false)
    // guy ropes from the ridge's ends
    for (const zz of [-L / 2 - 0.25, L / 2 + 0.25]) s.add('plain', rod(0, y + Ht, zz, 0, y, zz + Math.sign(zz) * 1.4, 0.015, 3), ROPE, false)
  }
  // fires, racks of spears, stores, a cart
  s.world()
  campFire(s, ft.x - 9, ft.z + 3, seed + 1)
  campFire(s, ft.x + 8.5, ft.z - 7, seed + 2)
  campFire(s, ft.x + 2, ft.z - 13, seed + 3)
  for (const [rx, rz, ry] of [[-7.5, -10, 0.3], [9.5, 5.5, -0.5]]) {
    const x = ft.x + rx
    const z = ft.z + rz
    const y = gy(x, z)
    solidRect(x, z, 1.45, 0.4, ry)
    s.at(frame(x, 0, z, Math.sin(ry), Math.cos(ry)))
    for (const lx of [-1.3, 1.3]) s.add('plain', bx(0.12, 1.4, 0.12).translate(lx, y + 0.7, 0), pick(WOOD, seed + lx), false)
    s.add('plain', bx(2.8, 0.1, 0.1).translate(0, y + 1.25, 0), pick(WOOD, seed + 4), false)
    for (let q = 0; q < 7; q++) {
      const lx = -1.15 + q * 0.38
      s.add('plain', rod(lx, y, -0.35, lx, y + 3.3, 0.08, 0.025, 4), 0x2b231d, false)
      s.add('plain', new THREE.ConeGeometry(0.04, 0.3, 4).translate(lx, y + 3.45, 0.12), 0xb9bcc4, false)
    }
    s.world()
  }
  solidRect(ft.x - 11, ft.z - 11, 1.6, 1.6, 0)
  for (let i = 0; i < 7; i++) {
    const x = ft.x - 12 + (i % 3) * 0.95 + hash(seed + i) * 0.2
    const z = ft.z - 12 + Math.floor(i / 3) * 1.0
    const y = gy(x, z)
    if (i % 2) s.add('plain', cyl(0.42, 0.38, 1.0, 10).translate(x, y + 0.5, z), pick(WOOD, seed + i * 4))
    else s.add('plain', bx(0.9, 0.75, 0.9).rotateY(hash(seed + i * 9)).translate(x, y + 0.37, z), pick(RAW, seed + i * 4))
  }
  cart(s, ft.x + 13, ft.z + 7, 1.1, false, seed + 7)

  // the banner mesh: the screens and nobori, painted from the war band (and again when it changes)
  const canvas = document.createElement('canvas')
  canvas.width = ATLAS.w
  canvas.height = ATLAS.h
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  let key = ''
  const repaint = () => {
    let w: Warband
    try {
      w = getWarband()
    } catch {
      return
    }
    const nk = bandKey(w)
    if (nk === key) return
    key = nk
    paintBanners(ctx, tex, w, () => key === nk)
  }
  repaint()
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.9 }))
  mesh.name = 'camp-banners'
  mesh.castShadow = true
  mesh.receiveShadow = true
  let checked = 0
  mesh.onBeforeRender = () => {
    const t = performance.now()
    if (t - checked < 2000) return
    checked = t
    repaint()
  }
  const holder = new THREE.Group()
  holder.add(mesh)
  k.near('camp', holder)
}

// ---------- the litter of the siege ----------

/** A two-wheeled cart at world (x, z), turned `yaw`; broken: one wheel off, the bed tipped, the load spilled. */
export function cart(s: Sink, x: number, z: number, yaw: number, broken: boolean, seed: number): void {
  const y = gy(x, z)
  solidRect(x, z, 1, 1.7, yaw)
  s.at(frame(x, 0, z, Math.sin(yaw), Math.cos(yaw)))
  const tip = broken ? 0.28 : 0
  const bed = bx(1.8, 0.14, 3.0).rotateZ(tip).translate(0, y + 0.8 - tip * 0.9, 0)
  s.add('plain', bed, pick(WOOD, seed))
  for (const side of [-1, 1]) s.add('plain', bx(0.08, 0.45, 3.0).rotateZ(tip).translate(side * 0.88, y + 1.08 - tip * 0.9 + side * tip * 0.88, 0), pick(WOOD, seed + side))
  s.add('plain', rod(-0.35, y + 0.75, 1.5, -0.35, y + 0.25 + (broken ? 0 : 0.35), 3.6, 0.07, 4), pick(RAW, seed + 2), false)
  s.add('plain', rod(0.35, y + 0.75, 1.5, 0.35, y + 0.25 + (broken ? 0 : 0.35), 3.6, 0.07, 4), pick(RAW, seed + 3), false)
  const wheel = (wx: number, wy: number, wz: number, lie: boolean) => {
    const g = new THREE.TorusGeometry(0.6, 0.08, 5, 14)
    const hub = cyl(0.12, 0.12, 0.22, 8).rotateX(Math.PI / 2)
    const spokes: THREE.BufferGeometry[] = []
    for (let i = 0; i < 4; i++) spokes.push(bx(1.15, 0.06, 0.06).rotateZ((i * Math.PI) / 4))
    for (const p of [g, hub, ...spokes]) {
      if (lie) p.rotateX(Math.PI / 2)
      else p.rotateY(Math.PI / 2)
      s.add('plain', p.translate(wx, wy, wz), pick(WOOD, seed + wx), false)
    }
  }
  wheel(1.0, y + 0.6, 0, false)
  if (broken) {
    wheel(-2.2, y + 0.1, 1.3, true)
    for (let i = 0; i < 4; i++) s.add('plain', bag().rotateY(i).translate(-1.4 - hash(seed + i) * 1.2, y + 0.12, -0.8 + i * 0.5), pick(SACK, seed + i))
  } else {
    wheel(-1.0, y + 0.6, 0, false)
    for (let i = 0; i < 3; i++) s.add('plain', bag().translate(-0.4 + i * 0.4, y + 0.98, -0.6 + (i % 2) * 0.6), pick(SACK, seed + i))
  }
  s.world()
}

function litter(k: WorksKit, fs: readonly FortFeature[], free: (x: number, z: number, pad: number) => boolean, seed: number): void {
  const camp = fs.find((f) => f.k === 'camp') as F<'camp'> | undefined
  const red = fs.find((f) => f.k === 'redoubt') as F<'redoubt'> | undefined
  if (!camp || !red) return
  // between the first trench and the redoubt (on the Long Road map the camp is far to the south)
  let first = Infinity
  for (const f of fs) if (f.k === 'trench') for (const p of f.pts) first = Math.min(first, p.z)
  const z0 = Math.max(camp.z + camp.r + 6, first - 45)
  const z1 = red.z + 10
  const crosses = fs.filter((f) => f.k === 'crossing') as F<'crossing'>[]
  // keep the ways through the crossings clear of big things
  const inLane = (x: number) => crosses.some((c) => Math.abs(x - c.x) < c.w / 2 + 6)
  let n = seed
  const spot = (pad: number, lane: boolean): Pt | null => {
    for (let tries = 0; tries < 30; tries++) {
      n += 1.7
      const x = (hash(n) - 0.5) * 2 * 215
      const z = z0 + hash(n * 1.3) * (z1 - z0)
      if (!free(x, z, pad)) continue
      if (lane && inLane(x)) continue
      return { x, z }
    }
    return null
  }
  // broken carts out on the flanks
  for (let i = 0; i < 7; i++) {
    const p = spot(6, true)
    if (p) cart(k.ch(cell(p.x, p.z)), p.x, p.z, hash(n * 5) * Math.PI * 2, true, n)
  }
  // spent stones from the catapults, in the grass between the lines (some half buried)
  for (let i = 0; i < 70; i++) {
    const p = spot(0.5, false)
    if (!p) continue
    const s = k.ch(cell(p.x, p.z))
    s.world()
    const r = 0.3 + hash(n * 2) * 0.25
    s.add('plain', new THREE.IcosahedronGeometry(r, 1).translate(p.x, gy(p.x, p.z) + r * 0.35, p.z), pick(STONE_BALL, n), i % 3 === 0)
  }
  // burnt stakes and scorched timber left from earlier assaults
  for (let i = 0; i < 26; i++) {
    const p = spot(2, true)
    if (!p) continue
    const s = k.ch(cell(p.x, p.z))
    s.world()
    const y = gy(p.x, p.z)
    const count = 2 + Math.floor(hash(n * 3) * 4)
    for (let q = 0; q < count; q++) {
      const a = hash(n * 7 + q) * Math.PI * 2
      const dx = Math.sin(a) * (0.6 + q * 0.4)
      const dz = Math.cos(a) * (0.6 + q * 0.4)
      if (q % 2) {
        const len = 1 + hash(n + q) * 1.5
        s.add('plain', rod(p.x + dx, y + 0.12, p.z + dz, p.x + dx + Math.cos(a) * len, y + 0.12, p.z + dz - Math.sin(a) * len, 0.13, 5), pick(CHAR, n + q), false)
      } else {
        const h = 0.5 + hash(n * 11 + q) * 1.2
        s.add('plain', rod(p.x + dx, y - 0.2, p.z + dz, p.x + dx + (hash(n + q * 3) - 0.5) * 0.6, y + h, p.z + dz + (hash(n + q * 5) - 0.5) * 0.6, 0.15, 5), pick(CHAR, n + q), false)
      }
    }
  }
}

// ---------- the whole of the outworks ----------

/**
 * Draw the outworks into the castle's chunks (called from `buildFortress` on a fortress map). `blocked` says where
 * litter may not lie (on a feature, a trench or a crossing: `plantBlocker`).
 */
export function buildOutworks(fs: readonly FortFeature[], k: WorksKit, blocked?: (x: number, z: number, pad: number) => boolean): WorksLooks {
  const arms = new Map<string, Arm>()
  const crossings = fs.filter((f) => f.k === 'crossing') as F<'crossing'>[]
  // only the citadel's own pieces (by kind and id): the long road's outposts are drawn elsewhere
  let seed = 7
  for (const ft of fs) {
    seed += 2.17
    switch (ft.k) {
      case 'trench':
        trench(k, ft, crossings, seed)
        break
      case 'palisade':
        palisade(k, ft, seed)
        break
      case 'crossing':
        crossing(k, ft, seed)
        break
      case 'fort':
        watchFort(k, ft, seed)
        break
      case 'redoubt':
        redoubt(k, ft, seed)
        break
      case 'battery':
        battery(k, ft, seed, arms)
        break
      case 'camp':
        camp(k, ft, seed)
        break
      default:
        break
    }
  }
  if (blocked) litter(k, fs, (x, z, pad) => !blocked(x, z, pad), seed)
  return {
    fire(id) {
      const a = arms.get(id)
      if (!a) return false
      a.t0 = performance.now() / 1000
      return true
    },
  }
}
