// Small shapes the people and the props are made of.
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, LatheGeometry, Matrix4, Quaternion, Vector2, Vector3 } from 'three'

export const move = (x: number, y: number, z: number): Matrix4 => new Matrix4().makeTranslation(x, y, z)
export const scale = (x: number, y: number, z: number): Matrix4 => new Matrix4().makeScale(x, y, z)
export const turnX = (a: number): Matrix4 => new Matrix4().makeRotationX(a)
export const turnY = (a: number): Matrix4 => new Matrix4().makeRotationY(a)
export const turnZ = (a: number): Matrix4 => new Matrix4().makeRotationZ(a)

/** 0 at `a`, 1 at `b`, smooth between (either may be the larger). */
export const ramp = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Rings up the y axis: [height, half width, half depth, how far ahead]. */
export function rings(sides: number, list: readonly (readonly [number, number, number, number?])[], x = 0): BufferGeometry {
  const g = new LatheGeometry(list.map(([y]) => new Vector2(1, y)), sides, Math.PI)
  const at = g.getAttribute('position')
  // a lathe's points run up the rings within each segment
  for (let i = 0; i < at.count; i++) {
    const [y, w, d, z = 0] = list[i % list.length]
    at.setXYZ(i, x + at.getX(i) * w, y, z + at.getZ(i) * d)
  }
  return smooth(g, list.length)
}

/** Normals anew; the two edges of a lathe's seam share theirs. */
export function smooth(g: BufferGeometry, rows: number): BufferGeometry {
  g.computeVertexNormals()
  const n = g.getAttribute('normal')
  const last = n.count - rows
  const a = new Vector3()
  const b = new Vector3()
  for (let i = 0; i < rows; i++) {
    a.fromBufferAttribute(n, i).add(b.fromBufferAttribute(n, last + i)).normalize()
    n.setXYZ(i, a.x, a.y, a.z)
    n.setXYZ(last + i, a.x, a.y, a.z)
  }
  return g
}

/** A flat sheet, `w` by `h`, hanging down from y = 0, cut finely enough to be bent. */
export function sheet(w: number, h: number, nx: number, ny: number, bend: (u: number, v: number) => [number, number, number]): BufferGeometry {
  const pos: number[] = []
  const index: number[] = []
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const [dx, dy, dz] = bend((i / nx) * 2 - 1, j / ny)
    pos.push((i / nx - 0.5) * w + dx, -(j / ny) * h + dy, dz)
    if (i < nx && j < ny) {
      const a = j * (nx + 1) + i
      index.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

/** A box whose edges catch the light: `b` m are taken off each. */
export function block(w: number, h: number, d: number, b = 0.012): BufferGeometry {
  const c = Math.min(b, w * 0.3, h * 0.3, d * 0.3)
  const half = [w / 2, h / 2, d / 2]
  const pos: number[] = []
  const quad = (p: number[][]): void => {
    // turned outward whichever way it was given
    const [u, v] = [new Vector3().subVectors(new Vector3(...p[1]), new Vector3(...p[0])), new Vector3().subVectors(new Vector3(...p[2]), new Vector3(...p[0]))]
    const mid = p.reduce((s, q) => s.add(new Vector3(...q)), new Vector3())
    const o = u.cross(v).dot(mid) > 0 ? p : [...p].reverse()
    for (let i = 1; i + 1 < o.length; i++) pos.push(...o[0], ...o[i], ...o[i + 1])
  }
  const point = (axis: number, s: number[]): number[] => s.map((v, k) => v * (half[k] - (k === axis ? 0 : c)))
  for (let a = 0; a < 3; a++) {
    const [e, f] = [(a + 1) % 3, (a + 2) % 3]
    for (const s of [-1, 1]) {
      quad([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => { const v = [0, 0, 0]; v[a] = s; v[e] = x; v[f] = y; return point(a, v) }))
      for (const t of [-1, 1]) {
        // the chamfer between faces a and e, along f
        quad([[a, -1], [a, 1], [e, 1], [e, -1]].map(([k, x]) => { const v = [0, 0, 0]; v[a] = s; v[e] = t; v[f] = x; return point(k, v) }))
      }
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) quad([0, 1, 2].map((k) => point(k, [x, y, z])))
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.computeVertexNormals()
  return g
}

/** A round bar from one point to another. */
export function bar(a: readonly [number, number, number], b: readonly [number, number, number], r0: number, r1 = r0, sides = 8): BufferGeometry {
  const [p, d] = [new Vector3(...a), new Vector3(...b).sub(new Vector3(...a))]
  const g = new CylinderGeometry(r1, r0, d.length(), sides)
  const m = new Matrix4().compose(p.addScaledVector(d, 0.5), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize()), new Vector3(1, 1, 1))
  return g.applyMatrix4(m)
}

export const plain = (w: number, h: number, d: number): BufferGeometry => new BoxGeometry(w, h, d)
