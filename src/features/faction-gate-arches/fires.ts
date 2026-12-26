// The four fires, and the light they seem to throw: pools on the ground, a haze round each flame and a glow along the
// arch's underside, all in one additive mesh. No real light: that would compile every material of the city again.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { ARCH_LOOKS, BOW, CRESSET, HEARTH, onBow } from './looks.ts'

/** x, y, z of the foot, and size. */
export const FIRES: readonly (readonly [number, number, number, number])[] = [-1, 1].flatMap((k) => [
  [k * HEARTH.x, HEARTH.bowl + 0.02, HEARTH.z, HEARTH.flame] as const,
  [k * CRESSET.x, CRESSET.bowl + 0.01, CRESSET.z, CRESSET.flame] as const,
])

/** Three crossed sheets for the city's painted flame, about two metres high at size 1. */
export function flameSheets(): THREE.BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3
    const [c, s, w, h] = [Math.cos(a), Math.sin(a), 0.8 - i * 0.08, 1.9 - i * 0.2]
    const [l, r] = i % 2 ? [1, 0] : [0, 1]
    for (const [x, y, u, v] of [[-w, -0.06, l, 0], [w, -0.06, r, 0], [w, h, r, 1], [-w, -0.06, l, 0], [w, h, r, 1], [-w, h, l, 1]]) {
      pos.push(x * c, y, x * s)
      nor.push(-s, 0, c)
      uv.push(u, v)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array((pos.length / 3) * 4).fill(255), 4, true))
  return g
}

/** Fire `i` as it leaps and leans at a moment; `warm` as `welcome` gives it. Written into `out`, allocating nothing. */
export function flameMatrix(out: THREE.Matrix4, i: number, time: number, warm: number, calm: boolean): THREE.Matrix4 {
  const [x, y, z, size] = FIRES[i]
  const t = time + i * 5.37
  const k = calm ? 0.12 : 1
  const up = size * (0.62 + 0.45 * warm) * (1 + k * (0.12 * Math.sin(t * 8.7) + 0.08 * Math.sin(t * 14.9 + 1)))
  const wide = size * (0.78 + 0.16 * warm)
  const turn = Math.sin(t * 1.6) * 0.5 * k
  const [s, c] = [Math.sin(turn) * wide, Math.cos(turn) * wide]
  return out.set(c, 0.1 * k * size * Math.sin(t * 4.1), s, x, 0, up, 0, y, -s, 0.07 * k * size * Math.cos(t * 3.3), c, z, 0, 0, 0, 1)
}

export function glowGeometry(faction: FactionId): THREE.BufferGeometry {
  const look = ARCH_LOOKS[faction]
  const pos: number[] = []
  const uv: number[] = []
  const col: number[] = []
  const index: number[] = []
  const quad = (corners: readonly (readonly number[])[], places: readonly (readonly [number, number])[], hex: number, k: number): void => {
    const c = new THREE.Color(hex).multiplyScalar(k)
    const at = pos.length / 3
    corners.forEach((p, i) => {
      pos.push(p[0], p[1], p[2])
      uv.push(...places[i])
      col.push(c.r, c.g, c.b)
    })
    index.push(at, at + 1, at + 2, at, at + 2, at + 3)
  }
  const whole = [[0, 0], [1, 0], [1, 1], [0, 1]] as const
  const pool = (x: number, z: number, r: number, k: number): void => quad([[x - r, 0.045, z + r], [x + r, 0.045, z + r], [x + r, 0.045, z - r], [x - r, 0.045, z - r]], whole, look.fire, k)
  const haze = (x: number, y: number, z: number, r: number, k: number): void => quad([[x - r, y - r, z], [x + r, y - r, z], [x + r, y + r, z], [x - r, y + r, z]], whole, look.fire, k)
  for (const k of [-1, 1]) {
    pool(k * HEARTH.x, HEARTH.z, 3.1, 0.5)
    pool(k * CRESSET.x, CRESSET.z + 0.5, 1.9, 0.32)
    haze(k * HEARTH.x, HEARTH.bowl + 0.5, HEARTH.z + 0.12, 1.35, 0.3)
    haze(k * CRESSET.x, CRESSET.bowl + 0.3, CRESSET.z + 0.1, 0.95, 0.3)
  }
  // along the underside, across its depth: bright in the middle of the band
  const n = 24
  for (let i = 0; i < n; i++) {
    const [a, b] = [onBow((i / n) * Math.PI, -0.03), onBow(((i + 1) / n) * Math.PI, -0.03)]
    const d = BOW.deep * 0.8
    quad([[a[0], a[1], d], [a[0], a[1], -d], [b[0], b[1], -d], [b[0], b[1], d]], [[0.5, 0], [0.5, 1], [0.5, 1], [0.5, 0]], look.glow, look.strength)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(index)
  return g
}

export function glowMaterial(): { material: THREE.MeshBasicMaterial; map: THREE.DataTexture } {
  const n = 64
  const data = new Uint8Array(n * n * 4)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const r = Math.min(1, Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) / (n / 2 - 1))
    const v = Math.round(255 * (1 - r) ** 2 * (1 + 2 * r) * (1 - 0.4 * r))
    data.set([v, v, v, 255], (j * n + i) * 4)
  }
  const map = new THREE.DataTexture(data, n, n)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  const material = new THREE.MeshBasicMaterial({
    name: 'gate-arch-glow', map, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  return { material, map }
}
