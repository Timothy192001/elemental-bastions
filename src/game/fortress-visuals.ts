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
import { footprint, lineCircles, rectCircles, type Circle, type FortFeature, type WallSection } from './fortress.ts'
import { heightAt, naturalHeight, surfaceAt } from './terrain.ts'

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
  /** past this many metres a chunk draws only its big parts (bounding radius at least `vfarMin` m), no shadows */
  vfar: 320,
  vfarMin: 1.5,
  /** the road's chunks switch to their far level sooner: the small bases, and the wayside's lanterns and carts */
  roadFar: 110,
  wayFar: 80,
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
/** Ground under a part: never below the drawn ground (2 m triangles) nor the true height. */
const gy = (x: number, z: number) => Math.max(heightAt(x, z), surfaceAt(x, z))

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
// Detail pass (Tim 13 Dec: "realistic ... down to the minor detail"): weathered stone. Each stone vertex keeps
// the ground's height under it (`aGround`), so the shader knows how high above its footing each pixel is:
// grime and damp darken the foot, rain streaks run down from the tops, moss and lichen sit on ledges and the
// lowest courses, and the edges of each block catch a little dust. Cool and dark, to suit the Hollow.
export const STONE_WEATHER = {
  /** darker footing: how much, and how high (m) */
  grime: 0.5,
  grimeH: 3.2,
  /** rain streaks down the faces */
  streak: 0.38,
  /** moss on faces that look up, and on the lowest band */
  mossUp: 0.75,
  mossLow: 0.7,
  moss: [0.2, 0.27, 0.1] as const,
  /** pale lichen patches high up */
  lichen: 0.32,
}
const GROUND_CELL = 0.5
const groundCache = new Map<number, number>()
function groundAtCached(x: number, z: number): number {
  const ix = Math.round(x / GROUND_CELL)
  const iz = Math.round(z / GROUND_CELL)
  const key = ix * 100003 + iz
  let h = groundCache.get(key)
  if (h === undefined) {
    h = heightAt(ix * GROUND_CELL, iz * GROUND_CELL)
    groundCache.set(key, h)
  }
  return h
}
/** `aGround`: the ground's height under each vertex (world coordinates). */
function groundUnder(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute
  const a = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) a[i] = groundAtCached(pos.getX(i), pos.getZ(i))
  g.setAttribute('aGround', new THREE.BufferAttribute(a, 1))
}

/** The weathering on the castle's textured stone (chained after any earlier patch; own program key). */
export function weatherFortStone(mat: THREE.MeshStandardMaterial): void {
  const w = STONE_WEATHER
  const f = (v: number) => v.toFixed(3)
  const prev = mat.onBeforeCompile
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGround;\nvarying vec3 vFsW;\nvarying float vFsH;\nvarying float vFsUp;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFsW = (modelMatrix * vec4(position, 1.0)).xyz;
        vFsH = vFsW.y - aGround;
        vFsUp = normalize(mat3(modelMatrix) * normal).y;`,
      )
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vFsW;
        varying float vFsH;
        varying float vFsUp;
        float fsH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float fsN(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(fsH(i), fsH(i + vec2(1.0, 0.0)), f.x), mix(fsH(i + vec2(0.0, 1.0)), fsH(i + vec2(1.0, 1.0)), f.x), f.y);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float along = vFsW.x + vFsW.z;
          // streaks: thin vertical runs, broken up lower down
          float st = fsN(vec2(along * 2.6, vFsW.y * 0.25)) * 0.7 + fsN(vec2(along * 7.0, vFsW.y * 0.6)) * 0.3;
          float blot = fsN(vec2(along * 0.45, vFsW.y * 0.45)) * 0.6 + fsN(vec2(along * 0.9, vFsW.y * 0.9)) * 0.4;
          float low = 1.0 - smoothstep(0.0, ${f(w.grimeH)}, vFsH);
          float dark = ${f(w.grime)} * low * (0.6 + 0.4 * blot) + ${f(w.streak)} * smoothstep(0.58, 0.9, st) * smoothstep(0.2, 2.0, vFsH);
          float moss = ${f(w.mossUp)} * smoothstep(0.55, 0.9, vFsUp) * smoothstep(0.35, 0.7, blot)
            + ${f(w.mossLow)} * (1.0 - smoothstep(0.2, 1.4, vFsH)) * smoothstep(0.25, 0.55, blot);
          float lichen = ${f(w.lichen)} * smoothstep(2.0, 6.0, vFsH) * smoothstep(0.68, 0.84, (fsN(vec2(along * 1.4, vFsW.y * 1.4)) * 0.7 + fsN(vec2(along * 4.1, vFsW.y * 4.1)) * 0.3));
          diffuseColor.rgb *= 1.0 - min(0.8, dark);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${w.moss.map(f).join(', ')}), min(0.85, moss));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.64, 0.58), lichen);
        }`,
      )
  }
  const key = mat.customProgramCacheKey.bind(mat)
  mat.customProgramCacheKey = () => key() + '|fort-weather'
}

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
    if (kind === 'stone') groundUnder(ng)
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

/** Draws a breakable part once per break stage (0 now, 1-3 later): `draw(sink, stage)`. */
export type Stager = (draw: (s: Sink, st: number) => void) => void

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
  // the stone's ground heights (weatherFortStone), when every part has them
  if (list.every((g) => g.getAttribute('aGround'))) {
    const arr = new Float32Array(n)
    let o = 0
    for (const g of list) {
      const a = g.getAttribute('aGround') as THREE.BufferAttribute
      arr.set(a.array as Float32Array, o)
      o += a.count
    }
    out.setAttribute('aGround', new THREE.BufferAttribute(arr, 1))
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
  /** a weak section's break stage (10.9): from 2 the top is bitten out, at 3 it is down to stumps */
  ruin?: number
}

