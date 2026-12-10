// The Hollow Citadel's castle (Fortress Siege 10.4, docs/fortress-siege-plan.md): drawn only from the features in
// fortress.ts, never from its own numbers. The curtain wall (batter, cordons, corbelled parapet, merlons, arrow
// slits), round towers under conical slate roofs, the barbican gatehouse (two drum towers, a round arch, portcullis
// and a plank gate as its own mesh so it can break), the drawbridge and the flooded moat, the two weak sections
// (cracked, patched, shored up from behind), the bailey's barracks, stables and armoury, the inner wall and its
// gatehouse on the rock, the great keep (corner turrets, slate roof, banners, braziers) and the Hollow Throne.
//
// Look: the Hollow Legion's: iron-dark stone, bone-white trim, violet glow in the slits, windows and braziers.
// Glow is emissive only (no new lights). Phone budget: the castle is cut into a few chunks, each one three meshes
// near (textured stone, plain vertex-coloured parts, glow) and two far past `FORT_ART.far` m (one merged untextured
// mesh plus its glow); the breakable parts (gates, weak sections, the Throne) are their own small meshes.
// Everything is placed at world height (userData.onTerrain), so world.ts does not lift it again.
import * as THREE from 'three'
import { clean } from './city-geo.ts'
import { buildOutworks } from './outworks-visuals.ts'
import { buildOutposts, valleyPlots } from './outposts-visuals.ts'
import { footprint, type FortFeature, type WallSection } from './fortress.ts'
import { heightAt, naturalHeight } from './terrain.ts'

export const FORT_ART = {
  /** past this many metres from a chunk's middle its far mesh is drawn */
  far: 150,
  /** a wall run is drawn in pieces this long (each sits on its own ground) */
  piece: 10,
  /** how far walls and towers go into the ground below its lowest point */
  bury: 2,
  /** metres the stone texture spans */
  tile: 3.2,
  merlon: { every: 2.4, w: 1.35, h: 1.5 },
  /** the outworks' chunks are not drawn past this many metres (10.5) */
  cull: 330,
  /** the Long Road's chunks (south of `roadZ`) are drawn further: the valley's bends hide all but the next bases (10.18) */
  roadCull: 560,
  roadZ: -200,
}

export const LOOK = {
  // the stone texture multiplies these: iron-dark granite with a cold violet cast
  stone: [0x8c90a6, 0x858aa0, 0x9498ad, 0x7e8298],
  patch: 0xb7a78e,
  rubble: 0x77737e,
  bone: 0xd9cfb6,
  boneDim: 0xb3a990,
  slate: [0x302e39, 0x36333f, 0x2a2833],
  iron: 0x2b2a30,
  wood: [0x4a3828, 0x3f2f22, 0x55402c],
  plaster: 0x4a4148,
  slit: 0x0e0c11,
  cloth: 0x2e1839,
  glow: 0x9a4dff,
  flame: 0x9b4dff,
  flameCore: 0xd8b4ff,
  water: 0x14201f,
}
/** The stone texture's average colour: a far mesh multiplies its stone parts by it, to match the near look. */
const TEX_AVG = 0x7c786f

export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}
export const pick = (list: number[], n: number) => list[Math.floor(hash(n) * list.length) % list.length]

// ---------- geometry ----------

/** A box with the stone texture once every `tile` m on every face. */
export function bx(w: number, h: number, d: number, tile = FORT_ART.tile): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d)
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) uv.setXY(f * 4 + k, (uv.getX(f * 4 + k) * dims[f][0]) / tile, (uv.getY(f * 4 + k) * dims[f][1]) / tile)
  return g
}

/** A box whose top is narrower (a battered plinth): w x d at the bottom, wt x dt at the top. */
function taper(w: number, d: number, wt: number, dt: number, h: number): THREE.BufferGeometry {
  const g = bx(w, h, d)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0) {
      p.setX(i, (p.getX(i) * wt) / w)
      p.setZ(i, (p.getZ(i) * dt) / d)
    }
  }
  g.computeVertexNormals()
  return g
}

/** A cylinder with the stone texture at its real size. */
export function cyl(rt: number, rb: number, h: number, seg: number, open = false): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open)
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  const around = (Math.PI * (rt + rb)) / FORT_ART.tile
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * around, (uv.getY(i) * h) / FORT_ART.tile)
  return g
}

/** Turn a closed shape inside out (faces and normals point in): the inner face of a parapet ring. */
function inward(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const idx = g.getIndex()
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i + 1)
      idx.setX(i + 1, idx.getX(i + 2))
      idx.setX(i + 2, a)
    }
  }
  const n = g.getAttribute('normal') as THREE.BufferAttribute
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i))
  return g
}

/** A slate roof: a cone of overlapping courses (round: 24 sides; square keep roof: 4), flaring out at the eaves. */
export function slateRoof(R: number, H: number, segs: number, courses = 9): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [new THREE.Vector2(R * 0.82, 0.3)]
  const rad = (t: number) => R * Math.pow(1 - t, 1.12)
  for (let i = 0; i < courses; i++) {
    const t0 = i / courses
    const t1 = (i + 1) / courses
    pts.push(new THREE.Vector2(rad(t0) + 0.12, H * t0 - 0.12))
    pts.push(new THREE.Vector2(rad(t1) + 0.03, H * t1 - 0.02))
  }
  pts.push(new THREE.Vector2(0.001, H))
  const g = new THREE.LatheGeometry(pts, segs)
  if (segs === 4) g.rotateY(Math.PI / 4)
  return g
}

/** A gable roof: ridge along x, `len` long, `wid` across, `h` tall, base at y = 0. */
export function gable(len: number, wid: number, h: number): THREE.BufferGeometry {
  const s = new THREE.Shape()
  s.moveTo(-wid / 2, 0)
  s.lineTo(wid / 2, 0)
  s.lineTo(0, h)
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false })
  g.rotateY(Math.PI / 2)
  g.translate(-len / 2, 0, 0)
  return g
}

/** A rod between two points (chains, props). */
export function rod(ax: number, ay: number, az: number, bx_: number, by: number, bz: number, r: number, seg = 6): THREE.BufferGeometry {
  const a = new THREE.Vector3(ax, ay, az)
  const b = new THREE.Vector3(bx_, by, bz)
  const len = a.distanceTo(b)
  const g = new THREE.CylinderGeometry(r, r, len, seg)
  g.translate(0, len / 2, 0)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()))
  g.translate(ax, ay, az)
  return g
}

/** A frame whose local +z faces `out` (horizontal, unit) and +y is up, at (x, y, z). */
export function frame(x: number, y: number, z: number, ox: number, oz: number): THREE.Matrix4 {
  return new THREE.Matrix4().makeBasis(new THREE.Vector3(oz, 0, -ox), new THREE.Vector3(0, 1, 0), new THREE.Vector3(ox, 0, oz)).setPosition(x, y, z)
}

// ---------- collecting parts ----------

type Kind = 'stone' | 'plain' | 'glow'

/** Parts for one chunk (or one breakable part of it): per material, plus the far copies. */
export class Sink {
  stone: THREE.BufferGeometry[] = []
  plain: THREE.BufferGeometry[] = []
  glow: THREE.BufferGeometry[] = []
  far: THREE.BufferGeometry[] = []
  farGlow: THREE.BufferGeometry[] = []
  /** far copies go to this sink's far lists (a chunk: itself; a breakable: its chunk, or none) */
  farTo: Sink | null
  m: THREE.Matrix4 = new THREE.Matrix4()
  constructor(farTo: Sink | null | 'self') {
    this.farTo = farTo === 'self' ? this : farTo
  }
  /** Add `g` (in the current frame `m`) coloured `hex` (x `k`: glow brighter than 1 blooms). */
  add(kind: Kind, g: THREE.BufferGeometry, hex: number, far = true, k = 1): void {
    g.applyMatrix4(this.m)
    const c = new THREE.Color(hex).multiplyScalar(k)
    const ng = clean(g)
    const col = ng.getAttribute('color') as THREE.BufferAttribute
    for (let i = 0; i < col.count; i++) col.setXYZ(i, c.r, c.g, c.b)
    this[kind].push(ng)
    if (!far || !this.farTo) return
    if (kind === 'glow') {
      this.farTo.farGlow.push(ng)
      return
    }
    const fg = ng.clone()
    if (kind === 'stone') {
      const t = new THREE.Color(TEX_AVG)
      const fc = fg.getAttribute('color') as THREE.BufferAttribute
      for (let i = 0; i < fc.count; i++) fc.setXYZ(i, fc.getX(i) * t.r, fc.getY(i) * t.g, fc.getZ(i) * t.b)
    }
    this.farTo.far.push(fg)
  }
  at(m: THREE.Matrix4): this {
    this.m = m
    return this
  }
  world(): this {
    this.m = new THREE.Matrix4()
    return this
  }
}

