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
/** Arena Duel's steppe: rolling grassy hills in olive and yellow-green, no pine band. */
export const STEPPE_RIDGES = [
  { r: 330, lo: 14, hi: 34, color: 0x7ba23e, seed: 1.7, trees: false },
  { r: 460, lo: 30, hi: 78, color: 0x8db552, seed: 4.1, trees: false },
  { r: 620, lo: 60, hi: 140, color: 0x9dbf7a, seed: 8.3, trees: false },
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

export function ridgeHeight(layer: number, a: number, set: typeof FAR_RIDGES = FAR_RIDGES): number {
  const L = set[layer]
  return L.lo + (L.hi - L.lo) * ridgeShape(L.seed, a)
}

/** Build the layers round (cx, cz) at ground height y0; returns what was added. */
export function buildFarRidges(scene: THREE.Scene, y0 = 0, steppe = false): THREE.Object3D[] {
  const layers = steppe ? STEPPE_RIDGES : FAR_RIDGES
  if (!hazeChunkOk()) return []
  const out: THREE.Object3D[] = []
  layers.forEach((L, li) => {
    const n = SKYLINE.segments * (L.trees ? TREELINE.segmentsPer : 1)
    const pos = new Float32Array((n + 1) * 2 * 3)
    const col = new Float32Array((n + 1) * 2 * 3)
    const idx: number[] = []
    const base = new THREE.Color(L.color)
    const top = base.clone().lerp(new THREE.Color(0xdfe6ec), li === layers.length - 1 ? 0.25 : 0.12)
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2
      const tip = L.trees ? treeTip(a, L.r) : 0
      const h = ridgeHeight(li, a, layers) + tip
      const x = Math.sin(a) * L.r
      const z = Math.cos(a) * L.r
      pos.set([x, y0 + SKYLINE.foot, z, x, y0 + h, z], i * 6)
      const snow = !steppe && li === layers.length - 1 ? Math.max(0, (ridgeShape(L.seed, a) - SKYLINE.snowFrom) / (1 - SKYLINE.snowFrom)) : 0
      const c = top.clone().lerp(new THREE.Color(0xf2f4f6), snow * 0.7)
      if (L.trees) c.copy(base).multiplyScalar(0.85 + (tip / TREELINE.tall) * 0.1)
      if (steppe) {
        // rolling contours: soft light / shade patches along the ridge, lighter sage on top, darker olive in the folds
        const v = 0.5 + 0.5 * Math.sin(a * 23 + L.seed * 3) * Math.sin(a * 9 - L.seed) + 0.25 * Math.sin(a * 41 + L.seed)
        const k = 0.9 + 0.22 * Math.min(1, Math.max(0, v))
        c.multiplyScalar(k).lerp(new THREE.Color(0xc6d8a2), 0.18 * Math.min(1, Math.max(0, v)))
        const f = 0.72 + 0.1 * v
        col.set([base.r * f, base.g * f, base.b * f, c.r, c.g, c.b], i * 6)
      } else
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
