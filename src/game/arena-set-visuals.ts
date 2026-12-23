// Draws the arenas' props (layout: arena-set.ts): broken stone columns, the temple's precinct wall, sandstone stacks.
// Everything is placed at world height and merged by material, so a map's whole set is one to three draw calls.
// `weathered` is the stone's look, also worn by the Trial's lanterns and posts (trial-visuals.ts): the scanned rock laid
// on from three sides, rain stains running down, moss on what faces the sky, and a bump taken from the same scan.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { arenaProps, propCircles, type ArenaProp } from './arena-set.ts'
import { plasterLook, roofLook } from './city-look.ts'
import type { MapDef } from './map-defs.ts'
import { rockDetail } from './nature.ts'
import { heightAt, valueNoise } from './terrain.ts'

/** Weathered stone over a material's own (vertex) colours. `grain` 0..1: how much of the scan shows; `moss` 0..1. */
export function weathered<M extends THREE.MeshStandardMaterial>(mat: M, moss: number, grain = 1): M {
  const u = { ...rockDetail(), uMoss: { value: moss }, uGrain: { value: grain } }
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStoneW;\nvarying vec3 vStoneN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvStoneW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvStoneN = normalize(mat3(modelMatrix) * objectNormal);')
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vStoneW;
        varying vec3 vStoneN;
        uniform sampler2D tRock;
        uniform sampler2D tPatch;
        uniform float uMoss;
        uniform float uGrain;
        float gStoneL;
        float gStoneMoss;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 an = pow(abs(vStoneN), vec3(4.0));
          an /= an.x + an.y + an.z;
          vec3 p = vStoneW;
          vec3 s = texture2D(tRock, p.zy * 0.42).rgb * an.x + texture2D(tRock, p.xz * 0.42).rgb * an.y + texture2D(tRock, p.xy * 0.42).rgb * an.z;
          gStoneL = dot(s, vec3(0.3, 0.59, 0.11));
          float across = abs(vStoneN.x) > abs(vStoneN.z) ? p.z : p.x;
          float blot = texture2D(tPatch, vec2(across, p.y) * 0.09 + p.xz * 0.03).r;
          diffuseColor.rgb *= mix(1.0, clamp(0.42 + gStoneL * 2.5, 0.4, 1.5), uGrain) * mix(0.8, 1.14, blot);
          // rain has run down it
          float run = smoothstep(0.52, 0.78, texture2D(tPatch, vec2(across * 0.42, p.y * 0.035)).r);
          diffuseColor.rgb *= 1.0 - 0.34 * run * (1.0 - an.y) * uGrain;
          gStoneMoss = uMoss * smoothstep(0.45, 0.72, blot + max(vStoneN.y, 0.0) * 0.42 - 0.12 + (0.32 - gStoneL) * 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.115, 0.03) * (0.6 + gStoneL * 2.0), gStoneMoss * 0.85);
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (0.3 - gStoneL) * 0.35 * uGrain + gStoneMoss * 0.1, 0.35, 1.0);')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          // the scan's light and dark as height (no second texture to read)
          vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
          vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
          float det = dot(dx, r1);
          float k = 0.05 * uGrain * (1.0 - smoothstep(14.0, 40.0, length(vViewPosition)));
          vec3 g = sign(det) * (dFdx(gStoneL) * r1 + dFdy(gStoneL) * r2);
          vec3 bent = abs(det) * normal - k * g;
          normal = dot(bent, bent) > 0.0 ? normalize(bent) : normal;
        }`,
      )
  }
  mat.customProgramCacheKey = () => 'eb-arena-stone'
  mat.needsUpdate = true
  return mat
}

type Paint = (x: number, y: number, z: number) => THREE.Color

/** Gives a shape its vertex colours and drops what the parts do not share, ready to merge. */
function coloured(g: THREE.BufferGeometry, paint: Paint): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g
  if (geo !== g) g.dispose()
  const p = geo.getAttribute('position')
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) paint(p.getX(i), p.getY(i), p.getZ(i)).toArray(col, i * 3)
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'color'].includes(k)) geo.deleteAttribute(k)
  return geo
}

const moved = (g: THREE.BufferGeometry, x: number, y: number, z: number, yaw = 0, tilt = 0): THREE.BufferGeometry => {
  if (tilt) g.rotateX(tilt)
  if (yaw) g.rotateY(yaw)
  return g.translate(x, y, z)
}

const GRANITE = new THREE.Color(0x9a958a)
const c = new THREE.Color()
const stone = (seed: number, y0: number): Paint => (_x, y) =>
  // each block its own shade, darker and damper at the foot
  c.copy(GRANITE).multiplyScalar((0.88 + 0.2 * Math.abs(Math.sin(seed * 12.9))) * (0.66 + 0.34 * Math.min(1, Math.max(0, (y - y0) / 1.1))))

/** A column: a square plinth, drums a little out of true, and either its capital or a top broken off at a slant. */
function column(p: ArenaProp, out: THREE.BufferGeometry[]): void {
  const y0 = heightAt(p.x, p.z) - 0.25
  const put = (g: THREE.BufferGeometry, seed: number): void => void out.push(coloured(g, stone(seed, y0)))
  put(moved(new THREE.BoxGeometry(p.r * 2, 0.55, p.r * 2), p.x, y0 + 0.27, p.z, p.yaw), p.seed)
  const shaft = p.r * 0.76
  put(moved(new THREE.CylinderGeometry(shaft * 1.02, shaft * 1.22, 0.24, 16), p.x, y0 + 0.66, p.z), p.seed + 1)
  const whole = p.h > 5
  let y = y0 + 0.78
  const drum = 1.05
  const n = Math.max(1, Math.round((p.h - 0.8) / drum))
  for (let i = 0; i < n; i++) {
    const s = p.seed + i * 1.7
    const r = shaft * (1 - 0.02 * i)
    const last = i === n - 1 && !whole
    // the drum's edges are worn round, so the joint between two reads as a shadow line
    const prof = [[0, 0], [r * 0.93, 0], [r, 0.07], [r * 0.99, drum * 0.5], [r, drum - 0.07], [r * 0.93, drum], [0, drum]]
    const g = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 18)
    const q = g.getAttribute('position')
    for (let k = 0; k < q.count; k++) {
      const a = Math.atan2(q.getX(k), q.getZ(k))
      const chip = Math.max(0, valueNoise(Math.sin(a) * 2.3 + s, Math.cos(a) * 2.3 + q.getY(k) * 2) - 0.35) * 0.16
      q.setX(k, q.getX(k) * (1 - chip))
      q.setZ(k, q.getZ(k) * (1 - chip))
      if (last && q.getY(k) > drum * 0.4) q.setY(k, q.getY(k) + q.getX(k) * 0.75 + valueNoise(q.getX(k) * 4 + s, q.getZ(k) * 4) * 0.14 - 0.2)
    }
    g.computeVertexNormals()
    put(moved(g, p.x + Math.sin(s * 5) * 0.025, y, p.z + Math.cos(s * 7) * 0.025, s), s)
    y += drum
  }
  if (whole) {
    put(moved(new THREE.CylinderGeometry(p.r * 1.02, shaft * 0.86, 0.34, 16), p.x, y + 0.17, p.z), p.seed + 9)
    put(moved(new THREE.BoxGeometry(p.r * 2.1, 0.26, p.r * 2.1), p.x, y + 0.47, p.z, p.yaw), p.seed + 10)
  }
  // its chips lie round the foot (low enough to step over)
  for (let i = 0; i < 5; i++) {
    const a = p.seed + i * 1.9
    const d = p.r * (1.5 + Math.abs(Math.sin(a * 3)) * 1.1)
    const s = 0.1 + 0.13 * Math.abs(Math.sin(a * 7))
    const x = p.x + Math.sin(a) * d
    const z = p.z + Math.cos(a) * d
    put(moved(new THREE.DodecahedronGeometry(s), x, heightAt(x, z) + s * 0.35, z, a), a)
  }
}

const PLASTER = new THREE.Color(0xd9ccb2)
const EARTH = new THREE.Color(0x80684c)
const TILE = new THREE.Color(0x4b5257)

/** A run of precinct wall: a battered stone foot, lime plaster over rammed earth, a tiled cap where it still stands. */
function templeWall(p: ArenaProp, out: { stone: THREE.BufferGeometry[]; plaster: THREE.BufferGeometry[]; tile: THREE.BufferGeometry[] }): void {
  const ux = Math.sin(p.yaw)
  const uz = Math.cos(p.yaw)
  const at = (u: number, side: number): [number, number] => [p.x + ux * u + uz * side, p.z + uz * u - ux * side]
  const half = p.len / 2
  const FOOT = 0.8
  // the foot: two courses of cut blocks
  for (let row = 0; row < 2; row++) {
    for (let u = -half + (row ? 0.5 : 0); u < half - 0.2; ) {
      const w = Math.min(half - u, 0.8 + Math.abs(Math.sin((u + p.seed) * 7.7)) * 0.6)
      const [x, z] = at(u + w / 2, 0)
      const g = new THREE.BoxGeometry(p.r * (row ? 1.72 : 1.96), 0.5, w - 0.03)
      out.stone.push(coloured(moved(g, x, heightAt(x, z) + row * 0.46, z, p.yaw), stone(u + row * 3 + p.seed, heightAt(x, z) - 0.2)))
      u += w
    }
  }
  // the body: how much still stands, along its length
  const n = Math.ceil(p.len / 0.32)
  const stands = (i: number): number => {
    const u = (i / n) * p.len
    const v = valueNoise(u / 3.1 + p.seed, p.seed * 1.7)
    // it breaks off steep: whole to the cap, or a jagged stump
    if (v > -0.16 && i > 1 && i < n - 1) return p.h
    return FOOT + (p.h - FOOT) * Math.max(0.1, 0.42 + valueNoise(u * 1.1, p.seed) * 0.34 + valueNoise(u * 4.7, p.seed + 3) * 0.12)
  }
  const tops = Array.from({ length: n + 1 }, (_, i) => stands(i))
  const T = p.r * 0.62
  const pos: number[] = []
  const col: number[] = []
  const ROWS = 5
  const vert = (i: number, j: number, side: number): void => {
    const [x, z] = at(-half + (i / n) * p.len, side * T)
    const top = tops[i]
    const y = FOOT - 0.1 + (top - FOOT + 0.1) * (j / ROWS)
    pos.push(x, heightAt(x, z) + y, z)
    // the plaster has come away near a break and in patches: rammed earth under it
    const broken = top < p.h - 0.01
    const bare = Math.max(broken && j >= ROWS - 1 ? 1 : 0, valueNoise(i * 0.42 + p.seed + side * 9, j * 0.9) > 0.42 ? 0.85 : 0)
    c.copy(PLASTER).lerp(EARTH, bare)
    col.push(c.r, c.g, c.b)
  }
  const quad = (a: [number, number, number][]): void => {
    for (const k of [0, 1, 2, 0, 2, 3]) vert(...a[k])
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < ROWS; j++) {
      quad([[i, j, 1], [i + 1, j, 1], [i + 1, j + 1, 1], [i, j + 1, 1]])
      quad([[i + 1, j, -1], [i, j, -1], [i, j + 1, -1], [i + 1, j + 1, -1]])
    }
    quad([[i, ROWS, 1], [i + 1, ROWS, 1], [i + 1, ROWS, -1], [i, ROWS, -1]])
  }
  quad([[0, 0, -1], [0, 0, 1], [0, ROWS, 1], [0, ROWS, -1]])
  quad([[n, 0, 1], [n, 0, -1], [n, ROWS, -1], [n, ROWS, 1]])
  const body = new THREE.BufferGeometry()
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  body.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  body.computeVertexNormals()
  out.plaster.push(body)
  // the tiled cap over every stretch that stands whole
  for (let i = 0; i < n; ) {
    if (tops[i] < p.h - 0.01) {
      i++
      continue
    }
    let j = i
    while (j < n && tops[j + 1] >= p.h - 0.01) j++
    const w = ((j - i) / n) * p.len
    if (w > 0.6) {
      const [x, z] = at(-half + ((i + j) / 2 / n) * p.len, 0)
      const y = heightAt(x, z) + p.h - 0.04
      const s = new THREE.Shape()
      const e = p.r * 1.5
      // eaves, slope, ridge
      s.moveTo(-e, 0).lineTo(e, 0).lineTo(e, 0.09).lineTo(0.14, 0.5).lineTo(0.14, 0.64).lineTo(-0.14, 0.64).lineTo(-0.14, 0.5).lineTo(-e, 0.09).lineTo(-e, 0)
      const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2)
      out.tile.push(coloured(moved(g, x, y, z, p.yaw), () => TILE))
    }
    i = j + 1
  }
  // what fell lies along the foot
  for (let i = 0; i < p.len; i++) {
    const s = 0.09 + 0.12 * Math.abs(Math.sin(i * 5.1 + p.seed))
    const [x, z] = at(-half + i + 0.4, (Math.sin(i * 3.3 + p.seed) > 0 ? 1 : -1) * (p.r + 0.25 + Math.abs(Math.sin(i * 1.7)) * 0.6))
    out.stone.push(coloured(moved(new THREE.DodecahedronGeometry(s), x, heightAt(x, z) + s * 0.3, z, i), stone(i + p.seed, -99)))
  }
}

const SAND = [new THREE.Color(0xb98c62), new THREE.Color(0xa37450), new THREE.Color(0xcfab80), new THREE.Color(0x8f6348)]

/** A sandstone stack: beds of stone, the hard ones standing proud as ledges, the soft ones worn back between them. */
function stack(p: ArenaProp, out: THREE.BufferGeometry[]): void {
  const SEG = 26
  const rows = Math.max(12, Math.round(p.h / 0.42))
  const y0 = heightAt(p.x, p.z) - 0.8
  const ring = (j: number): { y: number; r: number } => {
    const t = j / rows
    const bed = Math.floor(j / 2)
    const hard = Math.abs(Math.sin(bed * 12.9898 + p.seed)) // each bed its own hardness
    // fallen rock at the foot, a waist, a cap that overhangs a little
    const shape = 1.12 - 0.42 * Math.min(1, t * 2.2) + 0.14 * Math.max(0, t - 0.7) * 3
    return { y: y0 + (p.h + 0.8) * t, r: p.r * shape * (0.84 + 0.22 * hard) }
  }
  const at = (i: number, j: number): [number, number, number] => {
    const a = ((i % SEG) / SEG) * Math.PI * 2 + p.yaw
    const { y, r } = ring(Math.min(j, rows))
    if (j > rows) return [p.x, y + 0.15, p.z]
    const lump = valueNoise(Math.sin(a) * 1.4 + p.seed, Math.cos(a) * 1.4 + y * 0.16) * 0.26 + valueNoise(Math.sin(a) * 4 + p.seed, Math.cos(a) * 4 + y * 0.9) * 0.1
    const rr = r * (1 + lump)
    return [p.x + Math.sin(a) * rr, y + valueNoise(a * 1.5, j + p.seed) * 0.12, p.z + Math.cos(a) * rr]
  }
  const pos: number[] = []
  const idx: number[] = []
  for (let j = 0; j <= rows + 1; j++) for (let i = 0; i < SEG; i++) pos.push(...at(i, j))
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i < SEG; i++) {
      const a = j * SEG + i
      const b = j * SEG + ((i + 1) % SEG)
      idx.push(a, b, b + SEG, a, b + SEG, a + SEG)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  out.push(coloured(g, (_x, y) => {
    const bed = Math.floor(((y - y0) / (p.h + 0.8)) * rows * 0.5 + 0.25)
    return c.copy(SAND[Math.abs(Math.floor(Math.sin(bed * 3.7 + p.seed) * 4)) % 4]).multiplyScalar(0.94)
  }))
}

/** Builds a map's props into the scene; their solid circles come back for the world's collider list. */
export function buildArenaSet(scene: THREE.Scene, def: MapDef): { x: number; z: number; r: number }[] {
  const props = arenaProps(def)
  if (!props.length) return []
  const parts = { stone: [] as THREE.BufferGeometry[], plaster: [] as THREE.BufferGeometry[], tile: [] as THREE.BufferGeometry[] }
  for (const p of props) {
    if (p.kind === 'column') column(p, parts.stone)
    else if (p.kind === 'wall') templeWall(p, parts)
    else stack(p, parts.stone)
  }
  const moss = def.court?.moss ?? 0
  const mats = {
    stone: () => weathered(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }), moss),
    plaster: () => plasterLook(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 })),
    tile: () => roofLook(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 })),
  }
  for (const k of ['stone', 'plaster', 'tile'] as const) {
    if (!parts[k].length) continue
    const g = mergeGeometries(parts[k], false)!
    for (const q of parts[k]) q.dispose()
    g.computeBoundingSphere()
    const m = new THREE.Mesh(g, mats[k]())
    m.name = `arena-${k}`
    m.castShadow = m.receiveShadow = true
    m.userData.onTerrain = true
    scene.add(m)
  }
  return props.flatMap(propCircles)
}