export interface Mats {
  stone: THREE.Material
  plain: THREE.Material
  glow: THREE.MeshBasicMaterial
  far: THREE.Material
}

export function merged(list: THREE.BufferGeometry[], cx: number, cy: number, cz: number): THREE.BufferGeometry | null {
  if (!list.length) return null
  const g = mergeAll(list)
  g.translate(-cx, -cy, -cz)
  g.computeBoundingSphere()
  return g
}

export function mergeAll(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // all parts are non-indexed with position / normal / uv / color (clean)
  let n = 0
  for (const g of list) n += g.getAttribute('position').count
  const out = new THREE.BufferGeometry()
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) {
    const arr = new Float32Array(n * size)
    let o = 0
    for (const g of list) {
      const a = g.getAttribute(name) as THREE.BufferAttribute
      arr.set(a.array as Float32Array, o)
      o += a.count * size
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size))
  }
  return out
}

function meshesOf(s: Sink, mats: Mats, cx: number, cy: number, cz: number, into: THREE.Object3D): number {
  let calls = 0
  for (const kind of ['stone', 'plain', 'glow'] as const) {
    const g = merged(s[kind], cx, cy, cz)
    if (!g) continue
    const mesh = new THREE.Mesh(g, mats[kind])
    mesh.castShadow = kind !== 'glow'
    mesh.receiveShadow = kind !== 'glow'
    into.add(mesh)
    calls++
  }
  return calls
}

// ---------- pieces ----------

/** A brazier on the ground at local (x, y, z): iron bowl on a stem, a violet flame. */
export function brazier(s: Sink, x: number, y: number, z: number, size = 1): void {
  s.add('plain', cyl(0.6 * size, 0.7 * size, 0.16, 10).translate(x, y + 0.08, z), LOOK.iron, false)
  s.add('plain', cyl(0.1 * size, 0.16 * size, 1.2 * size, 6).translate(x, y + 0.6 * size, z), LOOK.iron, false)
  s.add('plain', cyl(0.78 * size, 0.38 * size, 0.55 * size, 12).translate(x, y + 1.45 * size, z), LOOK.iron)
  s.add('plain', cyl(0.82 * size, 0.82 * size, 0.1, 12, true).translate(x, y + 1.72 * size, z), LOOK.boneDim, false)
  s.add('glow', new THREE.ConeGeometry(0.46 * size, 1.5 * size, 7).translate(x, y + 2.42 * size, z), LOOK.flame, true, 1.5)
  s.add('glow', new THREE.ConeGeometry(0.24 * size, 0.9 * size, 6).translate(x, y + 2.15 * size, z), LOOK.flameCore, false, 1.7)
}

/** A Legion banner hanging from local (x, top, z) on a face looking +z: swallowtail cloth, a bone ring (the Hollow). */
export function banner(s: Sink, x: number, top: number, z: number, len: number, w = 2.6): void {
  const sh = new THREE.Shape()
  sh.moveTo(-w / 2, 0)
  sh.lineTo(w / 2, 0)
  sh.lineTo(w / 2, -len)
  sh.lineTo(0, -len + w * 0.55)
  sh.lineTo(-w / 2, -len)
  sh.closePath()
  const front = new THREE.ShapeGeometry(sh)
  s.add('plain', front.clone().translate(x, top, z + 0.02), LOOK.cloth)
  s.add('plain', front.rotateY(Math.PI).translate(x, top, z), LOOK.cloth, false)
  // a bone border down each side and the Hollow's ring
  for (const side of [-1, 1]) s.add('plain', new THREE.PlaneGeometry(0.16, len - w * 0.3).translate(x + side * (w / 2 - 0.2), top - (len - w * 0.3) / 2, z + 0.035), LOOK.bone, false)
  s.add('plain', new THREE.RingGeometry(w * 0.2, w * 0.33, 24).translate(x, top - w * 0.95, z + 0.04), LOOK.bone)
  s.add('glow', new THREE.RingGeometry(w * 0.1, w * 0.14, 20).translate(x, top - w * 0.95, z + 0.045), LOOK.glow, false, 1.2)
  s.add('plain', cyl(0.07, 0.07, w + 0.6, 6).rotateZ(Math.PI / 2).translate(x, top + 0.05, z + 0.1), LOOK.iron, false)
}

/** An arch's bone ring (voussoirs and jambs) on the face z, opening `W` wide springing at `spring`. */
function archRing(s: Sink, W: number, spring: number, z: number, far = true): void {
  const r = W / 2 + 0.45
  for (let k = 0; k <= 12; k++) {
    const a = (Math.PI * k) / 12
    const g = new THREE.BoxGeometry(1.0, 1.05, 0.36)
    g.rotateZ(a + Math.PI / 2)
    g.translate(Math.cos(a) * r, spring + Math.sin(a) * r, z)
    s.add('plain', g, k === 6 ? LOOK.bone : LOOK.boneDim, far)
  }
  for (const side of [-1, 1]) s.add('plain', new THREE.BoxGeometry(1.0, spring, 0.36).translate(side * r, spring / 2, z), LOOK.boneDim, far)
}

/** Fill above a round arch: columns from the arch's curve up to `top`, `D` deep (local, centred on x = 0). */
function spandrels(s: Sink, W: number, spring: number, top: number, D: number): void {
  const n = 16
  const cw = W / n
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + cw * (i + 0.5)
    const y = spring + Math.sqrt(Math.max(0, (W / 2) ** 2 - x * x))
    if (top - y < 0.05) continue
    s.add('stone', bx(cw + 0.03, top - y, D).translate(x, (y + top) / 2, 0), LOOK.stone[1])
  }
}

/** Merlons along local x from a to b at height y, face z (global spacing from `from` so pieces line up). */
function merlons(s: Sink, a: number, b: number, y: number, z: number, d: number, col: number, broken = 0, seed = 0, shift = 0): void {
  const M = FORT_ART.merlon
  const first = Math.ceil((a - M.every / 2) / M.every) * M.every + M.every / 2
  for (let x = first; x < b - M.w / 2 + 0.01; x += M.every) {
    if (x - M.w / 2 < a - 0.01) continue
    const r = hash(x * 1.7 + seed)
    if (broken && r < broken * 0.4) continue
    const h = broken && r < broken ? M.h * (0.3 + r) : M.h
    s.add('stone', bx(M.w, h, d).translate(x - shift, y + h / 2, z), col)
  }
}

/** Arrow slits along local x on the face z (some glowing). */
function slits(s: Sink, a: number, b: number, ys: number[], z: number, every: number, seed: number, glowShare = 0.3): void {
  for (let x = a + every / 2; x < b - 0.5; x += every) {
    for (let j = 0; j < ys.length; j++) {
      const x2 = x + (j % 2 ? every / 2 : 0)
      if (x2 > b - 0.5) continue
      const lit = hash(x2 * 3.1 + ys[j] + seed) < glowShare
      const g = new THREE.BoxGeometry(0.28, 1.9, 0.14).translate(x2, ys[j], z)
      if (lit) s.add('glow', g, LOOK.glow, true, 1.1)
      else s.add('plain', g, LOOK.slit, false)
    }
  }
}

interface RunOpts {
  h: number
  th: number
  weak: boolean
  seed: number
}

/**
 * One wall run from a to b, its outer face toward (ox, oz): pieces of up to `FORT_ART.piece` m, each on its own
 * ground. Local frame per piece: x along the run, z outward, y up from the ground at the piece's middle.
 */
