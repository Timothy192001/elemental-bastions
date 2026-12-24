// Finds the walkable city's scene. It has a scene and a renderer of its own that no hook hands out (only the raid's group
// tells of its scene, and the plain walk has no raid), so until the first picture of it is drawn this listens to
// `Scene.onBeforeRender`, which three.js calls for every scene it draws. Then it lets go again.
import * as THREE from 'three'

export interface CityView {
  scene: THREE.Scene
  renderer: THREE.WebGLRenderer
  camera: THREE.Camera
}

/** The city's page ("Walk your city") and a visit's. */
const ROOTS = '.ebct-root, .ebso-root'

/** The part of the city that is there in the Giant City only, or null when this is no city. */
export function giantCity(scene: THREE.Object3D): THREE.Object3D | null {
  let city: THREE.Object3D | null = null
  let outpost = false
  for (const o of scene.children) {
    if (o.name === 'city') city = o
    else if (o.name === 'outpost') outpost = true
  }
  return outpost ? city : null
}

const inCity = (r: THREE.WebGLRenderer): boolean => !!r.domElement.closest?.(ROOTS)

export class SceneWatch {
  found: CityView | null = null
  private readonly proto = THREE.Scene.prototype as THREE.Scene
  private mine: THREE.Scene['onBeforeRender'] | null = null

  get listening(): boolean {
    return !!this.mine
  }

  start(): void {
    if (this.mine || this.found) return
    const { proto } = this
    const had = Object.prototype.hasOwnProperty.call(proto, 'onBeforeRender')
    const before = proto.onBeforeRender
    const watch = this
    const mine: THREE.Scene['onBeforeRender'] = function (this: THREE.Object3D, ...args) {
      before.apply(this, args)
      // (somebody may have kept this function for later: it does nothing then)
      if (watch.mine !== mine) return
      const [renderer, scene, camera] = args
      if (!inCity(renderer) || !giantCity(scene)) return
      watch.found = { renderer, scene, camera }
      watch.stop()
    }
    this.undo = () => {
      if (proto.onBeforeRender !== mine) return
      if (had) proto.onBeforeRender = before
      else delete (proto as Partial<THREE.Scene>).onBeforeRender
    }
    this.mine = proto.onBeforeRender = mine
  }

  private undo: () => void = () => undefined

  /** Lets go of three.js; what was found stays found. */
  stop(): void {
    if (!this.mine) return
    this.mine = null
    this.undo()
  }

  reset(): void {
    this.stop()
    this.found = null
  }
}
