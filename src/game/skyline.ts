// Look plan Step 75.3: far mountains in layers of haze all round a map that has no backdrop of its own,
// so the horizon is never empty and each way you face has its own shape. Pure ridge maths first (tested),
// then the meshes: one ring strip per layer, unlit by shadows, hazed like the backdrop (`backdrop.ts` `farHaze`).
import * as THREE from 'three'
import { farHaze, hazeChunkOk } from './backdrop.ts'
import { valueNoise } from './terrain.ts'

/** Each layer: distance (m), lowest and highest ridge (m), base colour, and its own wave seed. */
export const FAR_RIDGES = [
  { r: 330, lo: 30, hi: 80, color: 0x3f4d3a, seed: 1.7, trees: true },
  { r: 460, lo: 55, hi: 135, color: 0x5d6b70, seed: 4.1, trees: false },
  { r: 620, lo: 95, hi: 210, color: 0x7f8c99, seed: 8.3, trees: false },
]
export const SKYLINE = { segments: 256, foot: -30, snowFrom: 0.82 }
/** Look plan Step 68: the nearest ridge is forested: tree tips (m tall, about every `every` m) along its top. */
export const TREELINE = { every: 5, tall: 7, segmentsPer: 4 }

/** Extra height of the tree tips at angle a on a ridge of radius r (0..TREELINE.tall): pointed crowns, uneven. */
export function treeTip(a: number, r: number): number {
  const u = (a * r) / TREELINE.every
  const i = Math.floor(u)
  const f = u - i
  const h = Math.sin(i * 12.9898) * 43758.5453
  const k = 0.55 + 0.45 * (h - Math.floor(h))
  return TREELINE.tall * k * (1 - Math.abs(f - 0.5) * 2)
}

/** A smooth ridge 0..1 round the circle (whole-number waves only, so it meets itself at 2π). */
export function ridgeShape(seed: number, a: number): number {
  let v = 0
  let w = 0
  const waves = [2, 3, 5, 7, 11, 17]
  waves.forEach((f, i) => {
    const amp = 1 / (1 + i * 0.9)
    v += amp * Math.sin(f * a + seed * (i + 1) * 1.37)
    w += amp
  })
  // sharpen the peaks a little
  const t = (v / w + 1) / 2
  return Math.min(1, Math.max(0, t * t * (3 - 2 * t)))
}

export function ridgeHeight(layer: number, a: number): number {
  const L = FAR_RIDGES[layer]
  return L.lo + (L.hi - L.lo) * ridgeShape(L.seed, a)
}

/** Spurs and gullies down a ridge's face: rows up the slope as [share of the height, how far back (m)], spur depth (m). */
export const RIDGE_FACE = {
  rows: [[0, -34], [0.3, -24], [0.52, -15], [0.7, -8.5], [0.85, -4], [0.95, -1.2], [1, 0]] as [number, number][],
  spur: 58,
}

/** How far a spur stands out at angle a, 0 (in a gully) .. 1 (its crest); the ring closes. */
export function ridgeSpur(seed: number, a: number): number {
  // noise walked round a circle: no two spurs alike
  const x = Math.sin(a)
  const z = Math.cos(a)
  const v = 1 - Math.abs(valueNoise(x * 5.5 + seed * 3.1, z * 5.5 - seed * 1.7))
  const w = 1 - Math.abs(valueNoise(x * 15 - seed * 2.3, z * 15 + seed * 4.1))
  return v * v * 0.7 + w * w * 0.3
}

/** The scanned rock and soft noise the far land is grained with (nature.ts `rockDetail`; handed in, so this file still loads in node). */
export interface RockDetail {
  tRock: { value: THREE.Texture }
  tPatch: { value: THREE.Texture }
}

/**
 * The far land's surface: unlit by the game's lights (it is past them), but its slopes take the sun of the hour
 * (`lit` 1: the scene's sun, read as it is drawn; 0: the light is baked in the colours) and a scan's grain.
 */
