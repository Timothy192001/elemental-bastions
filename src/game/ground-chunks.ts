/**
 * The drawn ground in chunks (Fortress Siege 10.15; rules in `ground-lod.ts`). Each chunk is one mesh whose
 * geometry is swapped for the level its distance asks for; levels are built on demand (a few a frame, nearest
 * first) and kept while they may be wanted again. Vertices sit on `heightAt` in world space with the same
 * triangle split as `surfaceAt`, normals from the heights around each vertex (so chunk edges light the same on
 * both sides), uvs as the old single plane had them (the painted texture lines up), and a skirt round every
 * chunk hides cracks against a neighbour at another level. Small maps build every chunk at 2 m at once and
 * never switch: they look as the single plane did.
 */
import * as THREE from 'three'
import { GROUND_LOD, cellLines, chunkDistance, chunkGrid, pickLevel, skirtDepth, usesLevels, type ChunkSpot } from './ground-lod.ts'

export interface GroundChunks {
  group: THREE.Group
  /** Pick each chunk's level for a camera at (x, z) and build up to `budget` missing levels, nearest first. */
  update(x: number, z: number, budget: number): void
  /** Build every level the chunks around (x, z) want, now (match start: no coarse ground under the player). */
  prime(x: number, z: number): void
  dispose(): void
  /** `meshes`: ground meshes drawn now (chunks plus merged far blocks), before view culling */
  info(): { chunks: number; levels: number[]; triangles: number; built: number; waiting: number; meshes: number }
}

interface Chunk {
  spot: ChunkSpot
  mesh: THREE.Mesh
  level: number
  want: number
  geos: (THREE.BufferGeometry | undefined)[]
  d: number
}

interface Super {
  level: number
  members: Chunk[]
  mesh: THREE.Mesh
}

/** [level, block side in chunks]: finest first */
const MERGE: readonly [number, number][] = [
  [2, 2],
  [3, 4],
]

/** Join chunk geometries (position, normal, uv, index) into one. */
function joinGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let verts = 0
  let idx = 0
  for (const g of geos) {
    verts += g.getAttribute('position').count
    idx += g.index?.count ?? 0
  }
  const pos = new Float32Array(verts * 3)
  const nor = new Float32Array(verts * 3)
  const uv = new Float32Array(verts * 2)
  const ind = verts > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)
  let v = 0
  let k = 0
  for (const g of geos) {
    const n = g.getAttribute('position').count
    pos.set(g.getAttribute('position').array as Float32Array, v * 3)
    nor.set(g.getAttribute('normal').array as Float32Array, v * 3)
    uv.set(g.getAttribute('uv').array as Float32Array, v * 2)
    const src = g.index?.array ?? []
    for (let i = 0; i < src.length; i++) ind[k++] = src[i] + v
    v += n
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  out.setIndex(new THREE.BufferAttribute(ind, 1))
  out.computeBoundingSphere()
  return out
}