function wallRun(s: Sink, ax: number, az: number, bx_: number, bz: number, ox: number, oz: number, o: RunOpts): void {
  // walk along u = (oz, -ox) so local +z is outward
  const ux = oz
  const uz = -ox
  if ((bx_ - ax) * ux + (bz - az) * uz < 0) [ax, az, bx_, bz] = [bx_, bz, ax, az]
  const len = Math.hypot(bx_ - ax, bz - az)
  const n = Math.max(1, Math.ceil(len / FORT_ART.piece))
  const L = len / n
  const { h, th } = o
  const walk = h - 1.2
  for (let i = 0; i < n; i++) {
    const s0 = L * i
    const px = ax + ux * s0
    const pz = az + uz * s0
    const mx = px + (ux * L) / 2
    const mz = pz + (uz * L) / 2
    const yr = heightAt(mx, mz)
    let low = yr
    for (const t of [0, 0.5, 1]) for (const off of [-th / 2 - 1.5, th / 2 + 1.5]) low = Math.min(low, heightAt(px + ux * L * t + ox * off, pz + uz * L * t + oz * off))
    const bury = yr - low + FORT_ART.bury
    s.at(frame(px, yr, pz, ox, oz))
    const col = pick(LOOK.stone, o.seed + i * 3.3)
    // batter, body, cordon and string course
    s.add('stone', taper(L, th + 3, L, th, 6 + bury).translate(L / 2, (6 - bury) / 2, 0), col)
    s.add('stone', bx(L, walk - 6, th).translate(L / 2, 6 + (walk - 6) / 2, 0), col)
    s.add('plain', new THREE.BoxGeometry(L, 0.35, th + 0.4).translate(L / 2, 6, 0), LOOK.boneDim)
    s.add('plain', new THREE.BoxGeometry(L, 0.3, th + 0.25).translate(L / 2, walk * 0.62, 0), LOOK.boneDim, false)
    // corbels under the outer parapet, which overhangs the face
    for (let x = 0.8 - (s0 % 1.6); x < L; x += 1.6) if (x > 0.2) s.add('stone', bx(0.45, 0.9, 0.75).translate(x, walk - 0.6, th / 2 + 0.3), col, false)
    s.add('stone', bx(L, 1.4, 0.8).translate(L / 2, walk + 0.5, th / 2 + 0.2), col)
    s.add('plain', new THREE.BoxGeometry(L, 0.16, 0.95).translate(L / 2, walk + 1.28, th / 2 + 0.2), LOOK.boneDim, false)
    // merlons in global spacing (shift by the piece's start), the inner parapet, the slits
    merlons(s, s0, s0 + L, walk + 1.36, th / 2 + 0.2, 0.8, col, o.weak ? 0.5 : 0, o.seed, s0)
    s.add('stone', bx(L, 0.9, 0.45).translate(L / 2, walk + 0.45, -th / 2 + 0.22), col)
    slits(s, 0, L, [walk * 0.45, walk * 0.75], th / 2 + 0.05, 7, o.seed + i)
  }
}

/** The weak section's marks on its outer face (local frame of the run's start): patches, cracks, rubble, shoring. */
function weakMarks(s: Sink, len: number, o: RunOpts): void {
  const { h, th } = o
  const walk = h - 1.2
  const r = (n: number) => hash(o.seed * 7.7 + n)
  // newer, browner stone patched into the face
  for (let i = 0; i < 7; i++) {
    const w = 1.4 + r(i) * 1.8
    const hh = 1 + r(i + 20) * 1.3
    s.add('stone', bx(w, hh, 0.2).translate(1.5 + r(i + 40) * (len - 3), 6.8 + r(i + 60) * (walk - 9), th / 2 + 0.06), LOOK.patch, false)
  }
  // cracks: jagged lines down from the parapet, a few faintly glowing
  for (let c = 0; c < 5; c++) {
    let x = 2 + r(c + 80) * (len - 4)
    let y = walk - 0.4
    for (let k = 0; k < 12 && y > 3; k++) {
      const segLen = 1.1 + r(c * 10 + k) * 1.4
      const ang = (r(c * 10 + k + 5) - 0.5) * 1.2
      const g = new THREE.BoxGeometry(0.22 + (k < 4 ? 0.16 : 0), segLen + 0.1, 0.08)
      g.translate(0, -segLen / 2, 0)
      g.rotateZ(ang)
      g.translate(x, y, th / 2 + 0.07)
      if (k > 1 && k < 8 && r(c + k * 3) < 0.6) s.add('glow', g, LOOK.glow, true, 1.2)
      else s.add('plain', g, LOOK.slit, false)
      x += Math.sin(ang) * segLen
      y -= Math.cos(ang) * segLen
      // a side branch
      if (r(c * 13 + k) < 0.25) {
        const b = new THREE.BoxGeometry(0.08, 0.8, 0.07)
        b.translate(0, -0.4, 0)
        b.rotateZ(ang + (r(k) < 0.5 ? 0.9 : -0.9))
        b.translate(x, y, th / 2 + 0.07)
        s.add('plain', b, LOOK.slit, false)
      }
    }
  }
  // fallen stones at its foot (outside)
  for (let i = 0; i < 12; i++) {
    const sz = 0.5 + r(i + 100) * 0.9
    const g = bx(sz, sz * 0.7, sz * 0.9)
    g.rotateY(r(i + 110) * 3)
    g.rotateX((r(i + 120) - 0.5) * 0.6)
    g.translate(r(i + 130) * len, sz * 0.3, th / 2 + 2.2 + r(i + 140) * 2.2)
    s.add('stone', g, LOOK.rubble, false)
  }
  // timber props shoring it up from inside
  for (let i = 0; i < 3; i++) {
    const x = len * (0.22 + i * 0.28)
    s.add('plain', rod(x, 0, -th / 2 - 4.5, x, 8.5, -th / 2 - 0.1, 0.2, 5), pick(LOOK.wood, i + o.seed), false)
    s.add('plain', new THREE.BoxGeometry(0.5, 0.3, 1.4).translate(x, 0.1, -th / 2 - 4.5), pick(LOOK.wood, i + 3), false)
  }
}

