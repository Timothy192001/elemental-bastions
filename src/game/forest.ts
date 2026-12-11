// Draws the Long Road's forest (forest-plan.ts places it): tall cedars and hinoki in 256 m cells, one instanced
// mesh per cell and level. Near cells use a three-tier tree (~30 triangles), far cells and the band out to the
// map's edge a single cone (5 triangles). No shadows, one material (lit, fogged like the rest of the world), built
// at load so nothing compiles mid-match.

import * as THREE from 'three'
import { heightAt } from './terrain.ts'
import { FOREST, forestColliders, forestTrees, type ForestTree } from './forest-plan.ts'

const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
const CELL = 256
/** a cell nearer the camera than this (m, from its edge) shows its full trees */
const NEAR = coarse ? 170 : 260

const TRUNK = new THREE.Color(0x4a3426)

function paint(g: THREE.BufferGeometry, col: (y: number) => THREE.Color): THREE.BufferGeometry {
  const p = g.attributes.position
  const c = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const k = col(p.getY(i))
    c[i * 3] = k.r
    c[i * 3 + 1] = k.g
    c[i * 3 + 2] = k.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3))
  return g
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  const col: number[] = []
  for (const g of parts) {
    const n = g.index ? g.toNonIndexed() : g
    pos.push(...(n.attributes.position.array as Float32Array))
    nor.push(...(n.attributes.normal.array as Float32Array))
    col.push(...(n.attributes.color.array as Float32Array))
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  return out
}

/** A unit-tall conifer: a short trunk and three stacked open cones, darker at each tier's skirt. */
function nearTree(): THREE.BufferGeometry {
  const trunk = paint(new THREE.CylinderGeometry(0.012, 0.022, 0.32, 5, 1, true).translate(0, 0.16, 0), () => TRUNK)
  const tiers: THREE.BufferGeometry[] = []
  const spec = [
    { r: 0.26, y0: 0.2, y1: 0.66 },
    { r: 0.2, y0: 0.44, y1: 0.84 },
    { r: 0.13, y0: 0.66, y1: 1 },
  ]
  for (const t of spec) {
    const h = t.y1 - t.y0
    const g = new THREE.ConeGeometry(t.r, h, 7, 1, true).translate(0, t.y0 + h / 2, 0)
    tiers.push(paint(g, (y) => new THREE.Color(1, 1, 1).multiplyScalar(0.55 + 0.45 * ((y - t.y0) / h))))
  }
  return merge([trunk, ...tiers])
}

/** The far tree: one cone, a little darker at its foot. */
function farTree(): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(0.22, 0.86, 5, 1, true).translate(0, 0.57, 0)
  return merge([paint(g, (y) => new THREE.Color(1, 1, 1).multiplyScalar(0.6 + 0.4 * ((y - 0.14) / 0.86)))])
}

const TONES = [new THREE.Color(0x2c4429), new THREE.Color(0x3a5631), new THREE.Color(0x46633a), new THREE.Color(0x304a36)]
const AUTUMN = new THREE.Color(0x8a4526)

function toneOf(t: ForestTree, out: THREE.Color): THREE.Color {
  if (t.tone > 0.965 && !t.far) return out.copy(AUTUMN)
  const i = Math.min(TONES.length - 1, Math.floor(t.tone * TONES.length))
  return out.copy(TONES[i])
}

export interface Forest {
  colliders: { x: number; z: number; r: number }[]
  update(cam: { x: number; z: number }): void
  info(): { trees: number; cells: number; near: number }
  dispose(): void
}

/** Build the forest into `scene` (the Long Road only). `blocked` is the fortress's plant blocker. */
export function buildForest(scene: THREE.Scene, half: number, blocked: (x: number, z: number, pad: number) => boolean): Forest {
  const trees = forestTrees(half, blocked, coarse ? FOREST.phoneShare : 1)
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, side: THREE.DoubleSide })
  const geoNear = nearTree()
  const geoFar = farTree()
  const group = new THREE.Group()
  group.name = 'forest'
  const cells = new Map<string, { near: ForestTree[]; farOnly: ForestTree[]; cx: number; cz: number }>()
  for (const t of trees) {
    const cx = Math.floor(t.x / CELL)
    const cz = Math.floor(t.z / CELL)
    const key = `${cx},${cz}`
    let c = cells.get(key)
    if (!c) cells.set(key, (c = { near: [], farOnly: [], cx: (cx + 0.5) * CELL, cz: (cz + 0.5) * CELL }))
    ;(t.far ? c.farOnly : c.near).push(t)
  }
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const s = new THREE.Vector3()
  const p = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  const col = new THREE.Color()
  const mesh = (geo: THREE.BufferGeometry, list: ForestTree[], name: string) => {
    const im = new THREE.InstancedMesh(geo, mat, list.length)
    im.name = name
    list.forEach((t, i) => {
      // sink the foot a little so a slope never shows a gap under the trunk
      p.set(t.x, heightAt(t.x, t.z) - 0.4, t.z)
      q.setFromAxisAngle(up, t.yaw)
      s.set(t.h * t.w, t.h, t.h * t.w)
      im.setMatrixAt(i, m.compose(p, q, s))
      im.setColorAt(i, toneOf(t, col))
    })
    im.instanceMatrix.needsUpdate = true
    if (im.instanceColor) im.instanceColor.needsUpdate = true
    im.computeBoundingSphere()
    im.castShadow = false
    im.receiveShadow = false
    im.matrixAutoUpdate = false
    im.updateMatrix()
    group.add(im)
    return im
  }
  const switching: { near: THREE.InstancedMesh; far: THREE.InstancedMesh; cx: number; cz: number }[] = []
  for (const [key, c] of cells) {
    if (c.near.length) {
      const near = mesh(geoNear, c.near, `forest-near-${key}`)
      const far = mesh(geoFar, c.near, `forest-far-${key}`)
      near.visible = false
      switching.push({ near, far, cx: c.cx, cz: c.cz })
    }
    if (c.farOnly.length) mesh(geoFar, c.farOnly, `forest-band-${key}`)
  }
  group.userData.onTerrain = true
  scene.add(group)
  let nearN = 0
  return {
    colliders: forestColliders(trees),
    update(cam) {
      nearN = 0
      for (const c of switching) {
        const d = Math.max(0, Math.max(Math.abs(cam.x - c.cx), Math.abs(cam.z - c.cz)) - CELL / 2)
        const n = d < NEAR
        c.near.visible = n
        c.far.visible = !n
        if (n) nearN++
      }
    },
    info: () => ({ trees: trees.length, cells: cells.size, near: nearN }),
    dispose() {
      scene.remove(group)
      for (const o of group.children) (o as THREE.InstancedMesh).dispose()
      geoNear.dispose()
      geoFar.dispose()
      mat.dispose()
    },
  }
}
