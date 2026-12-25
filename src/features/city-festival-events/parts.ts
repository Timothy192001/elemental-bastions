// Small helpers for building shapes out of coloured pieces that end up in one mesh.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export class Pieces {
  private readonly all: THREE.BufferGeometry[] = []

  /** `color`: 0xrrggbb. The piece is taken over. */
  add(g: THREE.BufferGeometry, color: number, tone: (x: number, y: number, z: number) => number = () => 1): this {
    const flat = g.index ? g.toNonIndexed() : g
    if (flat !== g) g.dispose()
    flat.deleteAttribute('uv')
    const at = flat.getAttribute('position')
    const c = new THREE.Color(color)
    const out = new Float32Array(at.count * 3)
    for (let i = 0; i < at.count; i++) {
      const k = tone(at.getX(i), at.getY(i), at.getZ(i))
      out.set([c.r * k, c.g * k, c.b * k], i * 3)
    }
    flat.setAttribute('color', new THREE.BufferAttribute(out, 3))
    this.all.push(flat)
    return this
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number): this {
    return this.add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color)
  }

  merge(): THREE.BufferGeometry {
    const g = this.all.length ? mergeGeometries(this.all) : new THREE.BufferGeometry()
    for (const p of this.all) p.dispose()
    this.all.length = 0
    return g
  }
}

/** A box or cylinder seen from everywhere needs no triangles without area: the poles of a lathe leave some. */
export function withoutSlivers(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g
  if (flat !== g) g.dispose()
  const at = flat.getAttribute('position')
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const keep: number[] = []
  for (let i = 0; i < at.count; i += 3) {
    a.fromBufferAttribute(at, i)
    b.fromBufferAttribute(at, i + 1).sub(a)
    c.fromBufferAttribute(at, i + 2).sub(a)
    if (b.cross(c).lengthSq() > 1e-12) keep.push(i, i + 1, i + 2)
  }
  const out = new THREE.BufferGeometry()
  for (const [name, attr] of Object.entries(flat.attributes)) {
    const n = attr.itemSize
    const to = new Float32Array(keep.length * n)
    keep.forEach((from, k) => {
      for (let j = 0; j < n; j++) to[k * n + j] = (attr as THREE.BufferAttribute).getComponent(from, j)
    })
    out.setAttribute(name, new THREE.BufferAttribute(to, n))
  }
  flat.dispose()
  return out
}