function farSurface(rock: RockDetail, lit: number, grain: number, scale: number, r: number): THREE.MeshBasicMaterial {
  const mat = farHaze(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true }))
  const haze = mat.onBeforeCompile
  const u = { ...rock, uSun: { value: new THREE.Vector3(0, 1, 0) }, uFarLit: { value: lit }, uFarGrain: { value: grain }, uFarScale: { value: scale }, uFarR: { value: r } }
  mat.onBeforeCompile = (sh, gl) => {
    haze.call(mat, sh, gl)
    Object.assign(sh.uniforms, u)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFarW;\nvarying vec3 vFarN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFarW = position;\nvFarN = normal;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFarW;\nvarying vec3 vFarN;\nuniform sampler2D tRock;\nuniform sampler2D tPatch;\nuniform vec3 uSun;\nuniform float uFarLit;\nuniform float uFarGrain;\nuniform float uFarScale;\nuniform float uFarR;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          // round the ring and up it: the same grain whichever way you look
          // (mirrored half way round, so there is no seam where the angle starts again)
          vec2 q = vec2(abs(atan(vFarW.x, vFarW.z)) * uFarR, vFarW.y * 1.25) * uFarScale;
          float rock = dot(texture2D(tRock, q).rgb, vec3(0.3, 0.59, 0.11));
          float big = texture2D(tPatch, q * 0.23).r;
          float speck = texture2D(tPatch, q * 1.9).r;
          diffuseColor.rgb *= mix(1.0, (0.2 + rock * 2.3 + speck * 0.35) * mix(0.75, 1.18, big), uFarGrain);
          // a canyon's rock: level beds, some hard and pale, some soft and dark, and joints running down through them
          float bed = texture2D(tPatch, vec2(q.x * 0.03, q.y * 1.35)).r * 0.6 + texture2D(tPatch, vec2(q.x * 0.05 + 0.3, q.y * 4.1)).r * 0.4;
          float joint = smoothstep(0.5, 0.36, texture2D(tPatch, vec2(q.x * 1.1 + big * 0.2, q.y * 0.09)).r);
          diffuseColor.rgb *= mix(1.0, mix(0.62, 1.24, smoothstep(0.32, 0.62, bed)) * (1.0 - 0.4 * joint), (1.0 - uFarLit) * 0.85);
          float sun = clamp(dot(normalize(vFarN), uSun) * 1.5 - 0.3 + (speck - 0.5) * 0.35, 0.0, 1.0);
          diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.6, 0.66, 0.78), vec3(1.3, 1.24, 1.1), sun), uFarLit);
        }`,
      )
  }
  mat.customProgramCacheKey = () => 'eb-far-surface'
  mat.userData.sun = u.uSun.value
  return mat
}

/** Keeps a far mesh's sun where the scene's is (the hour can change in the settings). */
function followSun(m: THREE.Mesh, mat: THREE.MeshBasicMaterial): void {
  let sun: THREE.DirectionalLight | undefined
  m.onBeforeRender = (_r, scene) => {
    sun ??= scene.children.find((o) => (o as THREE.DirectionalLight).isDirectionalLight) as THREE.DirectionalLight | undefined
    if (sun) (mat.userData.sun as THREE.Vector3).subVectors(sun.position, sun.target.position).normalize()
  }
}

/** Build the layers round (cx, cz) at ground height y0; returns what was added. */
export function buildFarRidges(scene: THREE.Scene, rock: RockDetail, y0 = 0): THREE.Object3D[] {
  if (!hazeChunkOk()) return []
  const out: THREE.Object3D[] = []
  FAR_RIDGES.forEach((L, li) => {
    const n = SKYLINE.segments * (L.trees ? TREELINE.segmentsPer : 1)
    const rows = RIDGE_FACE.rows
    const k = L.r / FAR_RIDGES[0].r
    const pos: number[] = []
    const col: number[] = []
    const idx: number[] = []
    const base = new THREE.Color(L.color)
    const top = base.clone().lerp(new THREE.Color(0xdfe6ec), li === FAR_RIDGES.length - 1 ? 0.25 : 0.12)
    const c = new THREE.Color()
    const white = new THREE.Color(0xf2f4f6)
    for (const [share, back] of rows) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        const tip = L.trees && share === 1 ? treeTip(a, L.r) : 0
        // bare rock breaks up into teeth and saddles; the woods run smooth
        const jag = L.trees ? 0 : valueNoise(Math.sin(a) * 13 + L.seed, Math.cos(a) * 13) * 0.16 + valueNoise(Math.sin(a) * 37, Math.cos(a) * 37 + L.seed) * 0.08
        const h = ridgeHeight(li, a) + jag * (L.hi - L.lo)
        // spurs stand out most half way down and die away into the crest
        const r = L.r + back * k - ridgeSpur(L.seed, a + (1 - share) * 0.09 * Math.sin(a * 6 + L.seed)) * RIDGE_FACE.spur * k * Math.min(1, (1 - share) * 1.8)
        pos.push(Math.sin(a) * r, y0 + SKYLINE.foot + (h - SKYLINE.foot) * share + tip, Math.cos(a) * r)
        const snow = li === FAR_RIDGES.length - 1 ? Math.max(0, (ridgeShape(L.seed, a) - SKYLINE.snowFrom) / (1 - SKYLINE.snowFrom)) * Math.max(0, share - 0.6) * 2.5 : 0
        c.copy(base).multiplyScalar(0.85).lerp(top, L.trees ? 0 : share).lerp(white, Math.min(1, snow) * 0.7)
        col.push(c.r, c.g, c.b)
      }
    }
    for (let j = 0; j < rows.length - 1; j++) {
      for (let i = 0; i < n; i++) {
        const p = j * n + i
        const q = j * n + ((i + 1) % n)
        // wound so the faces look in at the field
        idx.push(p, p + n, q, q, p + n, q + n)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    // woods are seen as crowns, the mountains behind them as rock
    const mat = farSurface(rock, 1, L.trees ? 0.75 : 0.6, L.trees ? 0.045 : 0.012 / k, L.r)
    const m = new THREE.Mesh(g, mat)
    followSun(m, mat)
    m.userData.onTerrain = true
    m.userData.noAO = true
    m.renderOrder = 1
    m.castShadow = false
    m.receiveShadow = false
    scene.add(m)
    out.push(m)
  })
  return out
}

// ---- a canyon instead of mountains (Trial 2's meadow) -------------------------------------------------------------

/** Rings of mesa: distance (m), lowest and highest rim (m), its rock, how deep its buttresses fold (m), seed. */
export const CANYON = [
  { r: 195, lo: 26, hi: 52, color: 0xc29a73, fold: 15, seed: 2.3 },
  { r: 320, lo: 62, hi: 104, color: 0xc6a686, fold: 26, seed: 5.9 },
  { r: 540, lo: 118, hi: 186, color: 0xc4ae9c, fold: 44, seed: 9.4 },
]
export const CANYON_SHAPE = { segments: 300, steps: 5, foot: -34 }

/** The rim's height at angle a: flat tables with sharp drops between them. */
export function mesaHeight(layer: number, a: number): number {
  const L = CANYON[layer]
  const u = ridgeShape(L.seed, a) * CANYON_SHAPE.steps
  const i = Math.floor(u)
  const f = u - i
  // flat for most of a step, then up to the next table in one pull
  const k = Math.max(0, (f - 0.8) / 0.2)
  return L.lo + ((L.hi - L.lo) * Math.min(CANYON_SHAPE.steps, i + k * k * (3 - 2 * k))) / CANYON_SHAPE.steps
}

/** How far out the cliff stands at angle a: buttresses and side canyons. */
export function mesaFold(layer: number, a: number): number {
  const L = CANYON[layer]
  const v = Math.abs(Math.sin(a * 13 + L.seed)) * 0.5 + Math.abs(Math.sin(a * 29 + L.seed * 3)) * 0.3 + Math.sin(a * 5 + L.seed) * 0.4
  return L.r - v * L.fold
}

/**
 * The canyon's walls round (0, 0): a slope of fallen rock, a cliff, a ledge, a second cliff and a flat top, in beds of
 * darker and paler stone. Their light is worked out here once from `sun` (they are too far away to be lit or shaded
 * every frame), one draw call a ring.
 */
export function buildCanyon(scene: THREE.Scene, sun: readonly [number, number, number], rock: RockDetail, y0 = 0): THREE.Object3D[] {
  if (!hazeChunkOk()) return []
  const out: THREE.Object3D[] = []
  const light = new THREE.Color(1.12, 1.0, 0.84)
  const shade = new THREE.Color(0.5, 0.5, 0.56)
  CANYON.forEach((L, li) => {
    const n = CANYON_SHAPE.segments
    // rows: share of the height, how far back from the foot (m, for the nearest ring)
    const k = L.fold / 15
    const rows: [number, number][] = [[-1, -26], [0.0, -20], [0.34, -4], [0.38, 0], [0.43, 0.3], [0.48, 0.1], [0.53, 0.7], [0.58, 0.4], [0.62, 1.2], [0.66, 1], [0.68, 7], [0.74, 7.2], [0.8, 7.9], [0.86, 7.6], [0.93, 8.4], [1, 8.2], [1.02, 44]]
    const TOP = rows.length - 2
    const at = (i: number, j: number): THREE.Vector3 => {
      const a = ((i % n) / n) * Math.PI * 2
      const [s, back] = rows[j]
      const h = mesaHeight(li, a)
      const jag = j > 1 && j < TOP ? Math.sin(a * 61 + j * 0.3 + L.seed) * 1.5 * k : 0
      const r = mesaFold(li, a) + back * k + jag
      return new THREE.Vector3(Math.sin(a) * r, s < 0 ? CANYON_SHAPE.foot : y0 + h * s, Math.cos(a) * r)
    }
    const pos: number[] = []
    const col: number[] = []
    const base = new THREE.Color(L.color)
    const c = new THREE.Color()
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3()
    // the light at each point of the wall, from the rock on both sides of it: buttresses round off, ledges catch the sun
    const lit: number[][] = Array.from({ length: n }, (_, i) => rows.map((_r, j) => {
      const p = at(i, j)
      e1.subVectors(at(i + 1, j), at(i + n - 1, j))
      e2.subVectors(at(i, Math.min(rows.length - 1, j + 1)), at(i, Math.max(0, j - 1)))
      nn.crossVectors(e1, e2).normalize()
      // (it looks inward and up)
      if (nn.y * Math.hypot(p.x, p.z) - nn.x * p.x - nn.z * p.z < 0) nn.negate()
      return Math.min(1, Math.max(0, nn.x * sun[0] + nn.y * sun[1] + nn.z * sun[2]) * 1.25)
    }))
    const quad = (i: number, j: number): void => {
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
        const v = at(i + a, j + b)
        const s = lit[(i + a) % n][j + b]
        pos.push(v.x, v.y, v.z)
        // beds of stone: level all the way round, some dark, some pale
        const y = (v.y - y0) / k
        const bed = 0.84 + 0.2 * Math.sin(y * 0.62 + 0.4 * Math.sin(y * 0.21)) + 0.12 * Math.sin(y * 1.9 + L.seed)
        c.copy(base).multiplyScalar(j <= 2 ? 0.92 : bed)
        // grass and scrub hold on to the slope at its foot and to the tops
        if (j <= 1 || j === TOP) c.lerp(new THREE.Color(0x8b8a52), j === TOP ? 0.45 : 0.6)
        col.push(c.r * (shade.r + (light.r - shade.r) * s), c.g * (shade.g + (light.g - shade.g) * s), c.b * (shade.b + (light.b - shade.b) * s))
      }
    }
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < rows.length - 1; j++) {
        quad(i, j)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.computeVertexNormals()
    g.computeBoundingSphere()
    const m = new THREE.Mesh(g, farSurface(rock, 0, 0.8, 0.035 / k, L.r))
    m.userData.onTerrain = true
    m.userData.noAO = true
    m.renderOrder = 1
    m.name = `canyon-${li}`
    scene.add(m)
    out.push(m)
  })
  return out
}
