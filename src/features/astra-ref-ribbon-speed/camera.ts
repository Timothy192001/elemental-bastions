import * as THREE from 'three'

/** The field camera already opens by up to three degrees. Let the lens
 * respond first, with a slower drift forward that coasts through release. */
export class Momentum {
  private speed = 0
  private drift = 0
  private readonly eye = new THREE.Vector3()
  private camera: THREE.PerspectiveCamera | null = null
  private fov = 0

  step(dt: number, sprint: boolean): void {
    this.speed += ((sprint ? 1 : 0) - this.speed) * (1 - Math.exp(-dt * (sprint ? 6 : 8)))
    this.drift += (this.speed - this.drift) * (1 - Math.exp(-dt * 5))
    if (!sprint && this.drift < 0.001 && this.speed < 0.001) this.speed = this.drift = 0
  }

  apply(camera: THREE.PerspectiveCamera, home: boolean): void {
    if (this.camera || !this.speed) return
    this.camera = camera
    this.fov = camera.fov
    this.eye.copy(camera.position)
    camera.fov += (home ? 4 : 3) * this.speed
    camera.translateZ(-0.1 * this.drift)
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
  }

  restore(): void {
    const c = this.camera
    if (!c) return
    c.fov = this.fov
    c.position.copy(this.eye)
    c.updateMatrixWorld()
    c.updateProjectionMatrix()
    this.camera = null
  }

  reset(): void {
    this.restore()
    this.speed = this.drift = 0
  }
}
