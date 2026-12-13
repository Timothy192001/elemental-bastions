// Geometry helpers shared by the bastion cities (bases.ts, cities.ts): textured boxes, vertex tints,
// merging parts that share a material, and the curved Japanese / Chinese roof.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// ---------- geometry helpers (all in the base's own frame, y = 0 on the courtyard) ----------

/** A box whose texture repeats once every `tile` metres on every face (BoxGeometry stretches it). */
export function box(w: number, h: number, d: number, tile = 1.6): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d)
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  // face order: +x, -x (d x h), +y, -y (w x d), +z, -z (w x h); 4 vertices each
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile)
    }
  }
  return g
}

/** Set a vertex colour on every vertex (for tinting parts of one merged mesh). Top-facing
 *  vertices above `mossY` can get a second colour (moss on the tops of the walls). */
export function tint(g: THREE.BufferGeometry, c: number, moss?: { color: number; y: number; k: number }): THREE.BufferGeometry {
  const pos = g.getAttribute('position') as THREE.BufferAttribute
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute
  const col = new Float32Array(pos.count * 3)
  const a = new THREE.Color(c)
  const b = new THREE.Color(moss ? moss.color : c)
  const t = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    let k = 0
    if (moss) k = moss.k * THREE.MathUtils.smoothstep(nrm.getY(i), 0.2, 0.9) * (pos.getY(i) > moss.y ? 1 : 0)
    t.copy(a).lerp(b, k)
    col[i * 3] = t.r
    col[i * 3 + 1] = t.g
    col[i * 3 + 2] = t.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

export function place(g: THREE.BufferGeometry, x: number, y: number, z: number, rotY = 0): THREE.BufferGeometry {
  g.rotateY(rotY)
  g.translate(x, y, z)
  return g
}

/** Only the attributes every part has (so the parts merge). */
export function clean(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g
  for (const name of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) ng.deleteAttribute(name)
  if (!ng.getAttribute('color')) tint(ng, 0xffffff)
  return ng
}

/** Look plan Step 16.1: baked contact shade where city walls and houses meet the courtyard (vertex colour, so
 *  no pass): side faces are darkened to `dark` at the ground, fading out by `height` m up. */
export const GROUND_AO = { dark: 0.72, height: 2.2 }

function groundShade(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = g.getAttribute('position') as THREE.BufferAttribute
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute | undefined
  const col = g.getAttribute('color') as THREE.BufferAttribute
  if (!nrm) return g
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i)
    if (y > GROUND_AO.height || Math.abs(nrm.getY(i)) > 0.7) continue
    const k = GROUND_AO.dark + (1 - GROUND_AO.dark) * THREE.MathUtils.smoothstep(y, 0, GROUND_AO.height)
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k)
  }
  return g
}

export class Parts {
  private list: THREE.BufferGeometry[] = []
  add(g: THREE.BufferGeometry): void {
    this.list.push(groundShade(clean(g)))
  }
  /** All parts merged into one geometry (to turn and place as one), or null when empty. */
  geometry(): THREE.BufferGeometry | null {
    if (!this.list.length) return null
    return mergeGeometries(this.list, false)
  }
  mesh(mat: THREE.Material, shadow = true): THREE.Mesh | null {
    if (!this.list.length) return null
    const merged = mergeGeometries(this.list, false)
    if (!merged) return null
    merged.computeBoundingSphere()
    const m = new THREE.Mesh(merged, mat)
    m.castShadow = shadow
    m.receiveShadow = true
    return m
  }
}

/** A square curved roof (pagoda, lantern caps): a 4-sided lathe with flared eaves. */
export function roof(r: number, h: number, lip = 0.18): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = []
  for (let i = 0; i <= 6; i++) {
    const t = i / 6
    // eaves turn up at the edge, then the roof curves in to the top
    const rr = r * (1 - t) + 0.05 * r
    const y = h * Math.pow(t, 0.6) + (i === 0 ? lip : 0)
    pts.push(new THREE.Vector2(rr, y))
  }
  pts.unshift(new THREE.Vector2(r * 0.82, 0))
  const g = new THREE.LatheGeometry(pts, 4)
  g.rotateY(Math.PI / 4)
  return g
}