/** A round tower at world (x, z): batter, body, cordons, slits, corbelled parapet with merlons; roofed or flat. */
export function tower(s: Sink, x: number, z: number, r: number, h: number, roofed: boolean, seed: number): void {
  const yr = heightAt(x, z)
  let low = yr
  for (let a = 0; a < 8; a++) low = Math.min(low, heightAt(x + Math.sin(a) * r * 1.25, z + Math.cos(a) * r * 1.25))
  const bury = yr - low + FORT_ART.bury
  s.at(new THREE.Matrix4().makeTranslation(x, yr, z))
  const col = pick(LOOK.stone, seed)
  const seg = 28
  s.add('stone', cyl(r, r * 1.2, 5 + bury, seg).translate(0, (5 - bury) / 2, 0), col)
  s.add('stone', cyl(r, r, h - 5, seg).translate(0, 5 + (h - 5) / 2, 0), col)
  s.add('plain', cyl(r * 1.2 + 0.05, r * 1.2 + 0.05, 0.35, seg, true).translate(0, 5, 0), LOOK.boneDim)
  s.add('plain', cyl(r + 0.15, r + 0.15, 0.3, seg, true).translate(0, h * 0.6, 0), LOOK.boneDim, false)
  // corbel ring and the parapet ring (outside and inside faces, its top)
  const nC = Math.round((Math.PI * 2 * r) / 1.5)
  for (let i = 0; i < nC; i++) {
    const a = (i / nC) * Math.PI * 2
    s.add('stone', bx(0.45, 0.9, 0.75).translate(0, h - 0.6, r + 0.3).rotateY(a), col, false)
  }
  const pr = r + 0.75
  s.add('stone', cyl(pr, pr, 1.4, seg, true).translate(0, h + 0.5, 0), col)
  s.add('stone', inward(cyl(r + 0.05, r + 0.05, 1.4, seg, true)).translate(0, h + 0.5, 0), col, false)
  s.add('plain', new THREE.RingGeometry(r + 0.05, pr + 0.1, seg).rotateX(-Math.PI / 2).translate(0, h + 1.2, 0), LOOK.boneDim)
  const nM = Math.round((Math.PI * 2 * (r + 0.4)) / FORT_ART.merlon.every)
  for (let i = 0; i < nM; i++) {
    const a = (i / nM) * Math.PI * 2
    s.add('stone', bx(FORT_ART.merlon.w, FORT_ART.merlon.h, 0.7).translate(0, h + 1.2 + FORT_ART.merlon.h / 2, r + 0.4).rotateY(a), col)
  }
  // slits round the body, two rows
  for (const [k, y] of [[0, h * 0.38], [1, h * 0.72]] as const) {
    for (let i = 0; i < 6; i++) {
      const a = ((i + k * 0.5) / 6) * Math.PI * 2 + seed
      const lit = hash(seed * 5 + i + k * 9) < 0.35
      const g = new THREE.BoxGeometry(0.3, 2, 0.16).translate(0, y, r + 0.02).rotateY(a)
      if (lit) s.add('glow', g, LOOK.glow, true, 1.1)
      else s.add('plain', g, LOOK.slit, false)
    }
  }
  if (roofed) {
    // an inner drum under a conical slate roof that overhangs the parapet, an iron finial with a pennant
    s.add('stone', cyl(r - 0.6, r - 0.6, 2.6, 20).translate(0, h + 1.3, 0), col)
    const H = r * 2.2
    s.add('plain', slateRoof(r + 1.4, H, 24).translate(0, h + 2.3, 0), pick(LOOK.slate, seed))
    s.add('plain', cyl(0.06, 0.12, 3, 6).translate(0, h + 2.3 + H + 1.2, 0), LOOK.iron)
    s.add('plain', new THREE.PlaneGeometry(1.6, 0.7).translate(0.85, h + 2.3 + H + 2.2, 0), LOOK.cloth, false)
    s.add('plain', new THREE.PlaneGeometry(1.6, 0.7).rotateY(Math.PI).translate(0.85, h + 2.3 + H + 2.2, 0), LOOK.cloth, false)
  } else {
    brazier(s, 0, h, 0, 1.3)
  }
}

/**
 * A gatehouse at world (x, z), its gate facing `out`: two drum towers, the arch between, a machicolated gallery,
 * banners and the Hollow's ring over the arch; the portcullis and plank gate go to `gate` (breakable).
 */
function gatehouse(s: Sink, gate: Sink, ft: Extract<FortFeature, { k: 'gatehouse' }>, out: { x: number; z: number }, seed: number): number {
  const W = ft.gateW
  const R = ft.towerR
  const D = R * 1.6
  const spring = W * 0.55
  const crown = spring + W / 2
  const topY = ft.h - 3
  const yr = heightAt(ft.x, ft.z)
  let low = yr
  for (const dx of [-W, 0, W]) for (const dz of [-D, D]) low = Math.min(low, heightAt(ft.x + dx, ft.z + dz))
  const bury = yr - low + FORT_ART.bury
  // the drum towers (flat tops with braziers): the frame of the gate's sides along u = (oz, -ox)
  for (const side of [-1, 1]) tower(s, ft.x + out.z * side * (W / 2 + R), ft.z - out.x * side * (W / 2 + R), R, ft.h, false, seed + side)
  const m = frame(ft.x, yr, ft.z, out.x, out.z)
  s.at(m)
  const col = LOOK.stone[1]
  const span = W + R * 1.2
  // passage walls (filling the gap between the arch and the round towers), the fill over the arch, the block
  for (const side of [-1, 1]) s.add('stone', bx(R * 0.9, crown + 0.6 + bury, D).translate(side * (W / 2 + R * 0.45), (crown + 0.6 - bury) / 2, 0), col)
  spandrels(s, W, spring, crown + 0.6, D)
  s.add('stone', bx(span, topY - crown - 0.6, D).translate(0, (topY + crown + 0.6) / 2, 0), col)
  archRing(s, W, spring, D / 2 + 0.12)
  archRing(s, W, spring, -D / 2 - 0.12, false)
  // the Hollow's ring over the arch: bone, a violet ring inside it
  s.add('plain', new THREE.RingGeometry(1.4, 2.1, 32).translate(0, crown + 3.4, D / 2 + 0.05), LOOK.bone)
  s.add('glow', new THREE.RingGeometry(0.9, 1.15, 32).translate(0, crown + 3.4, D / 2 + 0.06), LOOK.glow, true, 1.6)
  // machicolated gallery across the front, its top the parapet, merlons on it; parapet and merlons at the back
  for (let x = -span / 2 + 0.6; x < span / 2; x += 1.4) s.add('stone', bx(0.6, 1.2, 1.3).translate(x, topY - 3.6, D / 2 + 0.65), col, false)
  s.add('stone', bx(span, 4.2, 1.3).translate(0, topY - 0.9, D / 2 + 0.65), col)
  s.add('plain', new THREE.BoxGeometry(span + 0.1, 0.18, 1.45).translate(0, topY + 1.29, D / 2 + 0.65), LOOK.boneDim, false)
  merlons(s, -span / 2, span / 2, topY + 1.38, D / 2 + 0.65, 1.0, col)
  for (const x of [-span * 0.3, 0, span * 0.3]) s.add('glow', new THREE.BoxGeometry(1.6, 0.3, 0.12).translate(x, topY - 1.6, D / 2 + 1.33), LOOK.glow, true, 1.3)
  s.add('stone', bx(span, 1.2, 0.6).translate(0, topY + 0.6, -D / 2 + 0.3), col)
  merlons(s, -span / 2, span / 2, topY + 1.2, -D / 2 + 0.3, 0.6, col)
  // banners on the drum towers' faces
  for (const side of [-1, 1]) banner(s, side * (W / 2 + R), ft.h - 2.5, R + 0.5, ft.h * 0.42, 2.8)
  // the gate: portcullis down in front, the plank gate behind it, both cut to the arch
  gate.at(m)
  const archY = (x: number) => spring + Math.sqrt(Math.max(0, (W / 2) ** 2 - x * x))
  for (let x = -W / 2 + 0.35; x < W / 2; x += 0.7) {
    const y = archY(x)
    gate.add('plain', cyl(0.09, 0.09, y, 5).translate(x, y / 2, D / 2 - 1.0), LOOK.iron, false)
    gate.add('plain', new THREE.ConeGeometry(0.13, 0.4, 5).rotateX(Math.PI).translate(x, -0.05, D / 2 - 1.0), LOOK.iron, false)
  }
  for (let y = 0.9; y < crown - 0.3; y += 1.2) {
    const hw = y <= spring ? W / 2 : Math.sqrt(Math.max(0, (W / 2) ** 2 - (y - spring) ** 2))
    gate.add('plain', new THREE.BoxGeometry(hw * 2, 0.15, 0.15).translate(0, y, D / 2 - 1.0), LOOK.iron, false)
  }
  const np = Math.round(W / 0.55)
  for (let i = 0; i < np; i++) {
    const x = -W / 2 + (W / np) * (i + 0.5)
    const y = archY(Math.abs(x) + W / np / 2 > W / 2 ? W / 2 - 0.01 : Math.abs(x) + W / np / 2)
    gate.add('plain', new THREE.BoxGeometry(W / np - 0.04, y, 0.3).translate(x, y / 2, D / 2 - 2.6), pick(LOOK.wood, i + seed), false)
  }
  for (const y of [1.2, spring * 0.5 + 0.6, spring - 0.4]) gate.add('plain', new THREE.BoxGeometry(W, 0.24, 0.38).translate(0, y, D / 2 - 2.6), LOOK.iron, false)
  gate.add('plain', new THREE.BoxGeometry(0.1, crown, 0.36).translate(0, crown / 2, D / 2 - 2.6), LOOK.slit, false)
  return D
}