/** How much of a ruined run stands at `t` (0..1 along it), as a share of its walk height: 1 = whole. */
function ruinTop(o: RunOpts, t: number): number {
  const st = o.ruin ?? 0
  const j = (hash(o.seed * 5.3 + t * 17) - 0.5) * 0.12
  if (st === 2) return Math.min(1, 1 - 0.48 * Math.exp(-(((t - 0.5) / 0.2) ** 2)) + j)
  // a V down to the ground: the middle third gone, the sides stepping down to it
  if (st >= 3) return Math.max(0.03, Math.min(1, (Math.abs(t - 0.5) - 0.07) * 2.4 + j))
  return 1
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
  // a ruined run in finer pieces, each standing to its own height
  const n = (o.ruin ?? 0) >= 2 ? Math.max(8, Math.ceil(len / 1.6)) : Math.max(1, Math.ceil(len / FORT_ART.piece))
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
    const f = ruinTop(o, (i + 0.5) / n)
    if (f < 0.97) {
      ruinPiece(s, L, th, Math.max(0.5, walk * f), bury, col, o.seed + i * 7.1)
      continue
    }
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

/** A broken wall piece `L` long standing `H` m: batter and body cut off, a jagged top of loose blocks. */
function ruinPiece(s: Sink, L: number, th: number, H: number, bury: number, col: number, seed: number): void {
  const r = (k: number) => hash(seed * 2.9 + k * 0.613)
  const hb = Math.min(6, H)
  const depth = H > 6 ? th : th + 3 - (3 * hb) / 6
  s.add('stone', taper(L, th + 3, L, depth, hb + bury).translate(L / 2, (hb - bury) / 2, 0), col)
  if (H > 6) {
    s.add('stone', bx(L, H - 6, th).translate(L / 2, 6 + (H - 6) / 2, 0), col)
    if (H > 6.5) s.add('plain', new THREE.BoxGeometry(L, 0.35, th + 0.4).translate(L / 2, 6, 0), LOOK.boneDim)
  }
  // the broken top: blocks half sunk into the break, some tipped
  for (let k = 0; k < 4; k++) {
    const w = 0.7 + r(k) * 1.3
    const hh = 0.4 + r(k + 10) * 1.0
    const d = depth * (0.3 + r(k + 20) * 0.45)
    const g = bx(w, hh, d)
    g.rotateZ((r(k + 30) - 0.5) * 0.7)
    g.rotateY((r(k + 40) - 0.5) * 0.5)
    g.translate(w / 2 + r(k + 50) * Math.max(0.1, L - w), H + hh * 0.25, (r(k + 60) - 0.5) * (depth - d))
    s.add('stone', g, k === 3 ? LOOK.rubble : col)
  }
}

/** A rubble heap across a breach (local frame of the run's start, `fm` its matrix; ground `y0` there). */
function breachHeap(s: Sink, fm: THREE.Matrix4, y0: number, len: number, th: number, seed: number): void {
  const r = (k: number) => hash(seed * 4.1 + k * 0.377)
  const nx = 16
  const nz = 18
  const xc = len / 2
  const hx = len / 2 + 2.5
  const zo = th / 2 + 10
  const zi = th / 2 + 7.5
  const H = 1.6
  const g = new THREE.PlaneGeometry(1, 1, nx, nz)
  const pos = g.getAttribute('position') as THREE.BufferAttribute
  const v3 = new THREE.Vector3()
  const heap = (x: number, z: number) => {
    const u = Math.min(1, Math.abs(x - xc) / hx)
    const v = Math.min(1, z > 0 ? z / zo : -z / zi)
    // a low saddle where the way through is, piled high against the stumps, thinning out away from the wall
    const ridge = (0.42 + 0.95 * u * u) * (1 - u ** 4)
    // a rounded foot: the corners fall away
    const e = Math.min(1, Math.hypot(v, Math.max(0, u - 0.5) / 0.5))
    return H * ridge * (1 - e) ** 1.3
  }
  for (let i = 0; i < pos.count; i++) {
    // plane x, y -> run x, inward z (so the faces stay up)
    const x = xc + pos.getX(i) * hx * 2
    const z = pos.getY(i) < 0 ? -pos.getY(i) * 2 * zo : -pos.getY(i) * 2 * zi
    v3.set(x, 0, z).applyMatrix4(fm)
    const ground = gy(v3.x, v3.z) - y0
    const lump = (hash(seed + x * 1.7 + z * 3.1) - 0.5) * 0.35 * (heap(x, z) > 0.05 ? 1 : 0)
    pos.setXYZ(i, x, ground + heap(x, z) + lump - 0.12, z)
  }
  g.computeVertexNormals()
  s.add('stone', g, LOOK.rubble)
  // blocks strewn over it, big ones near the wall
  for (let k = 0; k < 34; k++) {
    const z = (r(k) - 0.4) * (zo + zi) * 0.9
    const x = xc + (r(k + 100) - 0.5) * hx * 1.8
    const sz = (0.4 + r(k + 200) * 1.1) * (Math.abs(z) < th ? 1.4 : 1)
    const b = bx(sz, sz * 0.6, sz * 0.85)
    b.rotateY(r(k + 300) * 3)
    b.rotateX((r(k + 400) - 0.5) * 0.8)
    v3.set(x, 0, z).applyMatrix4(fm)
    b.translate(x, gy(v3.x, v3.z) - y0 + heap(x, z) + sz * 0.15, z)
    s.add('stone', b, k % 3 === 0 ? LOOK.rubble : pick(LOOK.stone, k + seed), k < 12)
  }
}

/**
 * The weak section's marks on its outer face (local frame `fm` of the run's start, ground `y0` there): patches,
 * cracks, rubble, shoring; more of each with its break stage (`o.ruin`), at 3 the rubble heap across the breach.
 */
function weakMarks(s: Sink, len: number, o: RunOpts, fm: THREE.Matrix4, y0: number): void {
  const { h, th } = o
  const walk = h - 1.2
  const st = o.ruin ?? 0
  const r = (n: number) => hash(o.seed * 7.7 + n + st * 0.01)
  const top = (x: number) => walk * ruinTop(o, x / len)
  // newer, browner stone patched into the face
  for (let i = 0; i < 7; i++) {
    const w = 1.4 + r(i) * 1.8
    const hh = 1 + r(i + 20) * 1.3
    const x = 1.5 + r(i + 40) * (len - 3)
    const y = 6.8 + r(i + 60) * (walk - 9)
    if (y + hh / 2 > Math.min(top(x - w / 2), top(x), top(x + w / 2)) - 0.6) continue
    s.add('stone', bx(w, hh, 0.2).translate(x, y, th / 2 + 0.06), LOOK.patch, false)
  }
  // cracks: jagged lines down from the parapet (or the break), a few faintly glowing; more as it is hit
  for (let c = 0; c < [5, 9, 9, 4][st]; c++) {
    let x = 2 + r(c + 80) * (len - 4)
    let y = Math.min(walk, top(x)) - 0.4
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
  // fallen stones at its foot (outside, and inside once it is coming down)
  const v3 = new THREE.Vector3()
  const outN = [12, 24, 40, 18][st]
  const inN = [0, 4, 14, 10][st]
  for (let i = 0; i < outN + inN; i++) {
    const inside = i >= outN
    const sz = (0.5 + r(i + 100) * 0.9) * (st >= 2 && i % 4 === 0 ? 1.6 : 1)
    const g = bx(sz, sz * 0.7, sz * 0.9)
    g.rotateY(r(i + 110) * 3)
    g.rotateX((r(i + 120) - 0.5) * 0.6)
    const x = r(i + 130) * len
    const z = inside ? -th / 2 - 1.5 - r(i + 140) * 3.5 : th / 2 + 2.2 + r(i + 140) * (2.2 + st * 1.5)
    v3.set(x, 0, z).applyMatrix4(fm)
    g.translate(x, gy(v3.x, v3.z) - y0 + sz * 0.3, z)
    s.add('stone', g, LOOK.rubble, false)
  }
  // timber props shoring it up from inside; at 3 knocked flat
  for (let i = 0; i < 3; i++) {
    const x = len * (0.22 + i * 0.28)
    const col = pick(LOOK.wood, i + o.seed)
    if (st >= 3 || (st === 2 && i === 1)) {
      const x1 = x + (r(i + 500) - 0.5) * 3
      s.add('plain', rod(x, 0.2, -th / 2 - 4.5, x1, 0.25, -th / 2 - 4.5 - 7, 0.2, 5), col, false)
    } else s.add('plain', rod(x, 0, -th / 2 - 4.5, x, 8.5, -th / 2 - 0.1, 0.2, 5), col, false)
    s.add('plain', new THREE.BoxGeometry(0.5, 0.3, 1.4).translate(x, 0.1, -th / 2 - 4.5), pick(LOOK.wood, i + 3), false)
  }
  if (st >= 3) breachHeap(s, fm, y0, len, th, o.seed)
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
function gatehouse(s: Sink, gate: Stager, ft: Extract<FortFeature, { k: 'gatehouse' }>, out: { x: number; z: number }, seed: number): number {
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
  // the gate: portcullis down in front, the plank gate behind it, both cut to the arch; once per break stage
  gate((sk, st) => gateStage(sk, m, W, D, spring, crown, seed, st))
  return D
}

/** A plank's broken end: a few jagged splinters along the top of a `w` x `d` board (local: the break at y 0). */
function splinters(s: Sink, w: number, d: number, col: number, seed: number, down = false): void {
  const n = 2 + Math.floor(hash(seed) * 2)
  for (let i = 0; i < n; i++) {
    const hh = 0.18 + hash(seed * 3 + i) * 0.5
    const g = new THREE.ConeGeometry(w / (n * 1.6), hh, 3)
    g.scale(1, 1, (d / (w / n)) * 0.9)
    if (down) g.rotateX(Math.PI)
    g.rotateZ((hash(seed * 5 + i) - 0.5) * 0.5)
    g.translate(-w / 2 + (w / n) * (i + 0.5), (down ? -hh : hh) / 2, 0)
    s.add('plain', g, col, false)
  }
}

/** Wreckage on the ground in the gate's frame: planks, bars and bits, `n` of them between z0 and z1. */
function gateWreck(s: Sink, W: number, z0: number, z1: number, n: number, seed: number, bars: number): void {
  const r = (k: number) => hash(seed * 1.9 + k * 0.731)
  for (let i = 0; i < n; i++) {
    const len = i < n / 3 ? 1.6 + r(i) * 2.6 : 0.25 + r(i) * 0.7
    const g = new THREE.BoxGeometry(len < 1 ? 0.08 + r(i + 9) * 0.1 : 0.48, len < 1 ? 0.05 : 0.22, len)
    g.rotateX((r(i + 3) - 0.5) * 0.5)
    g.rotateY(r(i + 5) * Math.PI)
    g.translate((r(i + 7) - 0.5) * W * 1.3, 0.12 + (i < n / 3 ? r(i + 11) * 0.3 : 0), z0 + r(i + 13) * (z1 - z0))
    s.add('plain', g, pick(LOOK.wood, i + seed), false)
  }
  for (let i = 0; i < bars; i++) {
    const x0 = (r(i + 40) - 0.5) * W
    const z = z0 + r(i + 41) * (z1 - z0)
    const len = 1.5 + r(i + 42) * 3
    const a = r(i + 43) * Math.PI
    // a bar bent in the middle
    const mx = x0 + Math.cos(a) * len * 0.5
    const mz = z + Math.sin(a) * len * 0.5
    const b = a + (r(i + 44) - 0.5) * 1.2
    s.add('plain', rod(x0, 0.1, z, mx, 0.25, mz, 0.09, 5), LOOK.iron, false)
    s.add('plain', rod(mx, 0.25, mz, mx + Math.cos(b) * len * 0.5, 0.1, mz + Math.sin(b) * len * 0.5, 0.09, 5), LOOK.iron, false)
  }
}

/**
 * The gate in its frame `m` at break stage `st` (10.9): 0 whole; 1 holes knocked through the planks and the
 * portcullis's middle bars bowed in, its crossbars buckled, one bar knocked out; 2 the middle smashed, the
 * portcullis's bars torn from below and bent out; 3 broken: stubs at the edges and hanging from the arch, the rest
 * on the ground. (Chat A, 13 Dec: from the drawbridge stages 1-2 read as whole while the portcullis hid the planks,
 * so the damage now shows on the portcullis itself.)
 */
function gateStage(gate: Sink, m: THREE.Matrix4, W: number, D: number, spring: number, crown: number, seed: number, st: number): void {
  gate.at(m)
  const r = (k: number) => hash(seed * 3.7 + st * 11.3 + k * 0.917)
  const archY = (x: number) => spring + Math.sqrt(Math.max(0, (W / 2) ** 2 - x * x))
  const pz = D / 2 - 1.0
  const gz = D / 2 - 2.6
  // the middle share torn out (portcullis and planks): none, none, 40%, nearly all
  const torn = [0, 0, 0.6, 0.86][st]
  // stage 1: how far the middle bars are bowed in by the ram (m at the middle bar), and how wide the dent is
  const bowW = (W / 2) * 0.45
  const bowAt = (x: number) => (st === 1 && Math.abs(x) < bowW ? 0.25 + Math.cos((x / bowW) * Math.PI * 0.5) * 0.6 : 0)
  const dentY = 2.1
  // the portcullis
  let bi = 0
  for (let x = -W / 2 + 0.35; x < W / 2; x += 0.7) {
    bi++
    const y = archY(x)
    let y0 = 0
    if (Math.abs(x) < (W / 2) * torn) y0 = st === 3 ? y - 0.5 - r(bi) * 1.8 : 2.0 + r(bi) * 2.6
    const bow = bowAt(x)
    // stage 1: one bar near the middle knocked clean out
    if (st === 1 && Math.abs(x) < 0.4) continue
    if (bow > 0.05) {
      // pried apart and bowed in at the dent (a hole you can see from the front), the foot knocked loose
      const side = x < 0 ? -1 : 1
      const kx = x + side * bow * 0.9
      const kz = pz - bow * 0.7
      const ky = dentY + (r(bi) - 0.5) * 0.5
      gate.add('plain', rod(x + side * bow * 0.3, 0.15, pz - bow * 0.3, kx, ky, kz, 0.09, 5), LOOK.iron, false)
      gate.add('plain', rod(kx, ky, kz, x, y, pz, 0.09, 5), LOOK.iron, false)
    } else if (y0 <= 0) {
      gate.add('plain', cyl(0.09, 0.09, y, 5).translate(x, y / 2, pz), LOOK.iron, false)
      gate.add('plain', new THREE.ConeGeometry(0.13, 0.4, 5).rotateX(Math.PI).translate(x, -0.05, pz), LOOK.iron, false)
    } else {
      gate.add('plain', cyl(0.09, 0.09, y - y0, 5).translate(x, (y + y0) / 2, pz), LOOK.iron, false)
      // the torn end bent out towards the attackers
      const bl = 0.7 + r(bi + 50) * 1.2
      gate.add('plain', rod(x, y0, pz, x + (r(bi + 60) - 0.5) * 0.9, y0 - bl * 0.6, pz + bl * 0.8, 0.08, 5), LOOK.iron, false)
    }
  }
  for (let y = 0.9; y < crown - 0.3; y += 1.2) {
    const hw = y <= spring ? W / 2 : Math.sqrt(Math.max(0, (W / 2) ** 2 - (y - spring) ** 2))
    const gap = st === 3 ? (y > crown - 2.2 ? 0 : hw) : st === 2 && y < 4.8 ? (W / 2) * torn : 0
    if (st === 1 && Math.abs(y - dentY) < 1.4) {
      // a crossbar near the dent: buckled in with the bars, in three pieces (sides straight, the middle pushed in)
      const d = Math.max(0, 1 - Math.abs(y - dentY) / 1.4)
      const zIn = pz - 0.75 * d
      // snapped in the middle: each half bent in and down, the ends hanging apart
      gate.add('plain', rod(-hw, y, pz, -bowW * 0.5, y - 0.1 * d, pz - 0.1 * d, 0.075, 4), LOOK.iron, false)
      gate.add('plain', rod(-bowW * 0.5, y - 0.1 * d, pz - 0.1 * d, -0.35, y - 0.9 * d, zIn, 0.075, 4), LOOK.iron, false)
      gate.add('plain', rod(0.35, y + 0.4 * d, zIn, bowW * 0.5, y + 0.1 * d, pz - 0.1 * d, 0.075, 4), LOOK.iron, false)
      gate.add('plain', rod(bowW * 0.5, y + 0.1 * d, pz - 0.1 * d, hw, y, pz, 0.075, 4), LOOK.iron, false)
    } else if (gap <= 0) gate.add('plain', new THREE.BoxGeometry(hw * 2, 0.15, 0.15).translate(0, y, pz), LOOK.iron, false)
    else if (gap < hw - 0.3) {
      for (const side of [-1, 1]) gate.add('plain', new THREE.BoxGeometry(hw - gap, 0.15, 0.15).translate((side * (hw + gap)) / 2, y, pz), LOOK.iron, false)
    }
  }
  // the plank gate
  const np = Math.round(W / 0.55)
  const pw = W / np - 0.04
  for (let i = 0; i < np; i++) {
    const x = -W / 2 + (W / np) * (i + 0.5)
    const y = archY(Math.abs(x) + W / np / 2 > W / 2 ? W / 2 - 0.01 : Math.abs(x) + W / np / 2)
    const col = pick(LOOK.wood, i + seed)
    const mid = Math.abs(x) < (W / 2) * torn
    // a hole: the plank stops at `lo` and starts again at `hi` (hi >= y: gone above lo)
    let lo = y
    let hi = y
    if (st === 3) {
      lo = mid ? 0.2 + r(i) * 0.9 : y * (0.35 + r(i) * 0.4)
      hi = mid ? (r(i + 30) < 0.5 ? y : y - 0.4 - r(i + 31) * 1.2) : y
    } else if (st === 2 && mid) {
      lo = 0.3 + r(i) * 1.2
      hi = y - 0.6 - r(i + 31) * 1.8
    } else if (st >= 1 && r(i + 70) < (st === 1 ? 0.28 : 0.45)) {
      lo = 1.0 + r(i) * 2.2
      hi = lo + 0.7 + r(i + 31) * 1.2
    }
    if (hi <= lo + 0.2) {
      gate.add('plain', new THREE.BoxGeometry(pw, y, 0.3).translate(x, y / 2, gz), col, false)
      continue
    }
    if (lo > 0.05) {
      gate.add('plain', new THREE.BoxGeometry(pw, lo, 0.3).translate(x, lo / 2, gz), col, false)
      gate.at(m.clone().multiply(new THREE.Matrix4().makeTranslation(x, lo, gz)))
      splinters(gate, pw, 0.3, col, seed + i * 7 + st)
      gate.at(m)
    }
    if (hi < y - 0.05) {
      gate.add('plain', new THREE.BoxGeometry(pw, y - hi, 0.3).translate(x, (y + hi) / 2, gz), col, false)
      gate.at(m.clone().multiply(new THREE.Matrix4().makeTranslation(x, hi, gz)))
      splinters(gate, pw, 0.3, col, seed + i * 5 + st, true)
      gate.at(m)
    }
  }
  // iron bands across the planks: broken through where the middle is torn out
  for (const y of [1.2, spring * 0.5 + 0.6, spring - 0.4]) {
    const gap = st === 3 ? (W / 2) * 0.8 : st === 2 ? (W / 2) * torn : 0
    if (gap <= 0) gate.add('plain', new THREE.BoxGeometry(W, 0.24, 0.38).translate(0, y, gz), LOOK.iron, false)
    else for (const side of [-1, 1]) gate.add('plain', new THREE.BoxGeometry(W / 2 - gap, 0.24, 0.38).translate((side * (W / 2 + gap)) / 2, y, gz), LOOK.iron, false)
  }
  if (st < 2) gate.add('plain', new THREE.BoxGeometry(0.1, crown, 0.36).translate(0, crown / 2, gz), LOOK.slit, false)
  // splinters and wreckage on the ground, both sides of the gate
  if (st >= 1) gateWreck(gate, W, gz - 3.5, pz + 4, [0, 8, 22, 40][st], seed + st, [0, 0, 2, 6][st])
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
function throne(s: Sink, seat: Stager, ft: Extract<FortFeature, { k: 'throne' }>): void {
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
  seat((sk, st) => seatStage(sk, m, T, st))
}

/**
 * The Hollow Throne's seat at break stage `st` (10.9): 0 whole; 1 cracks of light in its back; 2 the back split and
 * leaning, spikes snapped off; 3 shattered: the back fallen behind the seat, the crown scattered, the ring broken.
 */
function seatStage(seat: Sink, m: THREE.Matrix4, T: number, st: number): void {
  seat.at(m)
  const iron = LOOK.iron
  const r = (k: number) => hash(st * 13.1 + k * 0.71)
  seat.add('plain', new THREE.BoxGeometry(2.7, 1.0, 2.2).translate(0, T + 0.5, 0), iron)
  // the back and its crown, tipped back about its foot by `tip`
  const tip = [0, 0, 0.16, 1.32][st]
  const back = m.clone().multiply(new THREE.Matrix4().makeTranslation(0, T + 1, -1.0)).multiply(new THREE.Matrix4().makeRotationX(-tip))
  seat.at(back)
  if (st < 3) seat.add('plain', new THREE.BoxGeometry(2.9, 5.4, 0.5).translate(0, 2.7, 0), 0x1e1d22)
  else {
    // in two pieces: the lower half fallen, the top broken off beside it
    seat.add('plain', new THREE.BoxGeometry(2.9, 3.0, 0.5).translate(0, 1.5, 0), 0x1e1d22)
    seat.at(m.clone().multiply(new THREE.Matrix4().makeTranslation(1.4, T + 0.3, -4.9)).multiply(new THREE.Matrix4().makeRotationY(0.6)))
    seat.add('plain', new THREE.BoxGeometry(2.9, 0.5, 2.4).translate(0, 0, 0), 0x1e1d22)
    seat.at(back)
  }
  // cracks of violet light up the back
  if (st >= 1 && st < 3) {
    for (let c = 0; c < 2 + st * 2; c++) {
      let x = (r(c) - 0.5) * 2.2
      let y = 0.3
      for (let k = 0; k < 5; k++) {
        const len = 0.5 + r(c * 7 + k) * 0.7
        const a = (r(c * 9 + k) - 0.5) * 1.1
        const g = new THREE.BoxGeometry(0.07, len, 0.04).translate(0, len / 2, 0).rotateZ(a).translate(x, y, 0.27)
        seat.add('glow', g, LOOK.glow, false, 1.6 + st * 0.4)
        x -= Math.sin(a) * len
        y += Math.cos(a) * len
      }
    }
  }
  // the crown of iron spikes, the tallest in the middle; snapped ones lie on the plinth
  for (let i = 0; i < 7; i++) {
    const x = -1.35 + i * 0.45
    const hh = 0.9 + (3 - Math.abs(i - 3)) * 0.45
    const snapped = st >= 3 ? r(i + 40) < 0.7 : st === 2 && r(i + 40) < 0.35
    if (st >= 3 && snapped) continue
    if (snapped) {
      seat.at(m)
      seat.add('plain', new THREE.ConeGeometry(0.16, hh, 5).rotateZ(Math.PI / 2).translate((r(i + 50) - 0.5) * 5, T + 0.16, 1.2 + r(i + 60) * 2), iron, false)
      seat.at(back)
      seat.add('plain', new THREE.CylinderGeometry(0.12, 0.16, 0.25, 5).translate(x, 5.4 + 0.12, 0), iron, false)
      continue
    }
    seat.add('plain', new THREE.ConeGeometry(0.16, hh, 5).translate(x, 5.4 + hh / 2, 0), iron)
  }
  if (st >= 3) {
    seat.at(m)
    for (let i = 0; i < 6; i++) {
      const hh = 0.9 + r(i + 70) * 0.9
      seat.add('plain', new THREE.ConeGeometry(0.16, hh, 5).rotateZ(Math.PI / 2).rotateY(r(i + 80) * 6).translate((r(i + 90) - 0.5) * 6, T + 0.16, (r(i + 95) - 0.5) * 6), iron, false)
    }
    seat.at(back)
  }
  // the Hollow: a violet ring with nothing in it, in front of the seat's back; broken at 3 (an arc fallen before the seat)
  if (st < 3) {
    seat.add('glow', new THREE.TorusGeometry(1.15, 0.12, 8, 40).translate(0, 3.3, 0.32), LOOK.flame, true, 2.4 - st * 0.3)
    seat.add('glow', new THREE.TorusGeometry(0.8, 0.04, 6, 32).translate(0, 3.3, 0.34), LOOK.glow, false, 1.6)
  } else {
    seat.at(m)
    seat.add('glow', new THREE.TorusGeometry(1.15, 0.12, 8, 24, Math.PI * 0.9).rotateX(-Math.PI / 2).translate(0.4, T + 0.15, 1.6), LOOK.flame, true, 1.0)
    seat.add('plain', new THREE.TorusGeometry(1.15, 0.12, 8, 16, Math.PI * 0.6).rotateX(-Math.PI / 2).rotateY(2.4).translate(-1.2, T + 0.15, 0.8), 0x3a3340, false)
  }
  // the arms
  seat.at(m)
  for (const side of [-1, 1]) {
    const gone = st >= 3 && side === 1
    if (!gone) {
      seat.add('plain', new THREE.BoxGeometry(0.45, 0.85, 2.1).translate(side * 1.3, T + 1.42, 0.05), iron)
      seat.add('plain', new THREE.BoxGeometry(0.55, 0.12, 2.2).translate(side * 1.3, T + 1.9, 0.05), LOOK.boneDim)
    } else seat.add('plain', new THREE.BoxGeometry(0.45, 0.85, 2.1).rotateZ(1.4).translate(side * 2.6, T + 0.25, 0.6), iron)
  }
  // the side posts go with the back
  seat.at(back)
  for (const side of [-1, 1]) {
    if (st >= 3) continue
    const g = new THREE.BoxGeometry(0.5, 4.6, 0.6)
    g.rotateZ(side * -0.12)
    g.translate(side * 1.6, 2.3, 0.05)
    seat.add('plain', g, iron)
    seat.add('glow', new THREE.BoxGeometry(0.08, 4.4, 0.06).translate(side * 1.32, 2.4, 0.28), LOOK.glow, true, 1.8 - st * 0.4)
  }

}

/** The drawbridge at world (x, z) along z: planks, side beams, chains up to the gatehouse front. */
function drawbridge(s: Sink, ft: Extract<FortFeature, { k: 'bridge' }>, gateFront: number, gateY: number): void {
  s.world()
  const z0 = ft.z - ft.len / 2
  const z1 = ft.z + ft.len / 2
  let n = 0
  for (let z = z0 + 0.3; z < z1; z += 0.6) {
    // flush with the ground you walk on (its top 0.06 m up), so feet stand on the planks, not in them
    const y = heightAt(ft.x, z) - 0.03
    const g = new THREE.BoxGeometry(ft.w, 0.18, 0.56)
    g.rotateY((hash(n) - 0.5) * 0.02)
    s.add('plain', g.translate(ft.x, y, z), pick(LOOK.wood, n++))
  }
  const yA = heightAt(ft.x, z0) + 0.02
  const yB = heightAt(ft.x, z1) + 0.02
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
  /**
   * Show a breakable part's damage (10.9): `share` of its health lost, 0..1 (1 = broken). Gates splinter, weak
   * sections crumble into a rubble ramp, palisade runs break and burn, the Throne shatters; stages from `breakStage`.
   * Returns the stage now shown, or -1 for an unknown id. Cheap to call every frame (only a change does work).
   */
  setBreak(id: string, share: number): number
  /** every breakable id */
  breakIds(): string[]
  /** stages 1-3 are built after load, one at a time while the page is idle: true once all are */
  breaksReady(): boolean
  /** swing a battery's catapult arm (10.5; 'battery-west' / 'battery-east'): false if there is none */
  fire(id: string): boolean
  /** solid props the art drew (yard stores, farmhouses, carts, fences, stakes): circles for the colliders */
  solids: Circle[]
  /** chunks (one LOD each): their names and draw calls near and far */
  info(): { slowestStageMs: number; chunks: { name: string; near: number; far: number; nearTris: number; farTris: number; showing: 'near' | 'far' | 'vfar' | 'gone' }[]; calls: number }
}

// Solid props (Tim, 13 Dec: "make me not be able to walk through it"): the base art says where its yard stores,
// farmhouses, carts, fences, stakes and stalls stand while it draws them; `buildFortress` hands the circles to
// world.ts, which adds them to the map's colliders (fighters, bots, the horde and the way-finding all see them).
let solids: Circle[] = []
/** a round solid prop at world (x, z) */
export function solid(x: number, z: number, r: number): void {
  solids.push({ x, z, r })
}
/** a solid box (centre, half sizes, yaw as `frame` / the features use it) */
export function solidRect(x: number, z: number, hw: number, hd: number, yaw: number): void {
  for (const c of rectCircles(x, z, hw, hd, yaw)) solids.push(c)
}
/** a solid fence or rail from a to b, `r` thick */
export function solidLine(ax: number, az: number, bx: number, bz: number, r: number): void {
  for (const c of lineCircles(ax, az, bx, bz, r)) solids.push(c)
}

/** A breakable part's look by the share of its health lost: 0 whole, 1 from a quarter, 2 from 60%, 3 broken. */
export function breakStage(share: number): number {
  return share >= 1 ? 3 : share >= 0.6 ? 2 : share >= 0.25 ? 1 : 0
}

/** The castle's chunks; the outworks (outworks-visuals.ts) add theirs as they need them. */
const CHUNKS = ['curtain-west', 'gatehouse', 'curtain-east', 'bailey', 'inner']
type ChunkName = string

/** Draw the castle (MASTER_PLAN 10.4): call once per world build on a fortress map. */
export function buildFortress(scene: THREE.Scene, fs: readonly FortFeature[]): FortressLooks {
  solids = []
  const loader = new THREE.TextureLoader()
  const map = loader.load('./textures/japanese_stone_wall_col.jpg')
  map.colorSpace = THREE.SRGBColorSpace
  const normal = loader.load('./textures/japanese_stone_wall_nor.jpg')
  for (const t of [map, normal]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 4
  }
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true })
  groundCache.clear()
  const mats: Mats = {
    stone: new THREE.MeshStandardMaterial({ map, normalMap: normal, roughness: 0.92, vertexColors: true }),
    plain: new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.05, vertexColors: true }),
    glow,
    far: new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true }),
  }
  weatherFortStone(mats.stone as THREE.MeshStandardMaterial)
  const chunks = new Map<ChunkName, Sink>(CHUNKS.map((n) => [n, new Sink('self')]))
  const ch = (n: ChunkName) => {
    let s = chunks.get(n)
    if (!s) chunks.set(n, (s = new Sink('self')))
    return s
  }
  /** moving parts drawn with a chunk's near level (world coordinates; moved under the chunk's middle) */
  const nearExtra = new Map<ChunkName, THREE.Object3D[]>()
  // a breakable part is drawn once per break stage (10.9: 0 whole .. 3 broken), each its own near (and far) group
  const breaks = new Map<string, { id: string; stage: number; sink: Sink; chunk: ChunkName }>()
  const breakable = (id: string, chunk: ChunkName, far: boolean, stage = 0) => {
    const sink = new Sink(far ? 'self' : null)
    breaks.set(`${id}@${stage}`, { id, stage, sink, chunk })
    return sink
  }
  // stages 1-3 are built after the castle, a stage at a time while the page is idle (a phone loads no slower)
  const deferred: (() => void)[] = []
  const stages = (id: string, chunk: ChunkName, far: boolean, draw: (s: Sink, st: number) => void) => {
    draw(breakable(id, chunk, far, 0), 0)
    for (let st = 1; st <= 3; st++) deferred.push(() => draw(breakable(id, chunk, far, st), st))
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
          if (!o.weak) {
            wallRun(ch(chunk), sec.ax, sec.az, sec.bx, sec.bz, ox, oz, o)
            continue
          }
          // a weak section is drawn once per break stage (10.9)
          stages(sec.id, chunk, true, (sink, st) => {
            const os = { ...o, ruin: st }
            wallRun(sink, sec.ax, sec.az, sec.bx, sec.bz, ox, oz, os)
            // the marks in a frame at the run's start (walking along u = (oz, -ox))
            const ux = oz
            const uz = -ox
            const [ax, az] = (sec.bx - sec.ax) * ux + (sec.bz - sec.az) * uz < 0 ? [sec.bx, sec.bz] : [sec.ax, sec.az]
            const y0 = heightAt(mx, mz)
            const fm = frame(ax, y0, az, ox, oz)
            sink.at(fm)
            weakMarks(sink, Math.hypot(sec.bx - sec.ax, sec.bz - sec.az), os, fm, y0)
          })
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
        const D = gatehouse(ch(chunk), (draw) => stages(gid, chunk, false, draw), ft, out, seed)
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
        throne(ch('inner'), (draw) => stages('throne', 'inner', false, draw), ft)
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
    stages,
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
  const staged = new Map<string, { stage: number; near: THREE.Object3D; far: THREE.Object3D[] }[]>()
  /** a far level's group from far parts (only those at least `minR` m round, for the very far level), or null */
  const farGroup = (list: THREE.BufferGeometry[], glows: THREE.BufferGeometry[], c: THREE.Vector3, minR: number) => {
    const big = minR > 0 ? list.filter((g) => {
      if (!g.boundingSphere) g.computeBoundingSphere()
      return (g.boundingSphere?.radius ?? 0) >= minR
    }) : list
    const fb = merged(big, c.x, c.y, c.z)
    const fbg = merged(glows, c.x, c.y, c.z)
    if (!fb && !fbg) return null
    const grp = new THREE.Group()
    if (fb) {
      const m = new THREE.Mesh(fb, mats.far)
      // shadows only as far as the sun's shadow camera reaches; the very far level casts none
      m.castShadow = minR <= 0
      m.receiveShadow = true
      grp.add(m)
    }
    if (fbg) grp.add(new THREE.Mesh(fbg, glow))
    return grp
  }
  const stats: { name: string; near: number; far: number; lod: THREE.LOD }[] = []
  /** triangles drawn (visible meshes) under a level */
  const tris = (o: THREE.Object3D | undefined) => {
    let n = 0
    o?.traverseVisible((m) => {
      const g = (m as THREE.Mesh).geometry
      if ((m as THREE.Mesh).isMesh && g) n += (g.index ? g.index.count : g.getAttribute('position').count) / 3
    })
    return Math.round(n)
  }
  const spots = new Map<ChunkName, { near: THREE.Group; far: THREE.Group; vfar: THREE.Group; c: THREE.Vector3 }>()
  const added: THREE.Object3D[] = []
  const box3 = new THREE.Box3()
  // the glow breathes a little (braziers, the Throne): one colour change a frame, no shader change
  let lastT = -1
  const breathe = () => {
    const t = performance.now() / 1000
    if (t === lastT) return
    lastT = t
    glow.color.setScalar(0.9 + 0.06 * Math.sin(t * 2.3) + 0.04 * Math.sin(t * 7.1 + 1.3))
  }
  const glowing = (o: THREE.Object3D) =>
    o.traverse((m) => {
      const mesh = m as THREE.Mesh
      if (mesh.isMesh && mesh.material === glow) mesh.onBeforeRender = breathe
    })
  const attached = new Set<string>()
  /** a breakable stage's near group (and far copy, so a breach shows from afar) into its chunk: calls at stage 0 */
  const attach = (key: string, b: { id: string; stage: number; sink: Sink; chunk: ChunkName }) => {
    attached.add(key)
    const spot = spots.get(b.chunk)
    if (!spot) return { near: 0, far: 0 }
    const { c } = spot
    const grp = new THREE.Group()
    grp.name = `${b.id}@${b.stage}`
    const calls = meshesOf(b.sink, mats, c.x, c.y, c.z, grp)
    spot.near.add(grp)
    grp.visible = b.stage === 0
    if (b.stage === 0) breakables[b.id] = grp
    const fars: THREE.Object3D[] = []
    let farCalls = 0
    for (const [into, minR] of [[spot.far, 0], [spot.vfar, FORT_ART.vfarMin]] as const) {
      const fgrp = farGroup(b.sink.far, b.sink.farGlow, c, minR)
      if (!fgrp) continue
      fgrp.visible = b.stage === 0
      into.add(fgrp)
      glowing(fgrp)
      fars.push(fgrp)
      if (minR === 0) farCalls = fgrp.children.length
    }
    glowing(grp)
    const list = staged.get(b.id) ?? []
    list.push({ stage: b.stage, near: grp, far: fars })
    staged.set(b.id, list)
    return b.stage === 0 ? { near: calls, far: farCalls } : { near: 0, far: 0 }
  }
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
    const far = new THREE.Group()
    const vfar = new THREE.Group()
    spots.set(name, { near, far, vfar, c })
    let nearCalls = meshesOf(s, mats, c.x, c.y, c.z, near)
    let farCalls = 0
    for (const [key, b] of breaks) {
      if (b.chunk !== name) continue
      const n = attach(key, b)
      nearCalls += n.near
      farCalls += n.far
    }
    for (const o of nearExtra.get(name) ?? []) {
      o.position.sub(c)
      near.add(o)
      o.traverse((m) => {
        if ((m as THREE.Mesh).isMesh) nearCalls++
      })
    }
    const fg = farGroup(s.far, s.farGlow, c, 0)
    if (fg) {
      far.add(fg)
      farCalls += fg.children.length
    }
    const vg = farGroup(s.far, s.farGlow, c, FORT_ART.vfarMin)
    if (vg) vfar.add(vg)
    // the road's bases and its wayside go far sooner; past `vfar` only the big parts; the outworks are low: past
    // `cull` m they are not drawn at all (the road's chunks a little further)
    const road = works && c.z < FORT_ART.roadZ
    const farAt = name.startsWith('road-way-') ? FORT_ART.wayFar : name.startsWith('road-') && !name.startsWith('road-cliff-') ? FORT_ART.roadFar : FORT_ART.far
    lod.addLevel(near, 0, 0.04)
    lod.addLevel(far, farAt, 0.04)
    if (!works || road) lod.addLevel(vfar, FORT_ART.vfar, 0.04)
    if (works) lod.addLevel(new THREE.Group(), road ? FORT_ART.roadCull : FORT_ART.cull, 0.04)
    lod.name = `fortress-${name}`
    stats.push({ name, near: nearCalls, far: farCalls, lod })
    added.push(lod)
  }
  added.push(...extra)
  for (const st of stats) glowing(st.lod)
  for (const o of added) {
    o.userData.onTerrain = true
    scene.add(o)
  }
  const stageNow = new Map<string, number>()
  let slowest = 0
  const wanted = new Map<string, number>()
  const setBreak = (id: string, share: number) => {
    wanted.set(id, share)
    const list = staged.get(id)
    if (!list) return -1
    // the highest stage drawn at or below the one asked for
    const want = breakStage(share)
    let st = 0
    for (const e of list) if (e.stage <= want && e.stage > st) st = e.stage
    if (stageNow.get(id) === st) return st
    stageNow.set(id, st)
    for (const e of list) {
      e.near.visible = e.stage === st
      for (const f of e.far) f.visible = e.stage === st
    }
    return st
  }
  // the later stages, one at a time between frames; stops if the world is taken down first (a map switch)
  const idle = (f: () => void) => {
    const ric = (globalThis as { requestIdleCallback?: (f: () => void, o: { timeout: number }) => number }).requestIdleCallback
    if (ric) ric(f, { timeout: 400 })
    else setTimeout(f, 16)
  }
  const step = () => {
    if (!deferred.length || !added[0]?.parent) {
      deferred.length = 0
      return
    }
    const t0 = performance.now()
    const fn = deferred.shift()
    if (fn) fn()
    for (const [key, b] of breaks) {
      if (attached.has(key)) continue
      attach(key, b)
      // a part already asked to break shows its new stage
      const w = wanted.get(b.id)
      if (w !== undefined) setBreak(b.id, w)
    }
    slowest = Math.max(slowest, performance.now() - t0)
    idle(step)
  }
  setTimeout(() => idle(step), 0)
  return {
    breakables,
    solids,
    breaksReady: () => deferred.length === 0,
    setBreak,
    breakIds: () => [...staged.keys()],
    fire: works.fire,
    info() {
      const show = (lod: THREE.LOD): 'near' | 'far' | 'vfar' | 'gone' => {
        const i = lod.getCurrentLevel()
        return i === 0 ? 'near' : i === 1 ? 'far' : lod.levels[i]?.object.children.length ? 'vfar' : 'gone'
      }
      const chunksOut = stats.map((s) => ({ name: s.name, near: s.near, far: s.far, nearTris: tris(s.lod.levels[0]?.object), farTris: tris(s.lod.levels[1]?.object) + tris(s.lod.levels[2]?.object), showing: show(s.lod) }))
      return { slowestStageMs: Math.round(slowest * 10) / 10, chunks: chunksOut, calls: chunksOut.reduce((n, c) => n + (c.showing === 'near' ? c.near : c.showing === 'far' || c.showing === 'vfar' ? c.far : 0), 0) + extra.length }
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
