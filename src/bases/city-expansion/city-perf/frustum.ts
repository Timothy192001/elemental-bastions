// What the camera, or the shadow of it, can see.
import { Frustum, Matrix4, Vector3, type Camera, type Mesh, type PerspectiveCamera } from 'three'

export type Sight = 0 | 1 | 2 // out of view, partly, wholly

export class CityFrustum {
  readonly eye = new Vector3()
  /** How much further detail carries than in a 60 degree view. */
  zoom = 1
  private readonly frustum = new Frustum()
  private readonly m = new Matrix4()
  /** Where shadows fall, as a way in metres. */
  private readonly sweep = new Vector3()
  /** nx, ny, nz, constant and how far the sweep goes along the normal, for each of the six planes. */
  private readonly planes = new Float64Array(30)

  /** `towardSun` and the longest shadow that matters (m): a thing out of view whose shadow falls into it is still drawn. */
  setSun(towardSun: Vector3 | null, length = 12): void {
    if (towardSun) this.sweep.copy(towardSun).normalize().multiplyScalar(-length)
    else this.sweep.set(0, 0, 0)
  }

  update(camera: Camera): void {
    camera.updateWorldMatrix(true, false)
    this.m.copy(camera.matrixWorld).invert().premultiply(camera.projectionMatrix)
    this.frustum.setFromProjectionMatrix(this.m, camera.coordinateSystem)
    this.eye.setFromMatrixPosition(camera.matrixWorld)
    const fov = (camera as PerspectiveCamera).isPerspectiveCamera ? 1 / camera.projectionMatrix.elements[5] : Math.tan(Math.PI / 6)
    this.zoom = Math.tan(Math.PI / 6) / fov
    this.frustum.planes.forEach((p, i) => this.planes.set([p.normal.x, p.normal.y, p.normal.z, p.constant, p.normal.dot(this.sweep)], i * 5))
  }

  /** `casts`: count its shadow too. */
  sees(x: number, y: number, z: number, r: number, casts: boolean): Sight {
    const p = this.planes
    let whole: Sight = 2
    for (let i = 0; i < 30; i += 5) {
      const d = p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3]
      if (d < r) {
        if (d < -r && !(casts && d + p[i + 4] >= -r)) return 0
        whole = 1
      }
    }
    return whole
  }

  seesMesh(mesh: Mesh): boolean {
    return this.frustum.intersectsObject(mesh)
  }
}
