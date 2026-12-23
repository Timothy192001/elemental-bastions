// Look plan Step 75.3: far mountains in layers of haze all round a map that has no backdrop of its own,
// so the horizon is never empty and each way you face has its own shape. Pure ridge maths first (tested),
// then the meshes: one ring strip per layer, unlit by shadows, hazed like the backdrop (`backdrop.ts` `farHaze`).
import * as THREE from 'three'
import { farHaze, hazeChunkOk } from './backdrop.ts'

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

/** Build the layers round (cx, cz) at ground height y0; returns what was added. */
export function buildFarRidges(scene: THREE.Scene, y0 = 0): THREE.Object3D[] {
  if (!hazeChunkOk()) return []
  const out: THREE.Object3D[] = []
  FAR_RIDGES.forEach((L, li) => {
    const n = SKYLINE.segments * (L.trees ? TREELINE.segmentsPer : 1)
    const pos = new Float32Array((n + 1) * 2 * 3)
    const col = new Float32Array((n + 1) * 2 * 3)
    const idx: number[] = []
    const base = new THREE.Color(L.color)
    const top = base.clone().lerp(new THREE.Color(0xdfe6ec), li === FAR_RIDGES.length - 1 ? 0.25 : 0.12)
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2
      const tip = L.trees ? treeTip(a, L.r) : 0
      const h = ridgeHeight(li, a) + tip
      const x = Math.sin(a) * L.r
      const z = Math.cos(a) * L.r
      pos.set([x, y0 + SKYLINE.foot, z, x, y0 + h, z], i * 6)
      const snow = li === FAR_RIDGES.length - 1 ? Math.max(0, (ridgeShape(L.seed, a) - SKYLINE.snowFrom) / (1 - SKYLINE.snowFrom)) : 0
      const c = top.clone().lerp(new THREE.Color(0xf2f4f6), snow * 0.7)
      if (L.trees) c.copy(base).multiplyScalar(0.85 + (tip / TREELINE.tall) * 0.1)
      col.set([base.r * 0.8, base.g * 0.8, base.b * 0.8, c.r, c.g, c.b], i * 6)
      if (i < n) {
        const k = i * 2
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    const m = new THREE.Mesh(g, farHaze(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true })))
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
export function buildCanyon(scene: THREE.Scene, sun: readonly [number, number, number], y0 = 0): THREE.Object3D[] {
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
    const m = new THREE.Mesh(g, farHaze(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true })))
    m.userData.onTerrain = true
    m.userData.noAO = true
    m.renderOrder = 1
    m.name = `canyon-${li}`
    scene.add(m)
    out.push(m)
  })
  return out
}
