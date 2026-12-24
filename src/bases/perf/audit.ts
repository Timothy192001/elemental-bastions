// Instancing audit: walks a scene once and says what makes it slow to draw. For the console, the HUD's long view and the
// benchmark, not for every frame (it allocates).
import * as THREE from 'three'
import type { SiegeLimits } from './tiers.ts'

export interface AuditRow {
  what: 'instance these' | 'copies off screen' | 'room never used' | 'too many draw calls' | 'too many triangles'
  name: string
  /** how many draw calls, copies or triangles it is about */
  n: number
  advice: string
}

export interface Audit {
  /** the picture itself, as `renderer.info.render` counts it (three.js counts after the shadow pass) */
  calls: number
  triangles: number
  /** what throws a shadow is drawn once more, into the shadow map: at most this much */
  shadowCalls: number
  shadowTriangles: number
  meshes: number
  instanced: number
  copies: number
  rows: AuditRow[]
}

const nameOf = (o: THREE.Object3D): string => {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.name) return p.name
  const m = (o as THREE.Mesh).material
  return (Array.isArray(m) ? m[0] : m)?.name || o.type
}

const trisOf = (g: THREE.BufferGeometry): number => {
  const all = g.index ? g.index.count : (g.attributes.position?.count ?? 0)
  return Math.floor(Math.min(all, g.drawRange.count) / 3)
}

export const AUDIT = {
  /** the same shape and material this often as separate meshes is worth an InstancedMesh */
  repeats: 8,
  /** copies sent to the card though they are off screen: from this many, and this share */
  unseen: 40,
  unseenShare: 0.5,
  /** an instanced mesh with room for this many times its copies (and `spare` more) wastes memory */
  room: 8,
  spare: 512,
} as const

/** `shadows`: whether a shadow pass is drawn. */
export function auditScene(scene: THREE.Object3D, camera: THREE.Camera, limits: SiegeLimits, shadows = true): Audit {
  camera.updateMatrixWorld()
  scene.updateMatrixWorld()
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  const sphere = new THREE.Sphere()
  const at = new THREE.Matrix4()
  const out: Audit = { calls: 0, triangles: 0, shadowCalls: 0, shadowTriangles: 0, meshes: 0, instanced: 0, copies: 0, rows: [] }
  const same = new Map<string, { name: string; n: number }>()

  const see = (o: THREE.Object3D): void => {
    const m = o as THREE.InstancedMesh
    if (!m.isMesh || !m.geometry) return
    const g = m.geometry
    if (!g.boundingSphere) g.computeBoundingSphere()
    const parts = Array.isArray(m.material) ? Math.max(1, g.groups.length) : 1
    const count = (triangles: number): void => {
      out.calls += parts
      out.triangles += triangles
      if (!shadows || !m.castShadow) return
      out.shadowCalls += parts
      out.shadowTriangles += triangles
    }
    out.meshes++
    if (m.isInstancedMesh) {
      if (m.count === 0) return
      out.instanced++
      out.copies += m.count
      count(trisOf(g) * m.count)
      if (!m.userData.culledByCopy && g.boundingSphere) {
        let unseen = 0
        for (let i = 0; i < m.count; i++) {
          m.getMatrixAt(i, at)
          if (!frustum.intersectsSphere(sphere.copy(g.boundingSphere).applyMatrix4(at.premultiply(m.matrixWorld)))) unseen++
        }
        if (unseen >= AUDIT.unseen && unseen >= m.count * AUDIT.unseenShare) out.rows.push({ what: 'copies off screen', name: nameOf(m), n: unseen, advice: 'cull each copy (LodInstances) or split by area' })
      }
      const room = m.instanceMatrix.count
      if (room > m.count * AUDIT.room && room - m.count > AUDIT.spare) out.rows.push({ what: 'room never used', name: nameOf(m), n: room - m.count, advice: 'size it from SIEGE_LIMITS' })
      return
    }
    if (m.frustumCulled && g.boundingSphere && !frustum.intersectsSphere(sphere.copy(g.boundingSphere).applyMatrix4(m.matrixWorld))) return
    const inst = (g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry ? (g as THREE.InstancedBufferGeometry).instanceCount : 1
    if (inst === 0) return
    count(trisOf(g) * (Number.isFinite(inst) ? inst : 1))
    if ((m as unknown as THREE.SkinnedMesh).isSkinnedMesh || inst !== 1) return
    const mat = Array.isArray(m.material) ? m.material.map((x) => x.uuid).join() : m.material.uuid
    const key = `${g.uuid}|${mat}`
    const e = same.get(key)
    if (e) e.n++
    else same.set(key, { name: nameOf(m), n: 1 })
  }

  const walk = (o: THREE.Object3D): void => {
    if (!o.visible) return
    see(o)
    const lod = o as THREE.LOD
    if (lod.isLOD) {
      const shown = lod.levels[lod.getCurrentLevel()]
      if (shown) walk(shown.object)
      return
    }
    for (const c of o.children) walk(c)
  }
  walk(scene)

  for (const { name, n } of same.values()) if (n >= AUDIT.repeats) out.rows.push({ what: 'instance these', name, n, advice: `${n} draw calls would be one` })
  if (out.calls > limits.drawCalls) out.rows.push({ what: 'too many draw calls', name: 'scene', n: out.calls, advice: `stay under ${limits.drawCalls}` })
  if (out.triangles > limits.triangles) out.rows.push({ what: 'too many triangles', name: 'scene', n: out.triangles, advice: `stay under ${limits.triangles}` })
  out.rows.sort((a, b) => b.n - a.n)
  return out
}