/** A bailey building at world (x, z): barracks and stables under gable roofs, the armoury a crenellated stone block. */
function building(s: Sink, ft: Extract<FortFeature, { k: 'building' }>, seed: number): void {
  const yr = heightAt(ft.x, ft.z)
  let low = yr
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) low = Math.min(low, heightAt(ft.x + (dx * ft.w) / 2, ft.z + (dz * ft.d) / 2))
  const bury = yr - low + 1
  const ox = Math.sin(ft.yaw + Math.PI)
  const oz = Math.cos(ft.yaw + Math.PI)
  s.at(frame(ft.x, yr, ft.z, ox, oz))
  const { w, d, h } = ft
  const col = pick(LOOK.stone, seed)
  if (ft.kind === 'armoury') {
    s.add('stone', bx(w, h + bury, d).translate(0, (h - bury) / 2, 0), col)
    s.add('plain', new THREE.BoxGeometry(w + 0.3, 0.3, d + 0.3).translate(0, 2.2, 0), LOOK.boneDim)
    for (const [len, z, rot] of [[w, d / 2, 0], [w, -d / 2, Math.PI], [d, w / 2, Math.PI / 2], [d, -w / 2, -Math.PI / 2]] as const) {
      s.add('stone', bx(len, 1.1, 0.6).translate(0, h + 0.55, z - 0.3).rotateY(rot), col)
      const M = FORT_ART.merlon
      for (let x = -len / 2 + M.every / 2; x < len / 2; x += M.every) s.add('stone', bx(M.w, 1.2, 0.6).translate(x, h + 1.7, z - 0.3).rotateY(rot), col)
    }
    // a lantern tower in the middle, its pyramid roof, a glowing slit each side
    s.add('stone', bx(6, 6, 6).translate(0, h + 3, 0), col)
    s.add('plain', slateRoof(5.4, 5, 4).translate(0, h + 6, 0), pick(LOOK.slate, seed))
    for (let k = 0; k < 4; k++) s.add('glow', new THREE.BoxGeometry(0.5, 2.2, 0.12).translate(0, h + 3.4, 3.03).rotateY((k * Math.PI) / 2), LOOK.glow, true, 1.2)
    slits(s, -w / 2, w / 2, [h * 0.55], d / 2 + 0.05, 4, seed, 0.4)
    slits(s, -w / 2, w / 2, [h * 0.55], -d / 2 - 0.05, 4, seed + 1, 0.2)
    // iron door
    s.add('plain', new THREE.BoxGeometry(3, 4, 0.3).translate(0, 2, d / 2 + 0.1), LOOK.iron)
    s.add('plain', new THREE.BoxGeometry(3.6, 0.4, 0.4).translate(0, 4.1, d / 2 + 0.12), LOOK.bone, false)
    return
  }
  const stable = ft.kind === 'stables'
  const lower = stable ? h * 0.7 : h * 0.55
  s.add(stable ? 'plain' : 'stone', (stable ? new THREE.BoxGeometry(w, lower + bury, d) : bx(w, lower + bury, d)).translate(0, (lower - bury) / 2, 0), stable ? pick(LOOK.wood, seed) : col)
  if (!stable) {
    // a dark plastered upper storey between timber posts, lit windows
    s.add('plain', new THREE.BoxGeometry(w - 0.3, h - lower, d - 0.3).translate(0, lower + (h - lower) / 2, 0), LOOK.plaster)
    s.add('plain', new THREE.BoxGeometry(w + 0.2, 0.35, d + 0.2).translate(0, lower, 0), LOOK.boneDim)
    for (let x = -w / 2 + 0.2; x <= w / 2; x += 3) {
      for (const z of [d / 2 - 0.1, -d / 2 + 0.1]) s.add('plain', new THREE.BoxGeometry(0.3, h - lower, 0.2).translate(x, lower + (h - lower) / 2, z), pick(LOOK.wood, x), false)
      if (x + 1.5 < w / 2) {
        for (const [z, sd] of [[d / 2 - 0.12, 1], [-d / 2 + 0.12, -1]] as const) {
          const g = new THREE.BoxGeometry(1.1, 1.3, 0.1).translate(x + 1.5, lower + (h - lower) * 0.5, z + sd * 0.05)
          if (hash(x * 2.1 + seed + sd) < 0.55) s.add('glow', g, LOOK.glow, true, 0.9)
          else s.add('plain', g, LOOK.slit, false)
        }
      }
    }
    // doors on the front
    for (let x = -w / 2 + 6; x < w / 2 - 3; x += 10) s.add('plain', new THREE.BoxGeometry(1.8, 2.8, 0.2).translate(x, 1.4, d / 2 + 0.05), pick(LOOK.wood, x + 1))
    for (const x of [-w * 0.3, w * 0.3]) s.add('stone', bx(1.2, 3, 1.2).translate(x, h + d * 0.3, -d * 0.12), col)
  } else {
    // stall doors along the front, a beam over them
    for (let x = -w / 2 + 2; x < w / 2 - 1; x += 3.4) s.add('plain', new THREE.BoxGeometry(2.4, 2.6, 0.2).translate(x + 0.6, 1.3, d / 2 + 0.05), LOOK.slit, false)
    s.add('plain', new THREE.BoxGeometry(w, 0.4, 0.4).translate(0, 2.9, d / 2 + 0.15), pick(LOOK.wood, seed + 2), false)
  }
  const top = stable ? lower : h
  s.add('plain', gable(w + 1.4, d + 1.6, d * (stable ? 0.32 : 0.45)).translate(0, top, 0), pick(LOOK.slate, seed))
  s.add('plain', new THREE.BoxGeometry(w + 1.5, 0.25, 0.35).translate(0, top + d * (stable ? 0.32 : 0.45), 0), LOOK.boneDim, false)
}

