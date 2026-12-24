// Finds the walkable city's scene, which no hook hands out. Other features listen to `Scene.onBeforeRender` and undo that
// in the order they came; a third there would get between them. So this listens to `updateMatrixWorld`, which three.js calls
// on every scene it draws, and lets go as soon as the city has been seen.
import * as THREE from 'three'

export interface CityParts {
  scene: THREE.Scene
  /** the two views' own parts of the scene, shown and hidden by the city */
  outpost: THREE.Object3D
  city: THREE.Object3D
}

export function cityParts(scene: THREE.Object3D): CityParts | null {
  let outpost: THREE.Object3D | undefined
  let city: THREE.Object3D | undefined
  for (const o of scene.children) {
    if (o.name === 'outpost') outpost = o
    else if (o.name === 'city') city = o
  }
  return outpost && city ? { scene: scene as THREE.Scene, outpost, city } : null
}

type Update = THREE.Object3D['updateMatrixWorld']

export class CitySeeker {
  found: CityParts | null = null
  private mine: Update | null = null

  get listening(): boolean {
    return !!this.mine
  }

  start(): void {
    if (this.mine) return
    this.found = null
    const seeker = this
    const was = THREE.Scene.prototype.updateMatrixWorld
    this.mine = THREE.Scene.prototype.updateMatrixWorld = function (this: THREE.Scene, force?: boolean) {
      was.call(this, force)
      seeker.found ??= cityParts(this)
    }
  }

  stop(): void {
    const proto = THREE.Scene.prototype as Partial<THREE.Scene>
    if (this.mine && proto.updateMatrixWorld === this.mine) delete proto.updateMatrixWorld
    this.mine = null
    this.found = null
  }
}