export function buildGroundChunks(half: number, mat: THREE.Material, height: (x: number, z: number) => number): GroundChunks {
  const group = new THREE.Group()
  group.name = 'ground'
  const lod = usesLevels(half)
  const span = half * 2
  let built = 0

  const makeGeo = (c: ChunkSpot, level: number): THREE.BufferGeometry => {
    const cell = GROUND_LOD.cells[level]
    const xs = cellLines(c.x0, c.x1, cell)
    const zs = cellLines(c.z0, c.z1, cell)
    const nx = xs.length
    const nz = zs.length
    // heights with a ring of one cell outside the chunk, for the normals
    const hw = nx + 2
    const hs = new Float32Array(hw * (nz + 2))
    const gx = (i: number) => (i < 0 ? xs[0] - cell : i >= nx ? xs[nx - 1] + cell : xs[i])
    const gz = (j: number) => (j < 0 ? zs[0] - cell : j >= nz ? zs[nz - 1] + cell : zs[j])
    for (let j = -1; j <= nz; j++) for (let i = -1; i <= nx; i++) hs[(j + 1) * hw + i + 1] = height(gx(i), gz(j))
    const H = (i: number, j: number) => hs[(j + 1) * hw + i + 1]

    const edge = 2 * (nx + nz) - 4
    const count = nx * nz + edge
    const pos = new Float32Array(count * 3)
    const nor = new Float32Array(count * 3)
    const uv = new Float32Array(count * 2)
    let v = 0
    const put = (x: number, y: number, z: number, i: number, j: number) => {
      pos[v * 3] = x
      pos[v * 3 + 1] = y
      pos[v * 3 + 2] = z
      // central differences over the neighbouring vertices (one-sided spacing can differ on a narrow last cell)
      const dxw = gx(i + 1) - gx(i - 1)
      const dzw = gz(j + 1) - gz(j - 1)
      const sx = (H(i + 1, j) - H(i - 1, j)) / dxw
      const sz = (H(i, j + 1) - H(i, j - 1)) / dzw
      const l = Math.hypot(sx, 1, sz)
      nor[v * 3] = -sx / l
      nor[v * 3 + 1] = 1 / l
      nor[v * 3 + 2] = -sz / l
      // the old single plane's uvs: u east, v from the north edge down
      uv[v * 2] = (x + half) / span
      uv[v * 2 + 1] = (half - z) / span
      v++
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) put(xs[i], H(i, j), zs[j], i, j)
    const idx: number[] = []
    const at = (i: number, j: number) => j * nx + i
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        // the split surfaceAt assumes: the diagonal from (x0, z1) to (x1, z0); both faces up
        idx.push(at(i, j), at(i, j + 1), at(i + 1, j))
        idx.push(at(i + 1, j + 1), at(i + 1, j), at(i, j + 1))
      }
    }
    // the skirt: the edge loop again, lowered, joined to the edge both ways round (seen from either side)
    const ring: [number, number][] = []
    for (let i = 0; i < nx; i++) ring.push([i, 0])
    for (let j = 1; j < nz; j++) ring.push([nx - 1, j])
    for (let i = nx - 2; i >= 0; i--) ring.push([i, nz - 1])
    for (let j = nz - 2; j >= 1; j--) ring.push([0, j])
    const drop = skirtDepth(cell)
    const first = v
    for (const [i, j] of ring) put(xs[i], H(i, j) - drop, zs[j], i, j)
    for (let k = 0; k < ring.length; k++) {
      const a = at(ring[k][0], ring[k][1])
      const b = at(ring[(k + 1) % ring.length][0], ring[(k + 1) % ring.length][1])
      const la = first + k
      const lb = first + ((k + 1) % ring.length)
      idx.push(a, b, la, b, lb, la)
      idx.push(a, la, b, b, la, lb)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    g.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1))
    g.computeBoundingSphere()
    built++
    return g
  }

  // on a big map the coarse levels (KEEP and up: a few hundred vertices a chunk) are built for every chunk at
  // once and kept, so a chunk going coarser never waits; only the fine levels near the camera are built on demand
  const keep = lod ? GROUND_LOD.keep : 0
  const chunks: Chunk[] = chunkGrid(half).map((spot) => {
    const geos: (THREE.BufferGeometry | undefined)[] = []
    for (let l = keep; l < (lod ? GROUND_LOD.cells.length : 1); l++) geos[l] = makeGeo(spot, l)
    const level = lod ? GROUND_LOD.cells.length - 2 : 0
    const mesh = new THREE.Mesh(geos[level] as THREE.BufferGeometry, mat)
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    mesh.updateMatrix()
    group.add(mesh)
    return { spot, mesh, level, want: level, geos, d: 0 }
  })

  // far chunks are drawn merged (phone draw calls, Tim's Long Road): 2 x 2 chunks as one mesh once all four are
  // at level 2 or coarser, 4 x 4 as one once all sixteen are at 3 or coarser. Their geometries are the kept
  // levels joined, so a merged block looks exactly like its chunks; inner skirts stay (hidden under the ground).
  const side = Math.round(Math.sqrt(chunks.length))
  const supers: Super[] = []
  if (lod) {
    for (const [level, f] of MERGE) {
      const blocks = new Map<number, Chunk[]>()
      chunks.forEach((c, i) => {
        const key = Math.floor((i % side) / f) * 1000 + Math.floor(Math.floor(i / side) / f)
        const list = blocks.get(key) ?? []
        list.push(c)
        blocks.set(key, list)
      })
      for (const members of blocks.values()) {
        if (members.length < 2) continue
        const mesh = new THREE.Mesh(joinGeos(members.map((c) => c.geos[level] as THREE.BufferGeometry)), mat)
        mesh.receiveShadow = true
        mesh.matrixAutoUpdate = false
        mesh.updateMatrix()
        mesh.visible = false
        group.add(mesh)
        supers.push({ level, members, mesh })
      }
    }
  }
  const mergeFar = () => {
    for (const c of chunks) c.mesh.visible = true
    // coarsest blocks first: a chunk inside a shown 4 x 4 block is never drawn by a 2 x 2 one
    for (let k = supers.length - 1; k >= 0; k--) {
      const s = supers[k]
      let on = true
      for (const c of s.members) if (c.level < s.level || !c.mesh.visible) on = false
      s.mesh.visible = on
      if (on) for (const c of s.members) c.mesh.visible = false
    }
  }

  const show = (c: Chunk, level: number) => {
    if (c.level === level) return
    c.mesh.geometry = c.geos[level] as THREE.BufferGeometry
    // keep one level finer than the one shown (it is often wanted back); free the finer fine levels
    for (let l = 0; l < Math.min(level - 1, keep); l++) {
      c.geos[l]?.dispose()
      c.geos[l] = undefined
    }
    c.level = level
  }

  const order: Chunk[] = []
  const update = (x: number, z: number, budget: number) => {
    if (!lod) return
    update1(x, z, budget)
    mergeFar()
  }
  const update1 = (x: number, z: number, budget: number) => {
    order.length = 0
    for (const c of chunks) {
      c.d = chunkDistance(c.spot, x, z)
      c.want = pickLevel(c.d, c.level)
      if (c.want === c.level) continue
      if (c.geos[c.want]) show(c, c.want)
      else order.push(c)
    }
    if (!order.length) return
    order.sort((a, b) => a.d - b.d)
    for (let k = 0; k < order.length && k < budget; k++) {
      const c = order[k]
      c.geos[c.want] = makeGeo(c.spot, c.want)
      show(c, c.want)
    }
  }

  return {
    group,
    update,
    prime: (x, z) => update(x, z, Infinity),
    dispose() {
      for (const c of chunks) for (const g of c.geos) g?.dispose()
      for (const s of supers) s.mesh.geometry.dispose()
      group.removeFromParent()
    },
    info() {
      let tris = 0
      let waiting = 0
      let meshes = 0
      const levels = GROUND_LOD.cells.map(() => 0)
      for (const c of chunks) {
        levels[c.level]++
        if (c.mesh.visible) {
          tris += (c.mesh.geometry.index?.count ?? 0) / 3
          meshes++
        }
        if (c.want !== c.level) waiting++
      }
      for (const s of supers) {
        if (!s.mesh.visible) continue
        tris += (s.mesh.geometry.index?.count ?? 0) / 3
        meshes++
      }
      return { chunks: chunks.length, levels, triangles: tris, built, waiting, meshes }
    },
  }
}
