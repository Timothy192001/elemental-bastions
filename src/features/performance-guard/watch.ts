// Finds the walkable city's renderer (a visit's too), which no hook hands out. Until the first picture of the city this
// listens to `Mesh.onBeforeRender`, which three.js calls with the renderer for every mesh it draws. (On `Scene`'s own
// other features listen already, and those that come and go in another order than they came cut each other off.)
import * as THREE from 'three'

export interface CityView {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  sun: THREE.DirectionalLight
}

/** The city's page ("Walk your city") and a visit's. */
const ROOTS = '.ebct-root, .ebso-root'

type Hook = THREE.Mesh['onBeforeRender']

export class CityWatch {
  private mine: Hook | null = null

  get listening(): boolean {
    return !!this.mine
  }

  start(found: (v: CityView) => void): void {
    if (this.mine) return
    const watch = this
    let other: THREE.Object3D | null = null
    const mine: Hook = (renderer, scene) => {
      // (the sky that metal mirrors is drawn first, by the same renderer, and is a scene of its own)
      if (watch.mine !== mine || scene === other) return
      const sun = renderer.domElement.closest?.(ROOTS) ? scene.getObjectByName('city-sun') : null
      if (!(sun instanceof THREE.DirectionalLight)) {
        other = scene
        return
      }
      watch.stop()
      found({ renderer, scene, sun })
    }
    this.mine = THREE.Mesh.prototype.onBeforeRender = mine
  }

  stop(): void {
    const { mine } = this
    this.mine = null
    // (`Object3D`'s, which does nothing, shows again)
    if (mine && THREE.Mesh.prototype.onBeforeRender === mine) delete (THREE.Mesh.prototype as Partial<THREE.Mesh>).onBeforeRender
  }
}