/** The great keep at world (x, z), its door facing south: lower and upper bodies, corner turrets, slate roof. */
function keep(s: Sink, ft: Extract<FortFeature, { k: 'keep' }>): void {
  const { w, h } = ft
  const yr = heightAt(ft.x, ft.z)
  let low = yr
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) low = Math.min(low, heightAt(ft.x + (dx * w) / 2, ft.z + (dz * w) / 2))
  const bury = yr - low + FORT_ART.bury
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) tower(s, ft.x + (dx * w) / 2, ft.z + (dz * w) / 2, 5.5, h + 5, true, 40 + dx + dz * 2)
  s.at(frame(ft.x, yr, ft.z, 0, -1))
  const col = LOOK.stone[3]
  const L1 = h * 0.62
  const w2 = w - 8
  s.add('stone', taper(w + 4, w + 4, w, w, 5 + bury).translate(0, (5 - bury) / 2, 0), col)
  s.add('stone', bx(w, L1 - 5, w).translate(0, 5 + (L1 - 5) / 2, 0), col)
  s.add('plain', new THREE.BoxGeometry(w + 0.5, 0.45, w + 0.5).translate(0, 5, 0), LOOK.boneDim)
  s.add('plain', new THREE.BoxGeometry(w + 0.4, 0.4, w + 0.4).translate(0, L1, 0), LOOK.boneDim)
  s.add('stone', bx(w2, h - L1, w2).translate(0, L1 + (h - L1) / 2, 0), col)
  // the terrace's parapet round the lower body, the top's corbelled parapet round the upper body
  const parapetRing = (half: number, y: number, corbels: boolean) => {
    for (let k = 0; k < 4; k++) {
      const rot = (k * Math.PI) / 2
      const z = half + 0.2
      if (corbels) for (let x = -half + 0.8; x < half; x += 1.6) s.add('stone', bx(0.45, 0.9, 0.75).translate(x, y - 0.6, half + 0.3).rotateY(rot), col, false)
      s.add('stone', bx(half * 2 + 1.2, 1.4, 0.8).translate(0, y + 0.5, z).rotateY(rot), col)
      const M = FORT_ART.merlon
      for (let x = -half + 1.2; x < half - 0.6; x += M.every) s.add('stone', bx(M.w, M.h, 0.8).translate(x, y + 1.2 + M.h / 2, z).rotateY(rot), col)
    }
  }
  parapetRing(w / 2, L1, false)
  parapetRing(w2 / 2, h, true)
  // the slate roof (a square pyramid) with an iron spike and a violet beacon
  const RH = 17
  s.add('plain', slateRoof(((w2 - 6) / 2) * Math.SQRT2, RH, 4, 11).translate(0, h, 0), LOOK.slate[1])
  s.add('plain', cyl(0.12, 0.3, 6, 6).translate(0, h + RH + 2.5, 0), LOOK.iron)
  s.add('glow', new THREE.IcosahedronGeometry(0.7, 1).translate(0, h + RH + 5.9, 0), LOOK.flame, true, 2.6)
  // windows and slits on all four faces (none over the door)
  for (let k = 0; k < 4; k++) {
    const rot = (k * Math.PI) / 2
    for (let x = -w / 2 + 4; x < w / 2 - 3; x += 6) {
      for (const y of [11, 17]) {
        if (k === 0 && Math.abs(x) < 7) continue
        const g = new THREE.BoxGeometry(0.32, 2.1, 0.14).translate(x, y, w / 2 + 0.04).rotateY(rot)
        if (hash(x * 1.3 + y + k * 17) < 0.25) s.add('glow', g, LOOK.glow, true, 1.1)
        else s.add('plain', g, LOOK.slit, false)
      }
    }
    for (let x = -w2 / 2 + 4; x < w2 / 2 - 3; x += 5) {
      const g = new THREE.BoxGeometry(1.0, 3.2, 0.14).translate(x, L1 + 6, w2 / 2 + 0.04).rotateY(rot)
      if (hash(x * 2.7 + k * 5) < 0.6) s.add('glow', g, LOOK.glow, true, 1.25)
      else s.add('plain', g, LOOK.slit, false)
      s.add('plain', new THREE.BoxGeometry(1.4, 0.25, 0.3).translate(x, L1 + 7.75, w2 / 2 + 0.1).rotateY(rot), LOOK.boneDim, false)
    }
  }
  // the door: a dark arch, studded iron leaves, bone voussoirs; a dais and steps before it
  const DW = 9
  const sp = 7
  const fz = w / 2
  s.add('plain', new THREE.BoxGeometry(DW, sp, 0.3).translate(0, sp / 2, fz + 0.05), LOOK.iron)
  for (let i = 0; i < 8; i++) {
    const x = -DW / 2 + (DW / 8) * (i + 0.5)
    const top = sp + Math.sqrt(Math.max(0, (DW / 2) ** 2 - x * x)) - sp
    if (top > 0.1) s.add('plain', new THREE.BoxGeometry(DW / 8 + 0.02, top, 0.3).translate(x, sp + top / 2, fz + 0.05), LOOK.slit, false)
  }
  for (const y of [1.5, 3.8, 6]) s.add('plain', new THREE.BoxGeometry(DW, 0.25, 0.4).translate(0, y, fz + 0.12), LOOK.boneDim, false)
  s.add('plain', new THREE.BoxGeometry(0.12, sp, 0.42).translate(0, sp / 2, fz + 0.12), LOOK.slit, false)
  archRing(s, DW, sp, fz + 0.2)
  s.add('stone', bx(30, 1.2 + bury, 4.5).translate(0, (1.2 - bury) / 2, fz + 2.25), col)
  s.add('stone', bx(30, 0.6 + bury, 1.2).translate(0, (0.6 - bury) / 2, fz + 5.1), col)
  s.add('plain', new THREE.BoxGeometry(30.2, 0.12, 0.3).translate(0, 1.2, fz + 4.4), LOOK.boneDim, false)
  for (const x of [-13, 13]) brazier(s, x, 1.2, fz + 2.5, 1.1)
  // banners down the upper body's front and either side of the door; the Hollow's great ring between
  for (const x of [-13, 13]) banner(s, x, h - 1.5, w2 / 2 + 0.3, 13, 3.2)
  for (const x of [-10, 10]) banner(s, x, L1 - 1.5, w / 2 + 0.3, 10, 2.8)
  s.add('plain', new THREE.RingGeometry(3.2, 4.6, 40).translate(0, L1 + 6.5, w2 / 2 + 0.05), LOOK.bone)
  s.add('glow', new THREE.RingGeometry(2.2, 2.6, 40).translate(0, L1 + 6.5, w2 / 2 + 0.06), LOOK.glow, true, 1.8)
  // braziers on the terrace, mid-side
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2
    const r = w / 2 - 2.2
    brazier(s, Math.sin(a) * r, L1, Math.cos(a) * r, 1.2)
  }
}

/** The Hollow Throne's stepped plinth (part of the ward) and the seat (breakable): faces south. */
function throne(s: Sink, seat: Sink, ft: Extract<FortFeature, { k: 'throne' }>): void {
  const yr = heightAt(ft.x, ft.z)
  const m = frame(ft.x, yr, ft.z, 0, -1)
  s.at(m)
  const sizes = [10, 7.6, 5.2]
  let y = 0
  for (let i = 0; i < sizes.length; i++) {
    const sz = sizes[i]
    const hh = 0.6 + (i === 0 ? 1.2 : 0)
    s.add('stone', bx(sz, hh, sz).translate(0, y + 0.6 - hh / 2, 0), LOOK.stone[3])
    for (let k = 0; k < 4; k++) s.add('plain', new THREE.BoxGeometry(sz + 0.12, 0.12, 0.3).translate(0, y + 0.6, sz / 2 - 0.1).rotateY((k * Math.PI) / 2), LOOK.bone)
    for (let k = 0; k < 4; k++) s.add('glow', new THREE.BoxGeometry(sz * 0.8, 0.09, 0.05).translate(0, y + 0.3, sz / 2 + 0.03).rotateY((k * Math.PI) / 2), LOOK.glow, true, 1.6)
    y += 0.6
  }
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) brazier(s, dx * 6.5, 0, dz * 6.5, 1.15)
  const T = y
  seat.at(m)
  const iron = LOOK.iron
  seat.add('plain', new THREE.BoxGeometry(2.7, 1.0, 2.2).translate(0, T + 0.5, 0), iron)
  seat.add('plain', new THREE.BoxGeometry(2.9, 5.4, 0.5).translate(0, T + 1 + 2.7, -1.0), 0x1e1d22)
  for (const side of [-1, 1]) {
    const g = new THREE.BoxGeometry(0.5, 4.6, 0.6)
    g.rotateZ(side * -0.12)
    g.translate(side * 1.6, T + 3.3, -0.95)
    seat.add('plain', g, iron)
    seat.add('plain', new THREE.BoxGeometry(0.45, 0.85, 2.1).translate(side * 1.3, T + 1.42, 0.05), iron)
    seat.add('plain', new THREE.BoxGeometry(0.55, 0.12, 2.2).translate(side * 1.3, T + 1.9, 0.05), LOOK.boneDim)
    seat.add('glow', new THREE.BoxGeometry(0.08, 4.4, 0.06).translate(side * 1.32, T + 3.4, -0.72), LOOK.glow, true, 1.8)
  }
  // a crown of iron spikes, the tallest in the middle
  for (let i = 0; i < 7; i++) {
    const x = -1.35 + i * 0.45
    const hh = 0.9 + (3 - Math.abs(i - 3)) * 0.45
    seat.add('plain', new THREE.ConeGeometry(0.16, hh, 5).translate(x, T + 6.4 + hh / 2, -1.0), iron)
  }
  // the Hollow: a violet ring with nothing in it, in front of the seat's back
  seat.add('glow', new THREE.TorusGeometry(1.15, 0.12, 8, 40).translate(0, T + 4.3, -0.68), LOOK.flame, true, 2.4)
  seat.add('glow', new THREE.TorusGeometry(0.8, 0.04, 6, 32).translate(0, T + 4.3, -0.66), LOOK.glow, false, 1.6)
}

