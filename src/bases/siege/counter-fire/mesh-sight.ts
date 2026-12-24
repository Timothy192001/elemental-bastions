// Line of sight against real meshes. Hand it the three-mesh-bvh library and every ray goes through a bounds tree;
// without it the same rays run on three.js alone, slower but with the same answers.
import { Raycaster, Vector3, type BufferGeometry, type Intersection, type Mesh } from 'three'
import type { Sight } from './counter-fire.ts'

/** The two parts of `three-mesh-bvh` used here: pass `{ MeshBVH, acceleratedRaycast }`. */
export interface BvhLibrary {
  MeshBVH: new (geometry: BufferGeometry) => unknown
  acceleratedRaycast: Mesh['raycast']
}

/**
 * The last metres before the muzzle are not tested: a turret stands on a tower whose own rim would otherwise hide it
 * from everyone below. Enough for the corner of a tower 6 m square.
 */
export const SIGHT_SKIM = 4.5

export interface MeshSight {
  /** Something that blocks shots. Its world matrix must be up to date; a mesh that is not `visible` blocks nothing. */
  add(mesh: Mesh): void
  remove(mesh: Mesh): void
  clear(): void
  readonly sees: Sight
}

export function makeMeshSight(bvh: BvhLibrary | null = null, skim: number = SIGHT_SKIM): MeshSight {
  const blockers = new Set<Mesh>()
  const ray = new Raycaster()
  // Read by three-mesh-bvh only.
  ;(ray as Raycaster & { firstHitOnly?: boolean }).firstHitOnly = true
  const from = new Vector3()
  const dir = new Vector3()
  const hits: Intersection[] = []
  return {
    add(mesh) {
      if (bvh) {
        // The library adds this field's type itself, but only where it is installed.
        const g = mesh.geometry as unknown as { boundsTree?: unknown }
        g.boundsTree ??= new bvh.MeshBVH(mesh.geometry)
        mesh.raycast = bvh.acceleratedRaycast
      }
      blockers.add(mesh)
    },
    remove(mesh) {
      blockers.delete(mesh)
    },
    clear() {
      blockers.clear()
    },
    sees(ax, ay, az, bx, by, bz) {
      from.set(ax, ay, az)
      dir.set(bx, by, bz).sub(from)
      const far = dir.length() - skim
      if (far <= 0) return true
      ray.set(from, dir.normalize())
      ray.far = far
      for (const mesh of blockers) {
        if (!mesh.visible) continue
        hits.length = 0
        ray.intersectObject(mesh, false, hits)
        if (hits.length) {
          hits.length = 0
          return false
        }
      }
      return true
    },
  }
}
