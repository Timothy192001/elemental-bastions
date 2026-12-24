// Sculpting: a solid is a function giving the distance to its surface, and `sculpt` skins it (surface nets). The same
// function gives the skin its true normals, finer than its triangles, and the shade in its hollows. Three's geometry
// only: runs in node.
import * as THREE from 'three'

export type Solid = (x: number, y: number, z: number) => number
export type V3 = readonly [number, number, number]

export interface SculptBox {
  min: V3
  max: V3
}

// ---- shapes and how they join

export const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}
export const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k)

export function ellipsoid(x: number, y: number, z: number, rx: number, ry: number, rz: number): number {
  const k0 = Math.hypot(x / rx, y / ry, z / rz)
  const k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz))
  return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1
}

/** A limb from a to b, `ra` thick at one end and `rb` at the other. */
export function limb(x: number, y: number, z: number, a: V3, b: V3, ra: number, rb: number): number {
  const ex = b[0] - a[0]
  const ey = b[1] - a[1]
  const ez = b[2] - a[2]
  const px = x - a[0]
  const py = y - a[1]
  const pz = z - a[2]
  const t = Math.min(1, Math.max(0, (px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez)))
  return Math.hypot(px - ex * t, py - ey * t, pz - ez * t) - (ra + (rb - ra) * t)
}

export function roundBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, r: number): number {
  const qx = Math.abs(x) - hx + r
  const qy = Math.abs(y) - hy + r
  const qz = Math.abs(z) - hz + r
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r
}

// ---- the skin

const BLOCK = 4

/**
 * Skins a solid. `cell` is the size of its triangles. Whole blocks far from the surface are looked at once only, so the
 * solid may not run away from its true distance by more than about a third.
 */
export function sculpt(solid: Solid, box: SculptBox, cell: number, hollow = 1): THREE.BufferGeometry {
  const n = [0, 1, 2].map((i) => Math.ceil((box.max[i] - box.min[i]) / cell / BLOCK) * BLOCK)
  const [nx, ny, nz] = n
  const [ox, oy, oz] = box.min
  const val = new Float32Array(nx * ny * nz)
  const at = (i: number, j: number, k: number): number => i + nx * (j + ny * k)
  const reach = cell * BLOCK * 0.87 * 1.5
  for (let bk = 0; bk < nz; bk += BLOCK) {
    for (let bj = 0; bj < ny; bj += BLOCK) {
      for (let bi = 0; bi < nx; bi += BLOCK) {
        const h = (BLOCK - 1) / 2
        const mid = solid(ox + (bi + h) * cell, oy + (bj + h) * cell, oz + (bk + h) * cell)
        const far = Math.abs(mid) > reach
        for (let k = bk; k < bk + BLOCK; k++) {
          for (let j = bj; j < bj + BLOCK; j++) {
            for (let i = bi; i < bi + BLOCK; i++) val[at(i, j, k)] = far ? mid : solid(ox + i * cell, oy + j * cell, oz + k * cell)
          }
        }
      }
    }
  }

  const pos: number[] = []
  const index: number[] = []
  const vert = new Int32Array(nx * ny * nz).fill(-1)
  const corner = new Float64Array(8)
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0
        for (let c = 0; c < 8; c++) {
          corner[c] = val[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]
          if (corner[c] < 0) mask |= 1 << c
        }
        if (mask === 0 || mask === 255) continue
        let sx = 0
        let sy = 0
        let sz = 0
        let count = 0
        for (let c = 0; c < 8; c++) {
          for (let axis = 1; axis < 8; axis <<= 1) {
            if (c & axis) continue
            const a = corner[c]
            const b = corner[c | axis]
            if (a < 0 === b < 0) continue
            const t = a / (a - b)
            sx += (c & 1) + (axis === 1 ? t : 0)
            sy += ((c >> 1) & 1) + (axis === 2 ? t : 0)
            sz += (c >> 2) + (axis === 4 ? t : 0)
            count++
          }
        }
        vert[at(i, j, k)] = pos.length / 3
        pos.push(ox + (i + sx / count) * cell, oy + (j + sy / count) * cell, oz + (k + sz / count) * cell)
      }
    }
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (flip) index.push(a, c, b, a, d, c)
    else index.push(a, b, c, a, c, d)
  }
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const v = val[at(i, j, k)] < 0
        if (v !== val[at(i + 1, j, k)] < 0) quad(vert[at(i, j - 1, k - 1)], vert[at(i, j, k - 1)], vert[at(i, j, k)], vert[at(i, j - 1, k)], !v)
        if (v !== val[at(i, j + 1, k)] < 0) quad(vert[at(i - 1, j, k - 1)], vert[at(i - 1, j, k)], vert[at(i, j, k)], vert[at(i, j, k - 1)], !v)
        if (v !== val[at(i, j, k + 1)] < 0) quad(vert[at(i - 1, j - 1, k)], vert[at(i, j - 1, k)], vert[at(i, j, k)], vert[at(i - 1, j, k)], !v)
      }
    }
  }

  const normal = new Float32Array(pos.length)
  const shade = new Float32Array(pos.length / 3)
  const e = cell * 0.4
  for (let p = 0; p < pos.length; p += 3) {
    const x = pos[p]
    const y = pos[p + 1]
    const z = pos[p + 2]
    let gx = solid(x + e, y, z) - solid(x - e, y, z)
    let gy = solid(x, y + e, z) - solid(x, y - e, z)
    let gz = solid(x, y, z + e) - solid(x, y, z - e)
    const len = Math.hypot(gx, gy, gz) || 1
    gx /= len
    gy /= len
    gz /= len
    normal[p] = gx
    normal[p + 1] = gy
    normal[p + 2] = gz
    // Onto the true surface, never further than would fold a triangle.
    const off = Math.max(-0.3 * cell, Math.min(0.3 * cell, solid(x, y, z)))
    pos[p] = x - gx * off
    pos[p + 1] = y - gy * off
    pos[p + 2] = z - gz * off
    let dark = 0
    for (let s = 1; s <= 4; s++) {
      const h = 0.022 * s * s * hollow
      dark += Math.max(0, h - solid(x + gx * h, y + gy * h, z + gz * h)) / h / s
    }
    shade[p / 3] = Math.max(0.16, 1 - dark * 0.55)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  g.setAttribute('shade', new THREE.BufferAttribute(shade, 1))
  g.setIndex(index)
  return g
}