/** The drawbridge at world (x, z) along z: planks, side beams, chains up to the gatehouse front. */
function drawbridge(s: Sink, ft: Extract<FortFeature, { k: 'bridge' }>, gateFront: number, gateY: number): void {
  s.world()
  const z0 = ft.z - ft.len / 2
  const z1 = ft.z + ft.len / 2
  let n = 0
  for (let z = z0 + 0.3; z < z1; z += 0.6) {
    const y = heightAt(ft.x, z) + 0.3
    const g = new THREE.BoxGeometry(ft.w, 0.18, 0.56)
    g.rotateY((hash(n) - 0.5) * 0.02)
    s.add('plain', g.translate(ft.x, y, z), pick(LOOK.wood, n++))
  }
  const yA = heightAt(ft.x, z0) + 0.3
  const yB = heightAt(ft.x, z1) + 0.3
  for (const side of [-1, 1]) {
    const x = ft.x + side * (ft.w / 2 + 0.15)
    s.add('plain', rod(x, yA, z0, x, yB, z1, 0.25, 4), LOOK.wood[1])
    // the chain: a rod and a few links' bumps
    s.add('plain', rod(x, yA + 0.2, z0 + 0.3, ft.x + side * (ft.w / 2 - 0.4), gateY, gateFront, 0.09, 5), LOOK.iron)
    s.add('plain', new THREE.BoxGeometry(0.5, 0.4, 0.5).translate(x, yA + 0.2, z0 + 0.3), LOOK.iron, false)
  }
}

/** The moat's water: a flat strip half a metre below its lips (its ditch is cut by terrain.ts). */
function moatWater(ft: Extract<FortFeature, { k: 'moat' }>): THREE.Mesh {
  const pos: number[] = []
  for (let i = 0; i + 1 < ft.pts.length; i++) {
    const a = ft.pts[i]
    const b = ft.pts[i + 1]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const n = Math.max(1, Math.ceil(len / 4))
    const nx = -(b.z - a.z) / len
    const nz = (b.x - a.x) / len
    const hw = ft.w / 2
    for (let j = 0; j < n; j++) {
      const t0 = j / n
      const t1 = (j + 1) / n
      const p0x = a.x + (b.x - a.x) * t0
      const p0z = a.z + (b.z - a.z) * t0
      const p1x = a.x + (b.x - a.x) * t1
      const p1z = a.z + (b.z - a.z) * t1
      const y0 = Math.min(naturalHeight(p0x + nx * hw, p0z + nz * hw), naturalHeight(p0x - nx * hw, p0z - nz * hw)) - 0.5
      const y1 = Math.min(naturalHeight(p1x + nx * hw, p1z + nz * hw), naturalHeight(p1x - nx * hw, p1z - nz * hw)) - 0.5
      const A = [p0x + nx * hw, y0, p0z + nz * hw]
      const B = [p0x - nx * hw, y0, p0z - nz * hw]
      const C = [p1x + nx * hw, y1, p1z + nz * hw]
      const D = [p1x - nx * hw, y1, p1z - nz * hw]
      pos.push(...A, ...C, ...B, ...B, ...C, ...D)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  // face up whichever way the strip was wound
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute
  if (nrm.getY(0) < 0) {
    for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) [pos[i + 3 + k], pos[i + 6 + k]] = [pos[i + 6 + k], pos[i + 3 + k]]
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.computeVertexNormals()
  }
  g.computeBoundingSphere()
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: LOOK.water, roughness: 0.75, metalness: 0, envMapIntensity: 0.15 }))
  mesh.receiveShadow = true
  return mesh
}

// ---------- the whole castle ----------

export interface FortressLooks {
  /** the breakable parts by the fortress's ids: 'gate', 'inner-gate', 'weak-west', 'weak-east', 'throne' */
  breakables: Record<string, THREE.Object3D>
  /** swing a battery's catapult arm (10.5; 'battery-west' / 'battery-east'): false if there is none */
  fire(id: string): boolean
  /** chunks (one LOD each): their names and draw calls near and far */
  info(): { chunks: { name: string; near: number; far: number; showing: 'near' | 'far' | 'gone' }[]; calls: number }
}

/** The castle's chunks; the outworks (outworks-visuals.ts) add theirs as they need them. */
const CHUNKS = ['curtain-west', 'gatehouse', 'curtain-east', 'bailey', 'inner']
type ChunkName = string

