import * as THREE from 'three'
import { nearest, relief, type TrenchSegment } from './plan.ts'

/** Siege uses the fixed 2 m grid. Split only triangles near the cuts, retaining
 * the original diagonal, texture coordinates and lighting outside each lip. */
function dig(g: THREE.BufferGeometry, cuts: readonly TrenchSegment[], steps: number): THREE.BufferGeometry | null {
  const p = g.getAttribute('position'), uv = g.getAttribute('uv'), ix = g.index
  if (!ix || !p || !uv) return null
  const pos = Array.from(p.array), tex = Array.from(uv.array)
  const colors: number[] = [], index: number[] = []
  const points = new Map<number, number>()
  const id = (x: number, z: number) => Math.round(x * steps) * 8192 + Math.round(z * steps)
  const carve = (i: number, x: number, z: number) => {
    const d = nearest(x, z, cuts)
    const k = Math.min(1, Math.max(0, 2.85 - d))
    const grain = Math.sin(x * 27.19 + Math.sin(z * 41.27) * 7.7)
    pos[i * 3 + 1] += relief(d) + (d < 0.76 ? 0 : grain * k * 0.055)
    const soil = Math.max(0.16, Math.min(1, (d - 0.56) * 0.9)) * (0.88 + grain * 0.22)
    colors.push(1 - k + k * soil, 1 - k + k * soil * 0.55, 1 - k + k * soil * 0.35)
  }
  // Skirts repeat the same x,z below the surface, after the full grid.
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), key = id(x, z)
    if (!points.has(key)) points.set(key, i)
    carve(i, x, z)
  }
  const grid = new Uint32Array((steps + 1) * (steps + 1))
  const width = steps + 1
  for (let i = 0; i < ix.count; i += 3) {
    const a = ix.getX(i), b = ix.getX(i + 1), c = ix.getX(i + 2)
    const x0 = p.getX(a), z0 = p.getZ(a)
    const dx = p.getX(c) - x0, dz = p.getZ(b) - z0
    if (!dx || !dz || nearest(x0 + dx * 0.5, z0 + dz * 0.5, cuts) > 3.8) {
      index.push(a, b, c)
      continue
    }
    for (let j = 0; j <= steps; j++) for (let k = 0; k <= steps - j; k++) {
      const u = j / steps, v = k / steps
      const x = x0 + u * dx, z = z0 + v * dz, key = id(x, z)
      let at = points.get(key)
      if (at === undefined) {
        at = pos.length / 3
        points.set(key, at)
        pos.push(x, p.getY(a) * (1 - u - v) + p.getY(c) * u + p.getY(b) * v, z)
        tex.push(uv.getX(a) * (1 - u) + uv.getX(c) * u, uv.getY(a) * (1 - v) + uv.getY(b) * v)
        carve(at, x, z)
      }
      grid[j * width + k] = at
    }
    for (let j = 0; j < steps; j++) for (let k = 0; k < steps - j; k++) {
      const o = j * width + k
      index.push(grid[o], grid[o + 1], grid[o + width])
      if (j + k + 1 < steps) index.push(grid[o + width + 1], grid[o + width], grid[o + 1])
    }
  }
  if (pos.length === p.array.length) return null
  const dug = new THREE.BufferGeometry()
  dug.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  dug.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  dug.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2))
  dug.setIndex(index)
  dug.computeVertexNormals()
  const normals = dug.getAttribute('normal'), original = g.getAttribute('normal')
  for (let i = 0; i < p.count; i++) {
    if (nearest(p.getX(i), p.getZ(i), cuts) > 2.8) normals.setXYZ(i, original.getX(i), original.getY(i), original.getZ(i))
  }
  return dug
}

export function excavate(scene: THREE.Scene, cuts: readonly TrenchSegment[], low: boolean): () => void {
  const undo: (() => void)[] = []
  const restore = () => { for (const f of undo) f() }
  try {
    const ground = scene.getObjectByName('ground')
    for (const mesh of ground?.children ?? []) {
      if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial)) continue
      const old = mesh.geometry, mat = mesh.material
      old.computeBoundingBox()
      const box = old.boundingBox!
      if (!cuts.some(s => box.max.x >= Math.min(s.ax, s.bx) - 4 && box.min.x <= Math.max(s.ax, s.bx) + 4
        && box.max.z >= Math.min(s.az, s.bz) - 4 && box.min.z <= Math.max(s.az, s.bz) + 4)) continue
      const dug = dig(old, cuts, low ? 4 : 6)
      if (!dug) continue
      const soil = mat.clone()
      soil.vertexColors = true
      soil.onBeforeCompile = mat.onBeforeCompile
      soil.customProgramCacheKey = mat.customProgramCacheKey
      mesh.geometry = dug
      mesh.material = soil
      undo.push(() => {
        if (mesh.geometry === dug) mesh.geometry = old
        if (mesh.material === soil) mesh.material = mat
        dug.dispose()
        soil.dispose()
      })
    }
    if (!undo.length) throw new Error('Siege ground unavailable')
    return restore
  } catch (e) {
    restore()
    throw e
  }
}
