// Where the stone really is: what stops a walker is a wall's foot, and the face over it often stands further back, or there is only
// a post. Asked once for each wall that is run into, of what stands still. (three.js' own ray took 5 to 27 ms for this in a city, for
// it copies three corners of every triangle; this one reads them in place.)
import * as THREE from 'three'

const from = new THREE.Vector3()
const way = new THREE.Vector3()
const o = new THREE.Vector3()
const d = new THREE.Vector3()
const world = new THREE.Matrix4()
const back = new THREE.Matrix4()
const ball = new THREE.Sphere()
const box = new THREE.Box3()
const ray = new THREE.Ray()

/** The share of (d) at which the ray (o, d) goes through a triangle of `g`; `best` if none is nearer. */
function through(g: THREE.BufferGeometry, best: number): number {
  const p = g.attributes.position as THREE.BufferAttribute
  // (a shape kept in some other way is not a wall of ours)
  if (!(p?.array instanceof Float32Array) || p.itemSize !== 3 || (p as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) return best
  const v = p.array
  const at = g.index?.array
  const all = at ? at.length : p.count
  const first = g.drawRange.start
  const end = Math.min(all, first + g.drawRange.count)
  const { x: ox, y: oy, z: oz } = o
  const { x: dx, y: dy, z: dz } = d
  for (let i = first; i + 2 < end; i += 3) {
    const a = 3 * (at ? at[i] : i)
    const b = 3 * (at ? at[i + 1] : i + 1)
    const c = 3 * (at ? at[i + 2] : i + 2)
    const ax = v[a], ay = v[a + 1], az = v[a + 2]
    const ex = v[b] - ax, ey = v[b + 1] - ay, ez = v[b + 2] - az
    const fx = v[c] - ax, fy = v[c + 1] - ay, fz = v[c + 2] - az
    const px = dy * fz - dz * fy, py = dz * fx - dx * fz, pz = dx * fy - dy * fx
    const det = ex * px + ey * py + ez * pz
    if (det < 1e-12 && det > -1e-12) continue
    const tx = ox - ax, ty = oy - ay, tz = oz - az
    const u = (tx * px + ty * py + tz * pz) / det
    if (u < 0 || u > 1) continue
    const qx = ty * ez - tz * ey, qy = tz * ex - tx * ez, qz = tx * ey - ty * ex
    const w = (dx * qx + dy * qy + dz * qz) / det
    if (w < 0 || u + w > 1) continue
    const t = (fx * qx + fy * qy + fz * qz) / det
    if (t >= 0 && t < best) best = t
  }
  return best
}

function shape(g: THREE.BufferGeometry, m: THREE.Matrix4, best: number): number {
  if (!g.boundingSphere) g.computeBoundingSphere()
  ball.copy(g.boundingSphere!).applyMatrix4(m)
  ray.origin.copy(from)
  ray.direction.copy(way)
  if (ray.distanceSqToPoint(ball.center) > ball.radius * ball.radius || from.distanceTo(ball.center) - ball.radius > best) return best
  back.copy(m).invert()
  o.copy(from).applyMatrix4(back)
  // (not made a unit again: a share of it is a metre in the world)
  d.copy(from).add(way).applyMatrix4(back).sub(o)
  if (!g.boundingBox) g.computeBoundingBox()
  ray.origin.copy(o)
  ray.direction.copy(d)
  return ray.intersectsBox(box.copy(g.boundingBox!)) ? through(g, best) : best
}

function look(n: THREE.Object3D, not: THREE.Object3D, best: number): number {
  if (!n.visible || n === not) return best
  const m = n as THREE.Mesh & { isSkinnedMesh?: boolean; isInstancedMesh?: boolean; count?: number }
  if (m.isMesh && !m.isSkinnedMesh) {
    const of = Array.isArray(m.material) ? m.material[0] : m.material
    if (of.visible && of.depthWrite && !of.transparent) {
      if (m.isInstancedMesh) {
        const many = m as unknown as THREE.InstancedMesh
        for (let i = 0; i < many.count; i++) {
          many.getMatrixAt(i, world)
          best = shape(m.geometry, world.premultiply(m.matrixWorld), best)
        }
      } else best = shape(m.geometry, m.matrixWorld, best)
    }
  }
  for (let i = 0; i < n.children.length; i++) best = look(n.children[i], not, best)
  return best
}

/** Metres from (x, y, z) along (dx, dz) (unit) to the first thing that is drawn there, `not` aside; `most` if there is nothing nearer. */
export function drawnWall(scene: THREE.Object3D, not: THREE.Object3D, x: number, y: number, z: number, dx: number, dz: number, most: number): number {
  from.set(x, y, z)
  way.set(dx, 0, dz)
  return look(scene, not, most)
}