/** Draw the castle (MASTER_PLAN 10.4): call once per world build on a fortress map. */
export function buildFortress(scene: THREE.Scene, fs: readonly FortFeature[]): FortressLooks {
  const loader = new THREE.TextureLoader()
  const map = loader.load('./textures/japanese_stone_wall_col.jpg')
  map.colorSpace = THREE.SRGBColorSpace
  const normal = loader.load('./textures/japanese_stone_wall_nor.jpg')
  for (const t of [map, normal]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 4
  }
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true })
  const mats: Mats = {
    stone: new THREE.MeshStandardMaterial({ map, normalMap: normal, roughness: 0.92, vertexColors: true }),
    plain: new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.05, vertexColors: true }),
    glow,
    far: new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true }),
  }
  const chunks = new Map<ChunkName, Sink>(CHUNKS.map((n) => [n, new Sink('self')]))
  const ch = (n: ChunkName) => {
    let s = chunks.get(n)
    if (!s) chunks.set(n, (s = new Sink('self')))
    return s
  }
  /** moving parts drawn with a chunk's near level (world coordinates; moved under the chunk's middle) */
  const nearExtra = new Map<ChunkName, THREE.Object3D[]>()
  const breaks = new Map<string, { sink: Sink; chunk: ChunkName }>()
  const breakable = (id: string, chunk: ChunkName, far: boolean) => {
    const sink = new Sink(far ? ch(chunk) : null)
    breaks.set(id, { sink, chunk })
    return sink
  }
  const curtainChunk = (x: number): ChunkName => (x < -20 ? 'curtain-west' : x > 20 ? 'curtain-east' : 'gatehouse')
  // the ward's middle: walls face away from it
  const keepF = fs.find((f) => f.k === 'keep') as Extract<FortFeature, { k: 'keep' }> | undefined
  const cx = keepF ? keepF.x : 0
  const cz = keepF ? keepF.z : 200
  let seed = 1
  let gateFront = 0
  let gateY = 0
  const extra: THREE.Object3D[] = []

  for (const ft of fs) {
    seed += 1.37
    switch (ft.k) {
      case 'wall': {
        // the citadel's two walls only (other walls belong to the outposts' art); by id, never by line number
        if (ft.id !== 'curtain' && ft.id !== 'inner') break
        const inner = ft.id === 'inner'
        for (const sec of ft.sections as WallSection[]) {
          if (sec.kind !== 'normal' && sec.kind !== 'weak') continue
          const mx = (sec.ax + sec.bx) / 2
          const mz = (sec.az + sec.bz) / 2
          // outward: the side of the run away from the keep
          let ox = -(sec.bz - sec.az)
          let oz = sec.bx - sec.ax
          const l = Math.hypot(ox, oz)
          ox /= l
          oz /= l
          if (ox * (mx - cx) + oz * (mz - cz) < 0) {
            ox = -ox
            oz = -oz
          }
          const chunk = inner ? 'inner' : curtainChunk(mx)
          const o: RunOpts = { h: ft.h, th: ft.th, weak: sec.kind === 'weak', seed: seed + mx * 0.1 }
          const sink = o.weak ? breakable(sec.id, chunk, true) : ch(chunk)
          wallRun(sink, sec.ax, sec.az, sec.bx, sec.bz, ox, oz, o)
          if (o.weak) {
            // the marks in a frame at the run's start (walking along u = (oz, -ox))
            const ux = oz
            const uz = -ox
            const [ax, az] = (sec.bx - sec.ax) * ux + (sec.bz - sec.az) * uz < 0 ? [sec.bx, sec.bz] : [sec.ax, sec.az]
            sink.at(frame(ax, heightAt(mx, mz), az, ox, oz))
            weakMarks(sink, Math.hypot(sec.bx - sec.ax, sec.bz - sec.az), o)
          }
        }
        break
      }
      case 'tower':
        if (ft.id.startsWith('inner-')) tower(ch('inner'), ft.x, ft.z, ft.r, ft.h, true, seed)
        else if (ft.id.startsWith('curtain-')) tower(ch(curtainChunk(ft.x)), ft.x, ft.z, ft.r, ft.h, true, seed)
        break
      case 'gatehouse': {
        if (ft.id !== 'gatehouse' && ft.id !== 'inner-gatehouse') break
        const inner = ft.id === 'inner-gatehouse'
        const wall = fs.find((f) => f.k === 'wall' && f.id === (inner ? 'inner' : 'curtain')) as Extract<FortFeature, { k: 'wall' }> | undefined
        const gid = wall?.sections.find((s) => s.kind === 'gate')?.id ?? (inner ? 'inner-gate' : 'gate')
        const chunk: ChunkName = inner ? 'inner' : 'gatehouse'
        const out = { x: 0, z: ft.z < cz ? -1 : 1 }
        const D = gatehouse(ch(chunk), breakable(gid, chunk, false), ft, out, seed)
        if (!inner) {
          gateFront = ft.z + out.z * (D / 2)
          gateY = heightAt(ft.x, ft.z) + ft.gateW * 0.55 + ft.gateW / 2 + 1.5
        }
        break
      }
      case 'building':
        if (ft.kind === 'barracks' || ft.kind === 'stables' || ft.kind === 'armoury') building(ch('bailey'), ft, seed)
        break
      case 'keep':
        keep(ch('inner'), ft)
        break
      case 'throne':
        throne(ch('inner'), breakable('throne', 'inner', false), ft)
        break
      case 'moat':
        extra.push(moatWater(ft))
        break
      default:
        break
    }
  }
  // the drawbridge last: it hangs from the gatehouse's front
  for (const ft of fs) if (ft.k === 'bridge' && Math.abs(ft.z + ft.len / 2 - gateFront) < 6) drawbridge(ch('gatehouse'), ft, gateFront, gateY)
  // the outworks (10.5): trenches, palisades, watch forts, the redoubt, batteries, your camp; then the Long Road's
  // small bases (10.18)
  const kit = {
    ch,
    breakable,
    near: (chunk: ChunkName, o: THREE.Object3D) => {
      ch(chunk)
      const list = nearExtra.get(chunk) ?? []
      list.push(o)
      nearExtra.set(chunk, list)
    },
    always: (o: THREE.Object3D) => {
      extra.push(o)
    },
    mats,
  }
  const blocker = plantBlocker(fs)
  const works = buildOutworks(fs, kit, blocker)
  buildOutposts(fs, kit, blocker)

  // build each chunk: a LOD at its middle, near (three meshes and its breakables) and far (merged + glow)
  const breakables: Record<string, THREE.Object3D> = {}
  const stats: { name: string; near: number; far: number; lod: THREE.LOD }[] = []
  const added: THREE.Object3D[] = []
  const box3 = new THREE.Box3()
  for (const [name, s] of chunks) {
    const parts = [...s.stone, ...s.plain, ...s.glow]
    for (const b of breaks.values()) if (b.chunk === name) parts.push(...b.sink.stone, ...b.sink.plain)
    if (!parts.length) continue
    const works = !CHUNKS.includes(name)
    box3.makeEmpty()
    for (const g of parts) {
      g.computeBoundingBox()
      if (g.boundingBox) box3.union(g.boundingBox)
    }
    const c = box3.getCenter(new THREE.Vector3())
    const lod = new THREE.LOD()
    lod.position.copy(c)
    const near = new THREE.Group()
    let nearCalls = meshesOf(s, mats, c.x, c.y, c.z, near)
    for (const [id, b] of breaks) {
      if (b.chunk !== name) continue
      const grp = new THREE.Group()
      grp.name = id
      nearCalls += meshesOf(b.sink, mats, c.x, c.y, c.z, grp)
      near.add(grp)
      breakables[id] = grp
    }
    for (const o of nearExtra.get(name) ?? []) {
      o.position.sub(c)
      near.add(o)
      o.traverse((m) => {
        if ((m as THREE.Mesh).isMesh) nearCalls++
      })
    }
    const far = new THREE.Group()
    let farCalls = 0
    const fg = merged(s.far, c.x, c.y, c.z)
    if (fg) {
      const m = new THREE.Mesh(fg, mats.far)
      m.castShadow = true
      m.receiveShadow = true
      far.add(m)
      farCalls++
    }
    const fgl = merged(s.farGlow, c.x, c.y, c.z)
    if (fgl) {
      far.add(new THREE.Mesh(fgl, glow))
      farCalls++
    }
    lod.addLevel(near, 0, 0.04)
    lod.addLevel(far, FORT_ART.far, 0.04)
    // the outworks are low: past `cull` m they are not drawn at all (the road's bases a little further)
    if (works) lod.addLevel(new THREE.Group(), c.z < FORT_ART.roadZ ? FORT_ART.roadCull : FORT_ART.cull, 0.04)
    lod.name = `fortress-${name}`
    stats.push({ name, near: nearCalls, far: farCalls, lod })
    added.push(lod)
  }
  added.push(...extra)
  // the glow breathes a little (braziers, the Throne): one colour change a frame, no shader change
  let lastT = -1
  const breathe = () => {
    const t = performance.now() / 1000
    if (t === lastT) return
    lastT = t
    glow.color.setScalar(0.9 + 0.06 * Math.sin(t * 2.3) + 0.04 * Math.sin(t * 7.1 + 1.3))
  }
  for (const st of stats) {
    st.lod.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh && mesh.material === glow) mesh.onBeforeRender = breathe
    })
  }
  for (const o of added) {
    o.userData.onTerrain = true
    scene.add(o)
  }
  return {
    breakables,
    fire: works.fire,
    info() {
      const lv = ['near', 'far', 'gone'] as const
      const chunksOut = stats.map((s) => ({ name: s.name, near: s.near, far: s.far, showing: lv[s.lod.getCurrentLevel()] ?? 'gone' }))
      return { chunks: chunksOut, calls: chunksOut.reduce((n, c) => n + (c.showing === 'near' ? c.near : c.showing === 'far' ? c.far : 0), 0) + extra.length }
    },
  }
}

/**
 * Where nothing grows on a fortress map (nature.ts asks before placing a tree, bush or rock): anywhere north of the
 * moat's outer lip (the castle, the bailey, the rock, the cliffs), on every feature's footprint, in and beside the
 * trenches, along the palisades and on the crossings.
 */
export function plantBlocker(fs: readonly FortFeature[]): (x: number, z: number, pad: number) => boolean {
  const base = featureBlocker(fs)
  // the Long Road's paddies and farmyards (10.18 detail) are kept clear too
  const plots = valleyPlots(fs, (x, z, pad) => !base(x, z, pad))
  if (!plots.length) return base
  return (x, z, pad) => base(x, z, pad) || plots.some((p) => Math.abs(x - p.x) < p.hx + pad * 0.3 + 1 && Math.abs(z - p.z) < p.hz + pad * 0.3 + 1)
}

/** `plantBlocker` without the valley's plots: the features alone. */
export function featureBlocker(fs: readonly FortFeature[]): (x: number, z: number, pad: number) => boolean {
  const segs: { ax: number; az: number; bx: number; bz: number; r: number }[] = []
  const circles: { x: number; z: number; r: number }[] = []
  let north = Infinity
  for (const f of fs) {
    if (f.k === 'trench' || f.k === 'moat' || f.k === 'palisade') {
      const r = f.k === 'palisade' ? 2.5 : f.w / 2 + 2
      for (let i = 0; i + 1 < f.pts.length; i++) segs.push({ ax: f.pts[i].x, az: f.pts[i].z, bx: f.pts[i + 1].x, bz: f.pts[i + 1].z, r })
      if (f.k === 'moat') for (const p of f.pts) north = Math.min(north, p.z - f.w / 2 - 2)
    } else if (f.k === 'crossing' || f.k === 'bridge') {
      circles.push({ x: f.x, z: f.z, r: Math.hypot(f.w, f.len) / 2 + 1 })
    } else {
      const fp = footprint(f)
      if (fp) circles.push(fp)
    }
  }
  return (x, z, pad) => {
    if (z > north) return true
    for (const c of circles) if (Math.hypot(x - c.x, z - c.z) < c.r + pad * 0.5 + 2) return true
    for (const s of segs) {
      const abx = s.bx - s.ax
      const abz = s.bz - s.az
      const t = Math.max(0, Math.min(1, ((x - s.ax) * abx + (z - s.az) * abz) / (abx * abx + abz * abz || 1)))
      if (Math.hypot(x - (s.ax + abx * t), z - (s.az + abz * t)) < s.r + pad * 0.3) return true
    }
    return false
  }
}
